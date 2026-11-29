"""Regression tests for the post-QA sprint.

Covers the security and reference-analysis defects from the 29 Nov 2026 QA
audit. Section-management and responsive regressions live in tests/e2e.
"""
import socket

import pytest
from fastapi import Request

from test_api import client, _fake_blueprint  # noqa: F401 - fixtures imported for pytest
from server import main as api
from server import reference as ref


@pytest.fixture(autouse=True)
def clear_rate_buckets():
    api._buckets.clear()
    yield
    api._buckets.clear()


def test_reference_recipe_keeps_measured_font_family():
    bp, recipe = _fake_blueprint()
    assert bp["typography"]["heading_family"] == "Inter"
    assert recipe["fontFamily"] == "Inter"
    assert recipe["bodyFamily"]


def test_unsupported_scheme_and_credentials_are_rejected():
    for url in ("file:///etc/passwd", "ftp://example.com/a", "javascript:alert(1)", "data:text/html,x"):
        with pytest.raises(ref.ReferenceError, match="http"):
            ref.analyze(url, allow_browser=False)
    with pytest.raises(ref.ReferenceError, match="credentials"):
        ref.assert_public_url("https://user:secret@example.com/")
    with pytest.raises(ref.ReferenceError, match="credentials"):
        ref.assert_public_url("http://user@example.com/")


def test_reference_endpoint_rejects_unsupported_scheme(client):
    res = client.post("/api/analyze/reference", json={"url": "file:///etc/passwd"})
    assert res.status_code == 422
    assert "http" in res.json()["detail"].lower()


def test_forged_xff_cannot_bypass_rate_limit(client, monkeypatch):
    bp, recipe = _fake_blueprint()
    result = {"blueprint": bp, "recipe": recipe, "warnings": [], "preview": ""}
    monkeypatch.setattr(api.refengine, "analyze", lambda url, allow_browser=True: result)
    statuses = []
    for i in range(11):
        res = client.post(
            "/api/analyze/reference",
            json={"url": "https://example.com"},
            headers={"x-forwarded-for": f"203.0.113.{i}"},
        )
        statuses.append(res.status_code)
    assert statuses[:10] == [200] * 10
    assert statuses[10] == 429


def _request(peer, forwarded=""):
    headers = [(b"x-forwarded-for", forwarded.encode())] if forwarded else []
    return Request({"type": "http", "method": "GET", "path": "/", "headers": headers, "client": (peer, 5000)})


def test_client_ip_ignores_xff_from_untrusted_peer():
    assert api.client_ip(_request("8.8.8.8", "1.2.3.4")) == "8.8.8.8"


def test_client_ip_uses_rightmost_untrusted_hop_behind_proxy():
    # A private/loopback peer is the reverse proxy; the client-supplied left
    # hop is ignored in favour of the hop the proxy appended.
    assert api.client_ip(_request("127.0.0.1", "1.2.3.4, 8.8.8.8")) == "8.8.8.8"


class _FakeRoute:
    def __init__(self, url, resource_type="document"):
        self.request = type("Req", (), {"url": url, "resource_type": resource_type})()
        self.aborted = False
        self.continued = False

    def abort(self):
        self.aborted = True

    def continue_(self):
        self.continued = True


def test_browser_route_guard_blocks_private_redirect_and_subresource():
    blocked = []
    handler = ref._route_filter(blocked)
    for url in ("http://10.0.0.5/admin", "http://192.168.1.20/logo.png", "http://169.254.169.254/latest/meta-data"):
        route = _FakeRoute(url, "image" if url.endswith(".png") else "document")
        handler(route)
        assert route.aborted, f"{url} was not blocked"
        assert not route.continued
    assert len(blocked) == 3
    # Ordinary media/font requests remain aborted as before.
    media = _FakeRoute("https://93.184.216.34/video.mp4", "media")
    handler(media)
    assert media.aborted


def test_browser_route_guard_allows_non_http_schemes():
    handler = ref._route_filter([])
    route = _FakeRoute("data:image/png;base64,AAAA", "image")
    handler(route)
    assert route.continued and not route.aborted


@pytest.mark.parametrize("status", [404, 500])
def test_browser_fetch_rejects_http_error(status):
    """Exercise the real Chromium path against a local test server."""
    if not ref.ensure_browser(install=False):
        pytest.skip("Chromium unavailable")
    import http.server
    import threading

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(status)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<html><body><h1>error</h1></body></html>")

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    original = ref.assert_public_url
    # Only the local fixture server is exempted from SSRF validation.
    ref.assert_public_url = lambda url: url if url.startswith(f"http://127.0.0.1:{port}") else original(url)
    try:
        with pytest.raises(ref.ReferenceError, match=f"HTTP {status}"):
            ref.fetch_rendered(f"http://127.0.0.1:{port}/page")
    finally:
        ref.assert_public_url = original
        server.shutdown()
        server.server_close()


def test_static_analysis_extracts_palette_and_nav_without_wordmark():
    html = """
    <html><body>
      <header><a class="logo" href="/">Jane's Studio</a></header>
      <nav><a href="#work">Work</a><a href="#about">About</a><a href="#contact">Contact</a>
        <a href="https://github.com/jane">GitHub</a></nav>
      <style>:root{--ink:#101820;background:#f7f3ea;color:#101820;font-family:Inter,sans-serif}h1{font-size:72px;color:#101820}
      .accent{color:#c05a2b}</style>
      <main>
        <section id="about"><h2>About</h2><p>Hello there, this is a longer biography sentence.</p></section>
        <section id="work"><h2>Selected Work</h2>
          <article class="project-card">One</article><article class="project-card">Two</article>
        </section>
        <section id="experience"><h2>Experience</h2>
          <ul><li>2021 — Designer</li><li>2019 — Intern</li></ul>
        </section>
      </main>
    </body></html>
    """
    nav = ref.static_nav(html)
    assert [l["text"] for l in nav["links"]] == ["Work", "About", "Contact"]
    styles = ref.static_styles(html, "")
    assert styles["palette"]
    assert styles["radii"] == []
    bp = ref.blueprint_from(ref.FetchResult(final_url="https://example.com/", html=html, method="static", css=""))
    assert bp["method"] == "static"
    assert bp["analysis"]["degraded"] is True
    assert bp["components"]["project_cards"] is True
    assert bp["components"]["timeline"] is True
    assert bp["typography"]["heading_family"] not in ("", "system sans")


def test_public_hostname_resolution_is_not_bypassed(monkeypatch):
    """A host that resolves to loopback is still rejected after URL parsing."""
    monkeypatch.setattr(ref.socket, "getaddrinfo", lambda *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 80))])
    with pytest.raises(ref.ReferenceError, match="private network"):
        ref.assert_public_url("https://rebind.example.com/")


def test_browser_fetch_blocks_private_redirect():
    if not ref.ensure_browser(install=False):
        pytest.skip("Chromium unavailable")
    import http.server
    import threading

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(302)
            self.send_header("Location", "http://10.0.0.5/internal")
            self.end_headers()

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    original = ref.assert_public_url
    ref.assert_public_url = lambda url: url if url.startswith(f"http://127.0.0.1:{port}") else original(url)
    try:
        with pytest.raises(ref.ReferenceError, match="private network"):
            ref.analyze(f"http://127.0.0.1:{port}/start", allow_browser=True)
    finally:
        ref.assert_public_url = original
        server.shutdown()
        server.server_close()


# ---------------------------------------------------------------- CSP / eval
def _frontend_sources():
    root = __import__("pathlib").Path(__file__).resolve().parents[1] / "frontend" / "src"
    return sorted(p for p in root.rglob("*") if p.suffix in {".js", ".jsx", ".mjs"})


def test_frontend_never_uses_dynamic_code_evaluation():
    """The CSP forbids 'unsafe-eval', so no shipped source may evaluate strings."""
    import re
    patterns = {
        "eval(": re.compile(r"(?<![\w.$])eval\s*\("),
        "new Function": re.compile(r"\bnew\s+Function\s*\("),
        "Function(": re.compile(r"(?<![\w.$])Function\s*\("),
        "string setTimeout": re.compile(r"\bset(?:Timeout|Interval)\s*\(\s*[\"'`]"),
        "CDN script loader": re.compile(r"cdnjs\.cloudflare\.com|unpkg\.com|cdn\.jsdelivr\.net"),
    }
    offenders = []
    for path in _frontend_sources():
        text = path.read_text(encoding="utf-8", errors="ignore")
        for name, rx in patterns.items():
            if rx.search(text):
                offenders.append(f"{path.name}: {name}")
    assert offenders == [], offenders


def test_csp_blocks_eval_without_unsafe_eval():
    from fastapi.testclient import TestClient
    response = TestClient(api.app).get("/p/csp-eval-check")
    csp = response.headers.get("content-security-policy", "")
    script_src = next((d for d in csp.split(";") if d.strip().startswith("script-src")), "")
    assert script_src, csp
    assert "'unsafe-eval'" not in csp
    assert "'unsafe-eval'" not in script_src
    assert "cdnjs.cloudflare.com" not in script_src
    # the protections the CSP exists for are still in place
    assert "frame-ancestors 'none'" in csp
    assert "base-uri 'none'" in csp
    assert "default-src 'self'" in csp


def test_published_export_escapes_script_terminators():
    """User text that contains </script> must not break out of the data block."""
    from pathlib import Path
    src = (Path(__file__).resolve().parents[1] / "frontend" / "src" / "lib" / "publish.js").read_text()
    assert 'JSON.stringify(p).replace(/</g, "\\\\u003c")' in src


def test_ai_context_accepts_string_skills_and_editor_shapes():
    """The AI assistant used to 500 when skills were plain strings."""
    text = api.compact_context({
        "profile": {"name": "Divakar", "title": "Frontend Engineer"},
        "skills": ["React", {"name": "CSS"}, "", None],
        "projects": [{"title": "Portfolify", "desc": "AI portfolio builder", "tech": ["Preact"]}],
        "experience": [{"role": "Lead", "company": "Acme", "start": "2022", "end": "2025", "desc": "Shipped things"}],
        "certifications": ["AWS"],  # tolerate stray strings too
        "target": {"field": "About", "value": "current"},
    })
    assert "Skills: React, CSS" in text
    assert "Project: Portfolify" in text and "AI portfolio builder" in text
    assert "Experience: Lead at Acme" in text and "Shipped things" in text
    assert "TARGET FIELD: About" in text
