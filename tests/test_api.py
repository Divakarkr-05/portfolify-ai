"""API contract tests. The database is replaced with an in-memory fake that
mirrors server/db.py semantics, so the suite runs anywhere with no services."""
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server import main as api  # noqa: E402


class FakeStore:
    def __init__(self):
        self.rows = {}
        self.views = {}

    # -- portfolios -------------------------------------------------------
    def save_portfolio(self, slug, data, edit_key):
        existing = self.rows.get(slug)
        if existing and existing.get("editKey") and existing["editKey"] != edit_key:
            raise PermissionError("taken")
        now = "2026-01-01T00:00:00+00:00"
        self.rows[slug] = {
            "slug": slug,
            "data": data,
            "published": True,
            "publishedAt": (existing or {}).get("publishedAt") or now,
            "updatedAt": now,
            "unpublishedAt": None,
            "editKey": edit_key,
        }
        return {"slug": slug, "publishedAt": now, "updatedAt": now, "editKey": edit_key}

    def get_portfolio(self, slug):
        return self.rows.get(slug)

    def set_published(self, slug, published, edit_key=""):
        row = self.rows.get(slug)
        if not row or row.get("editKey") != edit_key:
            return False
        row["published"] = published
        return True

    def published_portfolios(self):
        return [{"slug": s, "data": r["data"], "updatedAt": r.get("updatedAt")} for s, r in self.rows.items() if r["published"]]

    def delete_portfolio(self, slug, edit_key):
        row = self.rows.get(slug)
        if not row:
            return False
        if row.get("editKey") != edit_key:
            raise PermissionError("key mismatch")
        self.rows.pop(slug, None)
        self.views.pop(slug, None)
        return True

    def views_summary(self, slug):
        return {"views": len(self.views.get(slug, [])), "daily": [], "sources": [], "recent": []}

    def record_view(self, slug, source):
        self.views.setdefault(slug, []).append(source)

    def init(self):
        return True

    def prune_views(self):
        return 0

    def status(self):
        return {"configured": True, "ready": True, "error": None}

    # -- backups ----------------------------------------------------------
    def save_backup(self, code, data):
        self.backups = getattr(self, "backups", {})
        self.backups[code] = data
        return {"code": code, "createdAt": "now", "updatedAt": "now"}

    def get_backup(self, code):
        data = getattr(self, "backups", {}).get(code)
        return None if data is None else {"code": code, "data": data, "createdAt": "now", "updatedAt": "now"}

    def delete_backup(self, code):
        return bool(getattr(self, "backups", {}).pop(code, None))
    def rotate_backup(self, old_code, new_code):
        backups = getattr(self, "backups", {})
        if old_code not in backups:
            return None
        backups[new_code] = backups.pop(old_code)
        return {"code": new_code, "createdAt": "now", "updatedAt": "now"}


@pytest.fixture()
def client():
    fake = FakeStore()
    api.store = fake
    api._buckets.clear()
    return TestClient(api.app)


PORTFOLIO = {"profile": {"name": "Aarav Mehta", "title": "Designer", "intro": "Hello"}, "design": {"accent": "#e9a93f"}}


def publish(client, slug="aarav-mehta-ab12", data=None, key=""):
    return client.post("/api/publish", json={"slug": slug, "data": data or PORTFOLIO, "editKey": key})


def test_health(client):
    body = client.get("/api/health").json()
    assert body["ok"] is True
    assert "ai" in body


def test_publish_returns_key_and_public_page(client):
    res = publish(client)
    assert res.status_code == 200
    key = res.json()["editKey"]
    assert len(key) >= 20

    page = client.get("/p/aarav-mehta-ab12")
    assert page.status_code == 200
    assert "Aarav Mehta" in page.text
    assert "/api/og/aarav-mehta-ab12.png" in page.text
    # the edit key must never leak into the public payload
    assert key not in page.text


def test_publish_escapes_markup(client):
    payload = {"profile": {"name": "</script><img src=x onerror=alert(1)>", "title": "t"}}
    assert publish(client, slug="xss-check-1", data=payload).status_code == 200
    page = client.get("/p/xss-check-1")
    assert "</script><img" not in page.text
    assert "&lt;/script&gt;" in page.text


def test_publish_strips_owner_only_fields_at_any_depth(client):
    payload = {
        "profile": {"name": "Public Name", "title": "Designer"},
        "sourceNote": "Inspired by a private dashboard",
        "meta": {"editKey": "NESTED-SECRET", "keep": "visible"},
    }
    res = publish(client, slug="private-fields-1", data=payload)
    assert res.status_code == 200
    key = res.json()["editKey"]
    body = client.get("/api/published/private-fields-1").json()["data"]
    assert "sourceNote" not in body
    assert "editKey" not in body["meta"]
    assert body["meta"]["keep"] == "visible"
    page = client.get("/p/private-fields-1").text
    assert key not in page
    assert "NESTED-SECRET" not in page
    assert "private dashboard" not in page


def test_publish_rejects_bad_slug_and_size(client):
    assert publish(client, slug="--bad--").status_code == 422
    big = {"profile": {"name": "x" * 200}, "projects": [{"description": "y" * 1_600_000}]}
    assert publish(client, slug="too-big-1", data=big).status_code == 413


def test_hijack_is_blocked_but_owner_can_update(client):
    key = publish(client).json()["editKey"]
    assert publish(client, data={"profile": {"name": "Hacked"}}).status_code == 409
    assert publish(client, data={"profile": {"name": "Aarav v2"}}, key=key).status_code == 200
    assert client.get("/api/published/aarav-mehta-ab12").json()["data"]["profile"]["name"] == "Aarav v2"


def test_unpublish_requires_key(client):
    key = publish(client).json()["editKey"]
    assert client.post("/api/unpublish", json={"slug": "aarav-mehta-ab12", "editKey": "wrong"}).status_code == 403
    assert client.post("/api/unpublish", json={"slug": "aarav-mehta-ab12", "editKey": key}).status_code == 200
    assert client.get("/p/aarav-mehta-ab12").status_code == 410
    assert client.get("/api/published/aarav-mehta-ab12").status_code == 410


def test_unpublished_and_unknown_pages(client):
    assert client.get("/p/never-published-1").status_code == 404
    assert client.get("/api/published/never-published-1").status_code == 404


def test_og_image_cache_is_cleared_when_unpublished(client):
    key = publish(client, slug="og-cache-1").json()["editKey"]
    assert client.get("/api/og/og-cache-1.png").status_code == 200
    assert client.post("/api/unpublish", json={"slug": "og-cache-1", "editKey": key}).status_code == 200
    assert client.get("/api/og/og-cache-1.png").status_code == 410
    assert client.get("/api/badge/og-cache-1.svg").status_code == 404


def test_ssrf_guard_blocks_private_targets(client):
    for url in ("http://169.254.169.254/latest/meta-data/", "file:///etc/passwd", "http://127.0.0.1:3306/"):
        res = client.post("/api/analyze/reference", json={"url": url})
        assert res.status_code == 422, url


def test_bot_views_are_not_counted(client):
    publish(client)
    fake = api.store
    assert client.post("/api/view/aarav-mehta-ab12", headers={"User-Agent": "Twitterbot/1.0"}, json={}).json()["counted"] is False
    assert client.post("/api/view/aarav-mehta-ab12", headers={"User-Agent": "Mozilla/5.0"}, json={}).json()["ok"] is True
    assert len(fake.views["aarav-mehta-ab12"]) == 1


def test_analytics_does_not_leak_names(client):
    publish(client)
    body = client.get("/api/analytics").json()
    assert body["portfolios"] == []
    assert "Aarav" not in json.dumps(body)


def test_backup_code_can_be_rotated_and_old_code_revoked(client):
    created = client.post("/api/backup", json={"data": {"portfolios": [{"id": "pf_rotate"}]}})
    code = created.json()["code"]
    assert len(code) >= 12
    rotated = client.post("/api/backup/rotate", json={"code": code})
    assert rotated.status_code == 200
    new_code = rotated.json()["code"]
    assert new_code != code and len(new_code) >= 12
    assert client.get(f"/api/backup/{code}").status_code == 404
    assert client.get(f"/api/backup/{new_code}").json()["data"]["portfolios"][0]["id"] == "pf_rotate"
    assert client.post("/api/backup/rotate", json={"code": "short"}).status_code == 422
    assert client.post("/api/backup/rotate", json={"code": "does-not-exist"}).status_code == 404
    assert client.delete(f"/api/backup/{new_code}").status_code == 200


def test_ai_check_reports_unconfigured_without_claiming_ai(client, monkeypatch):
    monkeypatch.setattr(api, "ai_status", lambda: {"configured": False, "mode": "demo", "model": "demo-model", "reason": "No key"})
    body = client.get("/api/ai/check").json()
    assert body["ok"] is False
    assert body["configured"] is False
    assert body["mode"] == "demo"


def test_ai_check_makes_a_real_provider_call(client, monkeypatch):
    monkeypatch.setattr(api, "ai_status", lambda: {"configured": True, "mode": "live", "model": "test-model"})
    monkeypatch.setattr(api, "call_ai", lambda *a, **k: "OK")
    body = client.get("/api/ai/check").json()
    assert body["ok"] is True
    assert body["configured"] is True
    assert body["model"] == "test-model"
    assert body["reply"] == "OK"
    assert body["latencyMs"] >= 0


def test_backup_roundtrip(client):
    created = client.post("/api/backup", json={"data": {"portfolios": [{"id": "pf_1"}]}})
    assert created.status_code == 200
    code = created.json()["code"]
    got = client.get(f"/api/backup/{code}")
    assert got.status_code == 200 and got.json()["data"]["portfolios"][0]["id"] == "pf_1"
    assert client.get("/api/backup/short").status_code == 422
    assert client.delete(f"/api/backup/{code}").status_code == 200
    assert client.get(f"/api/backup/{code}").status_code == 404


def test_sitemap_lists_published_portfolios(client):
    publish(client)
    xml = client.get("/sitemap.xml").text
    assert "/p/aarav-mehta-ab12" in xml
    assert client.get("/robots.txt").text.startswith("User-agent: *")


def test_security_headers(client):
    publish(client)
    headers = client.get("/p/aarav-mehta-ab12").headers
    assert headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" in headers
    assert headers["x-frame-options"] == "SAMEORIGIN"


def test_permissions_policy_lists_only_recognised_features(client):
    # Chromium logs "Unrecognized feature" for unknown tokens, so the header must
    # stay limited to widely supported features. The Privacy Sandbox ad features
    # are not used by this app and must never be advertised here.
    policy = client.get("/p/aarav-mehta-ab12").headers.get("permissions-policy", "")
    features = {part.split("=")[0].strip() for part in policy.split(",") if part.strip()}
    assert features == {"camera", "microphone", "geolocation"}, policy
    for unknown in ("attribution-reporting", "private-aggregation", "join-ad-interest-group",
                    "run-ad-auction", "browsing-topics"):
        assert unknown not in policy


def test_spa_deep_links_serve_the_app(client):
    # Hard refresh on a client-side route must return the SPA shell, not a 404.
    page = client.get("/app/dashboard")
    assert page.status_code == 200
    assert "text/html" in page.headers["content-type"]
    assert page.headers.get("cache-control", "").startswith("no-cache")


def test_unknown_assets_and_api_paths_stay_404(client):
    assert client.get("/nope.js").status_code == 404
    assert client.get("/api/nope").status_code == 404


RICH = {
    "profile": {
        "name": "Aarav Mehta", "title": "Frontend engineer · React & design systems",
        "intro": "I build fast, accessible web products for student communities and small teams.",
        "about": "x" * 320, "email": "aarav@example.com", "location": "Bengaluru",
        "avatar": "data:image/png;base64,AA", "links": [{"label": "GitHub", "url": "https://github.com/a"}],
    },
    "skills": [{"name": n} for n in ["React", "TypeScript", "Next.js", "Node.js", "PostgreSQL", "Docker", "AWS", "Figma"]],
    "projects": [
        {"name": "A", "description": "y" * 120, "tech": ["React"], "link": "https://a.dev"},
        {"name": "B", "description": "z" * 120, "tech": ["FastAPI"]},
    ],
    "experience": [{"role": "Intern", "company": "Z", "description": "w" * 90}],
    "education": [{"school": "NIT"}],
    "certifications": [{"name": "AWS Certified Developer", "issuer": "AWS", "year": "2026"}],
    "achievements": [{"title": "Hackathon finalist"}],
    "sections": [{"type": t, "visible": True} for t in ["about", "skills", "projects", "experience", "education", "contact"]],
}


def test_score_rewards_a_complete_portfolio(client):
    res = client.post("/api/score", json={"data": RICH})
    assert res.status_code == 200
    body = res.json()
    assert body["total"] >= 90 and body["grade"] in {"A", "A+"}
    assert len(body["categories"]) == 5
    assert body["fixes"] == []


def test_score_explains_what_is_missing(client):
    body = client.post("/api/score", json={"data": {"profile": {"name": "Nobody"}}}).json()
    assert body["total"] < 40
    assert body["fixes"] and body["fixes"][0]["points"] >= body["fixes"][-1]["points"]
    assert all(f["text"] for f in body["fixes"])


def test_score_rejects_a_missing_payload(client):
    assert client.post("/api/score", json={}).status_code == 422


def test_job_match_finds_covered_and_missing_terms(client):
    jd = "Frontend engineer. React, TypeScript and Figma required. GraphQL and Kubernetes a plus."
    body = client.post("/api/match", json={"description": jd, "data": RICH}).json()
    assert 0 < body["score"] < 100
    matched = {m["term"] for m in body["matched"]}
    missing = {m["term"] for m in body["missing"]}
    assert {"react", "typescript"} <= matched
    assert {"graphql", "kubernetes"} <= missing
    assert body["suggestions"]


def test_job_match_rejects_a_too_short_posting(client):
    assert client.post("/api/match", json={"description": "hi", "data": RICH}).status_code == 422


def test_badge_and_qr_for_a_published_portfolio(client):
    publish(client, data=RICH)
    badge = client.get("/api/badge/aarav-mehta-ab12.svg")
    assert badge.status_code == 200
    assert badge.headers["content-type"].startswith("image/svg+xml")
    assert "/100" in badge.text
    qr = client.get("/api/qr/aarav-mehta-ab12.png")
    assert qr.status_code == 200
    assert qr.content.startswith(b"\x89PNG")


def test_badge_is_404_when_not_published(client):
    assert client.get("/api/badge/nope-1234.svg").status_code == 404


def test_brand_icons_and_manifest_are_real_files(client):
    # The browser asks for /favicon.ico on its own; returning HTML there makes
    # the console log "resource isn't a valid image".
    ico = client.get("/favicon.ico")
    assert ico.status_code == 200
    assert ico.content[:4] == b"\x00\x00\x01\x00"
    assert "icon" in ico.headers["content-type"]
    for path in ("/favicon.png", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png"):
        res = client.get(path)
        assert res.status_code == 200 and res.content[:8] == b"\x89PNG\r\n\x1a\n", path
    manifest = client.get("/manifest.webmanifest")
    assert manifest.status_code == 200
    body = manifest.json()
    assert body["name"] == "Portfolify AI"
    assert {i["sizes"] for i in body["icons"]} >= {"192x192", "512x512"}


def test_pdf_export_returns_a_real_pdf(client):
    payload = {
        "data": {
            "theme": "minimal-dark",
            "profile": {"name": "Ada Lovelace", "title": "Mathematician", "email": "ada@example.com", "about": "Pioneer of computing."},
            "skills": [{"name": "Analytical Engine"}],
            "projects": [{"name": "Notes", "description": "Extensive notes on the engine."}],
            "experience": [{"role": "Analyst", "company": "Babbage & Co", "start": "1842", "end": "1843"}],
            "education": [{"degree": "Mathematics", "school": "Private tuition", "year": "1840"}],
            "certifications": [],
            "achievements": [],
        }
    }
    res = client.post("/api/export/pdf", json=payload)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/pdf")
    assert res.content.startswith(b"%PDF")
    assert "attachment" in res.headers.get("content-disposition", "")
    assert len(res.content) > 1000


def test_pdf_export_escapes_markup_and_rejects_bad_payload(client):
    res = client.post(
        "/api/export/pdf",
        json={"data": {"profile": {"name": "<b>Ada</b> & Co", "about": "Uses <script>alert(1)</script> in a sentence."}}},
    )
    assert res.status_code == 200
    assert res.content.startswith(b"%PDF")
    bad = client.post("/api/export/pdf", json={"data": "not-an-object"})
    assert bad.status_code == 422


def _fake_blueprint():
    from server import reference as ref

    fetched = ref.FetchResult(
        final_url="https://example.com/",
        html="<html><head><title>Example Person</title></head><body><section id='about'><h2>About</h2><p>hello</p></section><section id='projects'><h2>Projects</h2></section></body></html>",
        method="browser",
        computed={
            "body": {"font": "Inter, sans-serif", "background": "rgb(15, 23, 42)", "color": "rgb(226, 232, 240)"},
            "h1": {"font": "Inter, sans-serif", "color": "rgb(226, 232, 240)", "size": "64px", "weight": "700", "spacing": "-1px", "transform": "none"},
            "p": {"color": "rgb(148, 163, 184)"},
            "fontSet": ["Inter, sans-serif"],
            "colorSamples": [{"color": "rgb(234, 179, 8)"}],
        },
        dom_sections=[
            {"tag": "section", "id": "about", "cls": "", "role": "", "heading": "About", "top": 100, "height": 400, "text": "About me", "background": "rgba(0, 0, 0, 0)", "columns": "", "align": "left", "display": "block", "padding": "96px"},
            {"tag": "section", "id": "projects", "cls": "", "role": "", "heading": "Projects", "top": 600, "height": 400, "text": "My work", "background": "rgba(0, 0, 0, 0)", "columns": "", "align": "left", "display": "block", "padding": "96px"},
        ],
        nav={"info": {"position": "fixed"}, "links": [{"text": "About", "href": "#about"}, {"text": "Work", "href": "#work"}], "tag": "nav"},
    )
    bp = ref.blueprint_from(fetched)
    return bp, ref.recipe_from_blueprint(bp)


def test_blueprint_reads_structure_and_colours():
    bp, recipe = _fake_blueprint()
    kinds = [s["type"] for s in bp["sections"]]
    assert "about" in kinds and "projects" in kinds
    assert bp["colors"]["background"] == "#0f172a"
    assert bp["colors"]["accent"] == "#eab308"
    assert bp["navigation"]["count"] == 2
    assert recipe["kicker"] == "Portfolio"  # never copies the reference site's name
    assert "projects" in recipe["sections"]


def test_reference_endpoint_returns_blueprint(client, monkeypatch):
    bp, recipe = _fake_blueprint()
    result = {"blueprint": bp, "recipe": recipe, "warnings": bp.get("warnings", []), "preview": ""}

    def fake_analyze(url, allow_browser=True):
        assert url == "https://example.com"
        return result

    monkeypatch.setattr(api.refengine, "analyze", fake_analyze)
    res = client.post("/api/analyze/reference", json={"url": "https://example.com"})
    assert res.status_code == 200
    body = res.json()
    assert body["engine"] == "reference-v2"
    assert body["blueprint"]["colors"]["accent"] == "#eab308"
    assert body["recipe"]["sections"]
    assert body["facts"]["detected"][:2] == ["about", "projects"]
    assert body["analysis"]["palette"][0] == "#0f172a"


def test_reference_endpoint_maps_engine_errors(client, monkeypatch):
    def boom(url, allow_browser=True):
        raise api.refengine.ReferenceError("Could not reach that site.", 502)

    monkeypatch.setattr(api.refengine, "analyze", boom)
    res = client.post("/api/analyze/reference", json={"url": "https://example.com"})
    assert res.status_code == 502
    assert "reach" in res.json()["detail"]


def test_public_page_csp_allows_only_platform_analytics_origins():
    """Hosting injects Umami (manus-analytics.com) and plausible.io into every
    HTML response; the public page CSP must allow exactly those origins and
    nothing broader."""
    client = TestClient(api.app)
    r = client.get("/p/does-not-exist-csp")
    csp = r.headers["content-security-policy"]
    script = next(d for d in csp.split(";") if d.strip().startswith("script-src"))
    connect = next(d for d in csp.split(";") if d.strip().startswith("connect-src"))
    for directive in (script, connect):
        assert "https://plausible.io" in directive and "https://manus-analytics.com" in directive
        assert "*" not in directive.replace("'self'", "")
    assert "frame-ancestors 'none'" in csp and "base-uri 'none'" in csp
