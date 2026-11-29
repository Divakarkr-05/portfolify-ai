"""Reference website analysis engine.

Turns a public portfolio URL into a structured DESIGN BLUEPRINT — sections,
navigation, layout, typography, colours, components, spacing and responsive
rules — using a real browser render (Playwright, when available) with a static
HTML/CSS fallback. The blueprint is converted into a recipe that the existing
template renderer can draw, so a reference becomes an original portfolio design
rather than a palette applied to a stock template.

Everything here is defensive: SSRF protection, timeouts, byte limits, no
private-network access, and no copying of the source site's text or assets.
"""
from __future__ import annotations

import base64
import ipaddress
import json
import re
import os
import socket
import subprocess
import sys
import threading
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

MAX_HTML_BYTES = 1_500_000
MAX_CSS_FILES = 6
MAX_CSS_BYTES = 400_000
FETCH_TIMEOUT = 12.0
BROWSER_TIMEOUT_MS = 6_000
GOTO_TIMEOUT_MS = 8_000
BLOCKED_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1", "metadata.google.internal"}

SECTION_KEYWORDS: dict[str, list[str]] = {
    "about": ["about", "bio", "who i am", "whoami", "profile", "story", "introduction"],
    "projects": ["project", "work", "portfolio", "case stud", "selected", "creations", "things i", "my work"],
    "experience": ["experience", "career", "work history", "employment", "timeline", "jobs", "positions"],
    "education": ["education", "academic", "university", "school", "training", "studies"],
    "skills": ["skill", "technolog", "toolkit", "stack", "expertise", "capabilit", "tools"],
    "certifications": ["certif", "licens", "credential"],
    "achievements": ["achievement", "award", "honor", "recognition", "speaking"],
    "contact": ["contact", "get in touch", "reach out", "say hello", "hire", "connect", "let's talk", "lets talk"],
}

DEFAULT_ORDER = ["about", "skills", "projects", "experience", "education", "certifications", "achievements", "contact"]


class ReferenceError(Exception):
    """Analysis could not proceed (bad URL, blocked host, timeout)."""

    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.message = message
        self.status = status


# ---------------------------------------------------------------------------
# URL safety
# ---------------------------------------------------------------------------
def assert_public_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ReferenceError("Only http:// and https:// URLs can be analysed.")
    if parsed.username or parsed.password:
        raise ReferenceError("URLs containing embedded credentials cannot be analysed.")
    host = (parsed.hostname or "").lower().strip(".")
    if not host:
        raise ReferenceError("That URL has no hostname.")
    # Evaluation fixtures are served from loopback. This exception exists only
    # when an operator explicitly enables it for the local test harness; it is
    # never on in production.
    if os.environ.get("PORTFOLIFY_TEST_ALLOW_LOCAL") == "1" and host in ("127.0.0.1", "localhost"):
        return url
    if host in BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        raise ReferenceError("Internal or local addresses cannot be analysed.")
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ReferenceError("That domain could not be resolved.") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise ReferenceError("That address resolves to a private network and cannot be analysed.")
    return url


# ---------------------------------------------------------------------------
# Fetching
# ---------------------------------------------------------------------------
@dataclass
class FetchResult:
    final_url: str
    html: str
    css: str = ""
    method: str = "static"
    warnings: list[str] = field(default_factory=list)
    computed: dict[str, Any] = field(default_factory=dict)
    dom_sections: list[dict[str, Any]] = field(default_factory=list)
    nav: dict[str, Any] = field(default_factory=dict)
    mobile: dict[str, Any] = field(default_factory=dict)
    preview: str = ""
    screenshot_px: tuple[int, int] = (0, 0)


def fetch_static(url: str) -> FetchResult:
    headers = {
        "User-Agent": "PortfolifyBot/1.0 (+portfolio reference analysis)",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en",
    }
    current = url
    with httpx.Client(timeout=httpx.Timeout(FETCH_TIMEOUT), follow_redirects=False, headers=headers) as client:
        for _ in range(4):
            assert_public_url(current)
            try:
                with client.stream("GET", current) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        loc = resp.headers.get("location")
                        if not loc:
                            raise ReferenceError("The site redirected without a destination.")
                        current = urljoin(current, loc)
                        continue
                    if resp.status_code >= 400:
                        raise ReferenceError(f"The reference site responded with HTTP {resp.status_code}.")
                    ctype = resp.headers.get("content-type", "")
                    if "html" not in ctype:
                        raise ReferenceError("That URL is not an HTML page.")
                    chunks, size, truncated = [], 0, False
                    for chunk in resp.iter_bytes():
                        if size + len(chunk) > MAX_HTML_BYTES:
                            chunks.append(chunk[: MAX_HTML_BYTES - size])
                            truncated = True
                            break
                        size += len(chunk)
                        chunks.append(chunk)
                    html = b"".join(chunks).decode("utf-8", errors="replace")
                    result = FetchResult(final_url=current, html=html, method="static")
                    if truncated:
                        result.warnings.append("The page HTML was truncated at 1.5 MB before analysis.")
                    return result
            except ReferenceError:
                raise
            except httpx.TimeoutException as exc:
                raise ReferenceError("The reference site took too long to respond.", status=504) from exc
            except httpx.HTTPError as exc:
                raise ReferenceError("The reference site could not be reached.", status=502) from exc
    raise ReferenceError("Too many redirects on the reference site.")


def fetch_css(html: str, base_url: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    links = []
    for link in soup.find_all("link", rel=lambda v: v and "stylesheet" in v):
        href = link.get("href")
        if href:
            links.append(urljoin(base_url, href))
    out, total = [], 0
    headers = {"User-Agent": "PortfolifyBot/1.0 (+portfolio reference analysis)"}
    with httpx.Client(timeout=httpx.Timeout(6.0), follow_redirects=False, headers=headers) as client:
        for href in links[:MAX_CSS_FILES]:
            try:
                current = href
                res = None
                for _ in range(4):
                    assert_public_url(current)
                    res = client.get(current)
                    if res.status_code in (301, 302, 303, 307, 308):
                        loc = res.headers.get("location")
                        if not loc:
                            res = None
                            break
                        current = urljoin(current, loc)
                        continue
                    break
                if res is None:
                    continue
                if res.status_code == 200 and "css" in res.headers.get("content-type", "text/css"):
                    body = res.content[:MAX_CSS_BYTES]
                    total += len(body)
                    out.append(body.decode("utf-8", errors="replace"))
                    if total >= MAX_CSS_BYTES:
                        break
            except Exception:
                continue
    return "\n".join(out)


# JS evaluated inside the rendered page. Kept small and dependency-free.
DOM_SCRIPT = r"""
() => {
  const pick = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      cls: (typeof el.className === "string" ? el.className : "").slice(0, 120),
      role: el.getAttribute("aria-label") || "",
      heading: (el.querySelector("h1,h2,h3") || {}).textContent || "",
      top: Math.round(r.top + window.scrollY),
      height: Math.round(r.height),
      width: Math.round(r.width),
      text: (el.innerText || "").slice(0, 400),
      font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight,
      line: cs.lineHeight, spacing: cs.letterSpacing, transform: cs.textTransform,
      color: cs.color, background: cs.backgroundColor, backgroundImage: cs.backgroundImage,
      radius: cs.borderRadius,
      shadow: cs.boxShadow, border: cs.borderTopWidth + " " + cs.borderTopColor,
      borderBottom: cs.borderBottomWidth + " " + cs.borderBottomStyle + " " + cs.borderBottomColor,
      display: cs.display, align: cs.textAlign, columns: cs.gridTemplateColumns,
      gap: cs.gap, padding: cs.padding, margin: cs.margin,
      justify: cs.justifyContent, align_items: cs.alignItems, flex_direction: cs.flexDirection,
      max_width: cs.maxWidth, min_height: cs.minHeight,
      position: cs.position,
      rows: el.querySelectorAll("li, article, tr").length,
      cards: el.querySelectorAll("article, [class*=card], [class*=project], [class*=work-item]").length,
      images: el.querySelectorAll("img, picture, video").length,
      dates: ((el.innerText || "").match(/\b(19|20)\d{2}\b/g) || []).length
    };
  };
  const candidates = [...document.querySelectorAll("main > section, main > div > section, body > section, section, main > div[id], main > div[class], header, footer")];
  const seen = new Set();
  const sections = [];
  for (const el of candidates) {
    if (seen.has(el)) continue;
    seen.add(el);
    const info = pick(el);
    if (!info || info.height < 40) continue;
    sections.push(info);
  }
  sections.sort((a, b) => a.top - b.top);
  const navCandidates = [...document.querySelectorAll("nav, header")];
  let navEl = null, navScore = -1, navLinks = [];
  for (const candidate of navCandidates) {
    const links = [...candidate.querySelectorAll("a")].filter(a => {
      const text = (a.innerText || "").trim();
      const marker = `${a.className || ""} ${a.id || ""} ${a.getAttribute("aria-label") || ""}`.toLowerCase();
      return text && !/logo|brand|wordmark|avatar|icon/.test(marker) && !/linkedin|github|twitter|instagram|dribbble|behance|mailto:/.test(a.getAttribute("href") || "");
    }).slice(0, 16);
    if (links.length > navScore) {
      navScore = links.length;
      navEl = candidate;
      navLinks = links.map(a => ({text: (a.innerText || "").trim().slice(0, 40), href: a.getAttribute("href") || ""}));
    }
  }
  const navInfo = pick(navEl);
  const buttons = [...document.querySelectorAll("a.button, button, .btn, [class*=button], [class*=cta]")].slice(0, 8).map(pick);
  const cards = [...document.querySelectorAll("[class*=card], article, [class*=project], [class*=work-item]")].slice(0, 10).map(pick);
  const imgs = [...document.querySelectorAll("img")].slice(0, 20).map(img => {
    const r = img.getBoundingClientRect();
    return {src: (img.currentSrc || img.src || "").slice(0, 300), alt: (img.alt || "").slice(0, 120), top: Math.round(r.top + window.scrollY), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height)};
  });
  const body = pick(document.body);
  const h1 = pick(document.querySelector("h1"));
  const h2 = pick(document.querySelector("h2"));
  const p = pick(document.querySelector("p"));
  const link = pick(document.querySelector("a"));
  const container = pick(document.querySelector("main, [class*=container], [class*=wrapper]"));
  const headings = [...document.querySelectorAll("h1,h2,h3")].slice(0, 30).map(h => ({tag: h.tagName.toLowerCase(), text: (h.innerText || "").trim().slice(0, 80), size: getComputedStyle(h).fontSize, weight: getComputedStyle(h).fontWeight, spacing: getComputedStyle(h).letterSpacing, transform: getComputedStyle(h).textTransform}));
  const bgCandidates = [document.documentElement, document.body, ...document.querySelectorAll("main, section, main > div, #root > div, #__next > div, [class*=wrapper], [class*=background], [class*=page]")].slice(0, 80);
  const backgrounds = [];
  for (const el of bgCandidates) {
    const cs = getComputedStyle(el);
    const c = cs.backgroundColor;
    if (!c || c === "rgba(0, 0, 0, 0)" || backgrounds.includes(c)) continue;
    const r = el.getBoundingClientRect();
    if (r.width * Math.max(r.height, 400) < window.innerWidth * window.innerHeight * 0.35) continue;
    backgrounds.push(c);
  }
  const colorSamples = [...document.querySelectorAll("a, button, [class*=accent], [class*=highlight], [class*=tag], [class*=badge], h1 span, h2 span, svg, [class*=link]")].slice(0, 160).map(el => {
    const cs = getComputedStyle(el);
    return {color: cs.color, background: cs.backgroundColor, border: cs.borderTopColor};
  });
  const pageBg = (() => {
    for (const [x, y] of [[10, 10], [window.innerWidth - 10, 10], [window.innerWidth / 2, window.innerHeight / 2]]) {
      let el = document.elementFromPoint(x, y);
      while (el) {
        const c = getComputedStyle(el).backgroundColor;
        if (c && c !== "rgba(0, 0, 0, 0)") return c;
        el = el.parentElement;
      }
    }
    return "";
  })();
  const fontSet = [...new Set([...document.querySelectorAll("body,h1,h2,h3,p,a,button")].slice(0, 120).map(el => getComputedStyle(el).fontFamily))].slice(0, 12);
  const loadedFonts = [...document.fonts].map(f => f.family).slice(0, 20);
  const radii = [...document.querySelectorAll("a,button,[class*=card]")].slice(0, 40).map(el => getComputedStyle(el).borderRadius).filter(Boolean);
  const gradients = [];
  for (const el of bgCandidates) {
    const bi = getComputedStyle(el).backgroundImage;
    if (bi && bi.includes("gradient") && !gradients.includes(bi)) gradients.push(bi.slice(0, 400));
  }
  const motion = [];
  for (const el of [...document.querySelectorAll("a, button, [class*=card], [class*=hero], h1")].slice(0, 120)) {
    const cs = getComputedStyle(el);
    const transition = `${cs.transitionProperty} ${cs.transitionDuration}`.trim();
    const animation = `${cs.animationName} ${cs.animationDuration}`.trim();
    if ((transition && !/^all 0s|^none 0s|^0s/.test(transition)) || (animation && !/^none/.test(animation))) {
      motion.push({transition, animation});
      if (motion.length >= 5) break;
    }
  }
  const navLink = pick(document.querySelector("nav a"));
  const h1El = document.querySelector("h1");
  let h1Bg = "";
  if (h1El) {
    let el = h1El;
    while (el) {
      const c = getComputedStyle(el).backgroundColor;
      if (c && c !== "rgba(0, 0, 0, 0)") { h1Bg = c; break; }
      el = el.parentElement;
    }
  }
  const heroImage = imgs.find(i => i.width >= 180 && i.top < 1100) || null;
  const bodySize = parseFloat(getComputedStyle(document.body).fontSize) || 16;
  return {sections, nav: {info: navInfo, links: navLinks, tag: navEl ? navEl.tagName.toLowerCase() : ""}, h1Bg, buttons, cards, imgs, styles: {body, h1, h2, p, link, container}, headings, backgrounds, pageBg, radii, colorSamples, fontSet, loadedFonts, gradients, motion, navLink, heroImage, bodySize, bodyLine: getComputedStyle(document.body).lineHeight, page: {width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight}};
}
"""

MOBILE_SCRIPT = r"""
() => {
  const nav = document.querySelector("header nav") || document.querySelector("nav") || document.querySelector("header");
  const cs = nav ? getComputedStyle(nav) : null;
  const burger = [...document.querySelectorAll("button, [class*=menu], [class*=hamburger], [class*=toggle]")].some(el => /menu|hamburger|toggle|nav/i.test((el.className || "") + " " + (el.getAttribute("aria-label") || "")));
  const columns = [...document.querySelectorAll("section, main > div")].slice(0, 20).map(el => {
    const c = getComputedStyle(el).gridTemplateColumns;
    return c && c !== "none" ? c.split(" ").filter(Boolean).length : 0;
  });
  const bodyFont = parseFloat(getComputedStyle(document.body).fontSize) || 16;
  const headingFont = parseFloat(getComputedStyle(document.querySelector("h1") || document.body).fontSize) || bodyFont;
  const hiddenSections = [...document.querySelectorAll("section")].filter(el => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display === "none" || s.visibility === "hidden" || r.height < 1;
  }).length;
  return {
    navDisplay: cs ? cs.display : "",
    burger,
    maxColumns: Math.max(0, ...columns),
    width: window.innerWidth,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    bodyFont,
    headingFont,
    stacked: Math.max(0, ...columns) <= 1,
    hiddenSections,
  };
}
"""


def _decode_preview(png: bytes, width: int) -> str:
    try:
        from PIL import Image
        import io

        im = Image.open(io.BytesIO(png)).convert("RGB")
        ratio = width / max(1, im.width)
        if ratio < 1:
            im = im.resize((width, max(1, int(im.height * ratio))), Image.LANCZOS)
        if im.height > 1400:
            im = im.crop((0, 0, im.width, 1400))
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=62)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return ""


_BROWSER = {"checked": False, "ok": False}
_BROWSER_LOCK = threading.Lock()


def _launch(pw):
    exe = os.environ.get("CHROMIUM_PATH") or None
    return pw.chromium.launch(headless=True, executable_path=exe, args=["--no-sandbox", "--disable-dev-shm-usage"])


def _launch_probe() -> bool:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = _launch(pw)
        browser.close()
    return True


def ensure_browser(install: bool = False) -> bool:
    """Make sure Chromium is usable. Installs it once when the runtime ships Playwright without browsers."""
    with _BROWSER_LOCK:
        if _BROWSER["checked"]:
            return _BROWSER["ok"]
        _BROWSER["checked"] = True
        try:
            _BROWSER["ok"] = _launch_probe()
        except Exception:
            _BROWSER["ok"] = False
        if not _BROWSER["ok"] and install:
            for args in (["install", "chromium"], ["install", "--with-deps", "chromium"]):
                try:
                    subprocess.run([sys.executable, "-m", "playwright", *args], timeout=420, check=False, capture_output=True)
                    _BROWSER["ok"] = _launch_probe()
                except Exception:
                    _BROWSER["ok"] = False
                if _BROWSER["ok"]:
                    break
        return _BROWSER["ok"]


def fetch_rendered(url: str) -> FetchResult:
    """Render in Chromium via Playwright. Raises ImportError/RuntimeError when unavailable."""
    from playwright.sync_api import sync_playwright  # imported lazily on purpose

    with sync_playwright() as pw:
        try:
            browser = _launch(pw)
        except Exception as exc:  # pragma: no cover - environment dependent
            raise RuntimeError(f"Chromium is not available: {exc}") from exc
        try:
            ctx = browser.new_context(
                viewport={"width": 1440, "height": 900},
                user_agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 PortfolifyBot/1.0",
                java_script_enabled=True,
            )
            page = ctx.new_page()
            page.set_default_timeout(BROWSER_TIMEOUT_MS)
            blocked: list[str] = []
            page.route("**/*", _route_filter(blocked))
            try:
                response = page.goto(url, wait_until="domcontentloaded", timeout=GOTO_TIMEOUT_MS)
            except Exception as exc:
                if blocked:
                    raise ReferenceError("The reference site or one of its resources points to a private network and was blocked.") from exc
                raise
            if response is not None and response.status >= 400:
                raise ReferenceError(f"The reference site responded with HTTP {response.status}.")
            assert_public_url(page.url)
            try:
                page.wait_for_load_state("networkidle", timeout=2000)
            except Exception:
                pass
            _scroll_page(page)
            html = page.content()
            data = page.evaluate(DOM_SCRIPT)
            preview = ""
            try:
                png = page.screenshot(full_page=True, type="jpeg", quality=72, timeout=5000)
                preview = _decode_preview(png, 720)
            except Exception:
                preview = ""
            # mobile pass
            mobile: dict[str, Any] = {}
            try:
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(300)
                mobile = page.evaluate(MOBILE_SCRIPT)
            except Exception:
                mobile = {}
            return FetchResult(
                final_url=page.url,
                html=html,
                method="browser",
                computed={
                    **(data.get("styles") or {}),
                    "backgrounds": data.get("backgrounds") or [],
                    "pageBg": data.get("pageBg") or "",
                    "radii": data.get("radii") or [],
                    "buttons": data.get("buttons") or [],
                    "cards": data.get("cards") or [],
                    "headings": data.get("headings") or [],
                    "colorSamples": data.get("colorSamples") or [],
                    "fontSet": data.get("fontSet") or [],
                    "loadedFonts": data.get("loadedFonts") or [],
                    "gradients": data.get("gradients") or [],
                    "motion": data.get("motion") or [],
                    "navLink": data.get("navLink") or {},
                    "heroImage": data.get("heroImage") or {},
                    "bodySize": data.get("bodySize") or 0,
                    "bodyLine": data.get("bodyLine") or "",
                    "h1Bg": data.get("h1Bg") or "",
                },
                dom_sections=data.get("sections") or [],
                nav={"info": data.get("nav", {}).get("info"), "links": data.get("nav", {}).get("links", []), "tag": data.get("nav", {}).get("tag", "")},
                mobile=mobile,
                preview=preview,
                screenshot_px=(1440, int((data.get("page") or {}).get("height") or 0)),
            )
        finally:
            browser.close()


def _route_filter(blocked: list[str] | None = None):  # pragma: no cover - browser side effect
    """Build a Playwright route handler that re-validates every request.

    This covers the initial document, redirect targets and all subresources
    (scripts, images, XHR, iframes), so a public page cannot pivot into the
    private network after the first URL check.
    """

    def handler(route) -> None:
        try:
            rtype = route.request.resource_type
            if rtype in ("media", "font"):
                return route.abort()
            target = route.request.url
            if target.startswith(("http://", "https://")):
                try:
                    assert_public_url(target)
                except ReferenceError:
                    if blocked is not None:
                        blocked.append(target)
                    return route.abort()
            return route.continue_()
        except Exception:
            return None

    return handler


def _scroll_page(page) -> None:  # pragma: no cover - browser side effect
    try:
        height = page.evaluate("Math.min(document.body.scrollHeight, 8000)")
        step = 1200
        for y in range(0, int(height), step):
            page.evaluate(f"window.scrollTo(0, {y})")
            page.wait_for_timeout(60)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Static extraction
# ---------------------------------------------------------------------------
def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").lower()).strip()


def classify_section(haystack: str, heading: str = "") -> str | None:
    hay = _norm(f"{haystack} {heading}")
    best, score = None, 0
    for kind, words in SECTION_KEYWORDS.items():
        s = sum(2 if w in heading.lower() else 1 for w in words if w in hay)
        if s > score:
            best, score = kind, s
    return best


def static_sections(html: str) -> list[dict[str, Any]]:
    soup = BeautifulSoup(html, "html.parser")
    out = []
    seen_ids = set()
    candidates = soup.select("main > section, main > div > section, body > section, section, main > div[id], main > div[class], header, footer")
    for order, el in enumerate(candidates):
        key = id(el)
        if key in seen_ids:
            continue
        seen_ids.add(key)
        heading_el = el.find(["h1", "h2", "h3"])
        heading = heading_el.get_text(" ", strip=True)[:90] if heading_el else ""
        marker = " ".join(filter(None, [el.get("id") or "", " ".join(el.get("class") or []), el.get("aria-label") or ""]))
        kind = classify_section(marker, heading)
        text = el.get_text(" ", strip=True)
        if not kind:
            kind = classify_section(text[:300])
        if not kind and el.name in ("header", "footer"):
            kind = "nav" if el.name == "header" else "footer"
        if not kind and el.name == "section" and len(text) > 40 and sum(1 for x in out if x["type"] == "content") < 3:
            kind = "content"
        if not kind:
            continue
        out.append({
            "type": kind,
            "heading": heading,
            "order": order,
            "tag": el.name,
            "marker": marker[:120],
            "text_len": len(text),
            "height": 0,
            "images": len(el.find_all("img")),
            "rows": len(el.find_all(["li", "article", "tr"])) or len(el.find_all(recursive=False)),
            "dates": len(re.findall(r"\b(?:19|20)\d{2}\b", text)),
            "cards": len(el.select("article, [class*=card], [class*=project], [class*=work-item]")),
            "source": "static",
        })
    # fall back to heading-only detection when wrappers are anonymous divs
    if not out:
        for order, h in enumerate(soup.find_all(["h1", "h2", "h3"])):
            kind = classify_section(h.get_text(" ", strip=True))
            if kind:
                out.append({"type": kind, "heading": h.get_text(" ", strip=True)[:90], "order": order, "tag": h.name, "marker": "", "text_len": 0, "height": 0, "images": 0, "rows": 0, "dates": 0, "cards": 0, "source": "heading"})
    return out


def static_nav(html: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "html.parser")
    candidates = soup.find_all(["nav", "header"])
    best_nav, best_links = None, []
    for nav in candidates:
        links = []
        for a in nav.find_all("a", href=True):
            text = a.get_text(" ", strip=True)[:40]
            href = a.get("href") or ""
            marker = " ".join(filter(None, [a.get("class") and " ".join(a.get("class")), a.get("id") or "", a.get("aria-label") or "", a.get("rel") and " ".join(a.get("rel"))])).lower()
            if not text or re.search(r"\b(logo|brand|wordmark|avatar|icon)\b", marker):
                continue
            if re.search(r"linkedin|github|twitter|instagram|dribbble|behance|mailto:", href, re.I):
                continue
            links.append({"text": text, "href": href})
        links = links[:16]
        # Prefer the navigation with the most usable section links, not the
        # first header (which often contains only a wordmark).
        if len(links) > len(best_links):
            best_nav, best_links = nav, links
    if best_nav is None:
        best_nav = soup.find("nav") or soup.find("header")
    return {"info": {"tag": best_nav.name if best_nav else "", "position": "static"}, "links": best_links, "tag": best_nav.name if best_nav else ""}


def static_styles(html: str, css: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "html.parser")
    inline = " ".join(s.get("style") or "" for s in soup.find_all(style=True))
    blocks = " ".join(st.get_text() for st in soup.find_all("style"))
    text = f"{inline} {blocks} {css}"[:900000]

    def first(prop: str) -> str:
        m = re.search(rf"(?:^|[;{{}}\s]){prop}\s*:\s*([^;}}]+)", text)
        return m.group(1).strip() if m else ""

    font_names = [f.strip().strip('"\'') for f in re.findall(r"font-family\s*:\s*([^;}}]+)", text)]
    colours = Counter(h.lower() for h in HEX_RE.findall(text))
    for r, g, b in RGB_RE.findall(text):
        colours["#%02x%02x%02x" % (min(255, int(r)), min(255, int(g)), min(255, int(b)))] += 1
    palette = [c for c, _ in colours.most_common(24)]
    bg = ""
    m = re.search(r"(?:^|[}}\s])(?:html|body|:root)[^{]{0,60}\{[^}]{0,500}?background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6}|rgb\([^)]+\))", text)
    if m:
        bg = m.group(1)
    if not bg:
        bg = first("background-color") or first("background")
    ink = first("color")
    radius = first("border-radius")
    heading_size = ""
    m = re.search(r"(?:^|[}}\s])h1[^{]{0,30}\{[^}]{0,300}?font-size\s*:\s*([^;}}]+)", text)
    if m:
        heading_size = m.group(1)
    return {
        "body": {"font": font_names[0] if font_names else "", "background": bg, "color": ink},
        "h1": {"size": heading_size, "transform": first("text-transform")},
        "radii": [radius] if radius else [],
        "palette": palette,
        "css_chars": len(text),
        "font_names": font_names[:8],
    }


# ---------------------------------------------------------------------------
# Blueprint construction
# ---------------------------------------------------------------------------
HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b")
RGB_RE = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})")
GRADIENT_RE = re.compile(r"linear-gradient\(((?:[^()]|\([^()]*\))*)\)", re.I)


def gradient_tokens(values: list[Any] | str) -> dict[str, Any]:
    """Extract the first usable linear gradient as structured tokens."""
    blob = values if isinstance(values, str) else "\n".join(str(v) for v in values or [])
    for match in GRADIENT_RE.finditer(blob):
        inner = match.group(1)
        colours: list[str] = []
        for r, g, b in RGB_RE.findall(inner):
            colours.append("#%02x%02x%02x" % (min(255, int(r)), min(255, int(g)), min(255, int(b))))
        colours.extend(h.lower() for h in HEX_RE.findall(inner))
        # keep source order by scanning positions
        ordered = sorted(
            [(m.start(), "#%02x%02x%02x" % (min(255, int(m.group(1))), min(255, int(m.group(2))), min(255, int(m.group(3))))) for m in RGB_RE.finditer(inner)]
            + [(m.start(), m.group(0).lower()) for m in HEX_RE.finditer(inner)]
        )
        stops = [c for _, c in ordered]
        if len(stops) >= 2:
            angle_match = re.match(r"\s*(-?[\d.]+)deg", inner)
            angle = int(float(angle_match.group(1))) if angle_match else 135
            return {"enabled": True, "from": stops[0], "to": stops[-1], "angle": angle, "stops": stops[:4], "css": match.group(0)[:300]}
    return {"enabled": False}


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    try:
        return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    except ValueError:
        return (128, 128, 128)


def to_hex(value: str) -> str:
    if not value:
        return ""
    value = value.strip().lower()
    if value.startswith("#"):
        if len(value) == 4:
            return "#" + "".join(c * 2 for c in value[1:])
        return value[:7] if len(value) >= 7 else ""
    am = re.match(r"rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)", value)
    if am and float(am.group(1)) <= 0.01:
        return ""
    m = RGB_RE.match(value)
    if m:
        r, g, b = (min(255, int(x)) for x in m.groups())
        return "#%02x%02x%02x" % (r, g, b)
    return ""



def luminance(hex_color: str) -> float:
    r, g, b = (v / 255 for v in hex_to_rgb(hex_color))
    r, g, b = (v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in (r, g, b))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def saturation(hex_color: str) -> float:
    r, g, b = (v / 255 for v in hex_to_rgb(hex_color))
    mx, mn = max(r, g, b), min(r, g, b)
    return 0.0 if mx == 0 else (mx - mn) / mx


def contrast_ratio(a: str, b: str) -> float:
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def mix(a: str, b: str, weight: float) -> str:
    """Blend colour b into a by weight (0..1)."""
    ca, cb = hex_to_rgb(a), hex_to_rgb(b)
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * weight) for x, y in zip(ca, cb))


def px(value: Any, default: float = 0.0) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    m = re.match(r"\s*([\d.]+)px", str(value or ""))
    return float(m.group(1)) if m else default


def preview_background(preview: str) -> str:
    """Most common colour along the screenshot edges — a reliable page background."""
    try:
        import base64
        import io
        from PIL import Image
        raw = base64.b64decode(preview.split(",", 1)[1])
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        w, h = img.size
        points = [(3, 3), (w - 4, 3), (w // 2, h // 2), (3, h // 2), (w - 4, h // 2), (w // 2, h - 4)]
        cols = [img.getpixel(p) for p in points]
        r, g, b = Counter(cols).most_common(1)[0][0]
        return "#%02x%02x%02x" % (r, g, b)
    except Exception:
        return ""


def blueprint_from(fetched: FetchResult, html_for_static: str | None = None) -> dict[str, Any]:
    warnings: list[str] = list(fetched.warnings)
    soup = BeautifulSoup(fetched.html, "html.parser")
    title = (soup.title.string or "").strip() if soup.title and soup.title.string else ""

    # ---- sections ----
    sections: list[dict[str, Any]] = []
    if fetched.dom_sections:
        for order, s in enumerate(fetched.dom_sections):
            heading = re.sub(r"\s+", " ", (s.get("heading") or "")).strip()[:90]
            kind = classify_section(f"{s.get('id', '')} {s.get('cls', '')} {s.get('role', '')}", heading)
            # Landmarks are never content sections, even when their link text
            # happens to contain section words such as "About" or "Work".
            if not kind and s.get("tag") in ("header", "footer"):
                kind = "nav" if s.get("tag") == "header" else "footer"
            # A top-of-page section with its own h1 is the hero, even when its
            # copy mentions "projects" or "work". Classifying it as a content
            # section would merge it into the real projects section and lose
            # the reference's hero composition.
            if not kind and order <= 1 and (s.get("height") or 0) >= 120 and s.get("heading") and s.get("tag") == "section":
                kind = "intro"
            if not kind and s.get("text"):
                kind = classify_section(re.sub(r"\s+", " ", s["text"])[:300])
            if not kind:
                if (s.get("height") or 0) >= 120 and order <= 1 and not any(x["type"] == "intro" for x in sections):
                    kind = "intro"
                elif (s.get("height") or 0) >= 120 and sum(1 for x in sections if x["type"] == "content") < 3:
                    kind = "content"
                else:
                    continue
            sections.append({
                "type": kind,
                "heading": heading,
                "order": order,
                "top": s.get("top", 0),
                "height": s.get("height", 0),
                "images": s.get("images", 0),
                "columns": len([part for part in str(s.get("columns") or "").split() if part.endswith(("px", "fr", "%"))]),
                "align": s.get("align", ""),
                "display": s.get("display", ""),
                "padding": s.get("padding", ""),
                "background": to_hex(s.get("background", "")),
                "background_image": str(s.get("backgroundImage") or "")[:300],
                "cards": s.get("cards", 0),
                "rows": s.get("rows", 0),
                "dates": s.get("dates", 0),
                "gap": s.get("gap", ""),
                "border": s.get("border", ""),
                "border_bottom": s.get("borderBottom", ""),
                "radius": s.get("radius", ""),
                "justify": s.get("justify", ""),
                "align_items": s.get("align_items", ""),
                "flex_direction": s.get("flex_direction", ""),
                "max_width": s.get("max_width", ""),
                "min_height": s.get("min_height", ""),
                "font": s.get("font", ""),
                "size": s.get("size", ""),
                "weight": s.get("weight", ""),
                "source": "dom",
            })
    if not sections:
        sections = static_sections(html_for_static or fetched.html)
        if sections:
            warnings.append("Browser DOM inspection returned no section wrappers — sections were inferred from headings and landmarks.")
    elif not any(s["type"] not in ("nav", "footer", "intro", "content") for s in sections):
        inferred = [s for s in static_sections(html_for_static or fetched.html) if s["type"] not in ("nav", "footer")]
        if inferred:
            sections.extend(inferred)
            warnings.append("The rendered page had no labelled portfolio sections — some sections were inferred from headings.")

    # de-duplicate: keep the first occurrence per type, merge repeats (e.g. multiple project rows)
    by_type: dict[str, dict[str, Any]] = {}
    for s in sections:
        t = s["type"]
        if t in ("nav", "footer"):
            continue
        if t not in by_type:
            by_type[t] = s
        else:
            by_type[t]["height"] = max(by_type[t].get("height", 0), s.get("height", 0))
    detected = [by_type[t] for t in sorted(by_type, key=lambda k: by_type[k]["order"])]

    if not detected:
        warnings.append("No portfolio sections could be identified. The site may hide its content behind JavaScript, login, or a canvas renderer.")
    elif not any(t in DEFAULT_ORDER for t in by_type):
        warnings.append("This page does not follow a classic portfolio layout (it may be a blog, gallery or product page). Its typography, colours and spacing are kept, but a standard portfolio section order will be used.")
    if not any(t == "projects" for t in by_type):
        warnings.append("No projects/work section was detected — the generated design will use the projects section only if you add projects.")

    # ---- navigation ----
    nav = fetched.nav or {}
    nav_links = nav.get("links") or []
    if not nav_links:
        nav = static_nav(html_for_static or fetched.html)
        nav_links = nav.get("links") or []
        if nav_links:
            warnings.append("Navigation was read from the static HTML (no rendered navigation found).")
    nav_info = nav.get("info") or {}
    nav_position = (nav_info.get("position") or "").lower()
    nav_style = "top"
    nav_width = nav_info.get("width") or 1440
    nav_vertical = (nav_info.get("flex_direction") or "").lower() == "column"
    if nav_width < 260 and (nav_position in ("fixed", "sticky") or nav.get("tag") in ("aside", "nav")):
        nav_style = "side"
    if nav_vertical and nav_width < 320:
        nav_style = "side"
    if nav.get("tag") == "aside":
        nav_style = "side"
    if not nav_links:
        nav_style = "none"
        warnings.append("No navigation links were detected — the design will use a minimal mark instead of a menu.")

    # ---- layout ----
    styles = fetched.computed or static_styles(html_for_static or fetched.html, fetched.css)
    body_style = styles.get("body") or {}
    h1_style = styles.get("h1") or {}
    h2_style = styles.get("h2") or {}
    def _column_count(value: Any) -> int:
        if isinstance(value, (int, float)):
            return int(value)
        text = str(value or "").strip()
        if not text or text in ("none", "normal"):
            return 0
        return len([part for part in text.split() if part.endswith(("px", "fr", "%"))])

    page_columns = max([_column_count(s.get("columns")) for s in sections] or [0])
    hero_section = next((s for s in detected if s["type"] == "intro"), detected[0] if detected else None)
    hero_align = (h1_style.get("align") or (hero_section or {}).get("align") or "left")
    align = hero_align
    hero = hero_section
    hero_images = sum(1 for s in (fetched.dom_sections or []) if s.get("images"))
    hero_columns = _column_count(hero.get("columns")) if hero else 0
    split = bool(hero_columns >= 2 and hero and hero.get("height", 0) > 280)
    card_sections = sum(1 for s in sections if (s.get("cards") or 0) >= 2)
    grid_evidence = bool(page_columns >= 3 or card_sections >= 2)
    system = "split-hero" if split else "centred" if align == "center" else "sidebar" if nav_style == "side" else "grid" if grid_evidence else "editorial"
    container = 1180
    cont = styles.get("container") or {}
    if cont.get("width"):
        measured = int(px(cont["width"], 1180))
        if 600 <= measured <= 2000:
            container = max(measured, 960)

    # ---- typography ----
    def readable_family(value: str) -> str:
        skip = {"blinkmacsystemfont", "-apple-system", "system-ui", "segoe ui", "ui-sans-serif", "ui-serif"}
        for part in str(value or "").split(","):
            name = part.strip().strip('"\'')
            if len(name) < 2:
                continue
            if not name or name.lower() in ("sans-serif", "serif", "monospace", "system-ui", "inherit", "initial"):
                continue
            if name.lower() in skip:
                continue
            if re.search(r"[A-Za-z]W\d\d", name) and " " not in name:
                continue
            if name.startswith("__") or re.fullmatch(r"[a-z0-9_-]{12,}", name):
                continue
            return name
        return ""

    heading_font = readable_family(h1_style.get("font", ""))
    if not heading_font:
        for f in styles.get("loadedFonts") or []:
            if readable_family(f):
                heading_font = readable_family(f)
                break
    body_font = readable_family(body_style.get("font", ""))
    if body_font in ("Times New Roman", "Times", "Arial", "Helvetica"):
        body_font = ""
    if not body_font:
        for f in styles.get("fontSet") or []:
            name = readable_family(f)
            if name and name not in ("Times New Roman", "Times", "Arial", "Helvetica"):
                body_font = name
                break
    font_names = styles.get("font_names") or []
    if not heading_font and font_names:
        heading_font = readable_family(font_names[0])
    heading_size = px(h1_style.get("size", ""), 0)
    if not heading_size:
        heading_size = px((static_styles(html_for_static or fetched.html, fetched.css).get("h1") or {}).get("size", ""), 0)
    weight = h1_style.get("weight", "")
    transform = (h1_style.get("transform") or "").lower()
    spacing = h1_style.get("spacing", "normal")
    line = h1_style.get("line", "")
    char_class = "sans"
    if re.search(r"mono|courier|consolas|menlo|code", heading_font, re.I):
        char_class = "mono"
    elif re.search(r"georgia|times|playfair|fraunces|newsreader|lora|garamond|tiempos|recoleta|canela|serif", re.sub(r"sans-serif", "", heading_font), re.I) or (re.search(r"serif", re.sub(r"sans-serif", "", str(h1_style.get("font", ""))), re.I) and "sans" not in str(h1_style.get("font", "")).lower()):
        char_class = "serif"
    elif re.search(r"display|bebas|anton|archivo|clash|syne", heading_font, re.I):
        char_class = "display"

    # ---- colours ----
    color_counts: Counter[str] = Counter()
    for colour in (styles.get("palette") or []):
        if to_hex(colour):
            color_counts[to_hex(colour)] += 2
    for value in (styles.get("backgrounds") or []):
        h = to_hex(value)
        if h:
            color_counts[h] += 3
    raw_css = ""
    if not fetched.computed:
        raw_css = static_styles(html_for_static or fetched.html, fetched.css)
        for h in HEX_RE.findall(json.dumps(raw_css) + json.dumps(fetched.html[:200000])):
            color_counts[h.lower()] += 1
        for r, g, b in RGB_RE.findall(json.dumps(raw_css) + json.dumps(fetched.html[:200000])):
            color_counts["#%02x%02x%02x" % (min(255, int(r)), min(255, int(g)), min(255, int(b)))] += 1
    css_text = fetched.css or raw_css or ""
    sampled_bg = next((to_hex(c) for c in (styles.get("backgrounds") or []) if to_hex(c)), "")
    bg = to_hex(body_style.get("background", "")) or preview_background(fetched.preview) or to_hex(styles.get("pageBg") or "") or sampled_bg or (color_counts.most_common(1)[0][0] if color_counts else "")
    ink = to_hex(h1_style.get("color", "")) or to_hex(body_style.get("color", "")) or to_hex((styles.get("p") or {}).get("color", ""))
    for sample in (styles.get("colorSamples") or []):
        for key in ("color", "background", "border"):
            h = to_hex(sample.get(key, ""))
            if h:
                color_counts[h] += 1
    if not bg:
        bg = "#0b0b0c" if (ink and luminance(ink) > 0.6) else "#faf7f0"
    if not ink:
        ink = "#f4f0e8" if luminance(bg) < 0.4 else "#1f1f1d"
    if contrast_ratio(ink, bg) < 3.2:
        ink = "#f4f0e8" if luminance(bg) < 0.4 else "#1f1f1d"
    accent = ""
    for colour, _ in color_counts.most_common(40):
        if colour in (bg, ink):
            continue
        sat = saturation(colour)
        lum = luminance(colour)
        if sat > 0.25 and 0.03 < lum < 0.92:
            accent = colour
            break
    if not accent:
        accent = "#d7a14a" if luminance(bg) < 0.4 else "#9c4a2f"
    if accent in (bg, ink):
        accent = "#d7a14a" if luminance(bg) < 0.4 else "#9c4a2f"
    surface = mix(bg, "#ffffff", 0.06) if luminance(bg) < 0.4 else mix(bg, "#000000", 0.04)

    # ---- components ----
    radii = [r for r in (styles.get("radii") or []) if r and r != "0px"]
    radius_px = max((px(r, 0) for r in radii), default=0)
    radius = "pill" if radius_px >= 20 else "soft" if radius_px >= 6 else "sharp"
    has_shadow = bool(styles.get("shadow"))
    buttons = styles.get("buttons") or []
    cards = styles.get("cards") or []
    card_radius = max((px(c.get("radius", ""), 0) for c in cards), default=radius_px)

    # ---- spacing ----
    gaps = [px(s.get("gap", ""), 0) for s in (fetched.dom_sections or [])]
    gap = max([g for g in gaps if g] or [0])
    paddings = [px((s.get("padding") or "").split(" ")[0], 0) for s in (fetched.dom_sections or [])]
    section_pad = max([p for p in paddings if p] or [0])
    density = "spacious" if section_pad >= 110 or gap >= 40 else "compact" if section_pad and section_pad <= 56 else "regular"

    # ---- responsive ----
    mobile = fetched.mobile or {}
    max_mobile_columns = mobile.get("maxColumns") or 1
    responsive = {
        "desktop_columns": max(page_columns, 1),
        "mobile_columns": max_mobile_columns if max_mobile_columns else 1,
        "nav_collapse": bool(mobile.get("burger")) or (mobile.get("navDisplay") == "none"),
        "fluid_type": True,
        "stack_hero": True,
        "overflow": bool(mobile.get("overflow")),
        "mobile_body_size": mobile.get("bodyFont") or None,
        "mobile_heading_size": mobile.get("headingFont") or None,
        "hidden_sections": mobile.get("hiddenSections") or 0,
        "source": "browser" if mobile else "inferred",
    }

    # ---- ordering ----
    order = [s["type"] for s in detected]
    for t in DEFAULT_ORDER:
        if t not in order and t not in ("about",) and any(s["type"] == t for s in detected):
            order.append(t)
    if "contact" not in order:
        warnings.append("No contact section was detected; a contact section is included only if you provide contact details.")

    project_section = by_type.get("projects") or {}
    experience_section = by_type.get("experience") or {}
    project_cards = max(len(cards), project_section.get("cards") or 0)
    timeline = bool(experience_section and ((experience_section.get("rows") or 0) >= 2 or (experience_section.get("dates") or 0) >= 2))

    # ---- design tokens (measured where possible, inferred otherwise) ----
    gradient = gradient_tokens(styles.get("gradients") or [])
    if not gradient["enabled"] and css_text:
        gradient = gradient_tokens(css_text)
    if gradient["enabled"] and luminance(bg) > 0.82:
        bg = gradient["from"]
        if contrast_ratio(ink, bg) < 3.2:
            ink = "#f4f0e8" if luminance(bg) < 0.4 else "#1f1f1d"
        surface = mix(bg, "#ffffff", 0.08) if luminance(bg) < 0.4 else mix(bg, "#000000", 0.05)
    band = to_hex(styles.get("h1Bg") or "")
    band_enabled = bool(band and band != bg and contrast_ratio(band, bg) > 1.4)
    body_size = px(styles.get("bodySize"), 0) or px(body_style.get("size", ""), 0) or 16
    h2_style = styles.get("h2") or {}
    h2_size = px(h2_style.get("size", ""), 0)
    nav_link = styles.get("navLink") or {}
    nav_case = (nav_link.get("transform") or "").lower()
    nav_spacing = nav_link.get("spacing") or ""
    button0 = (buttons or [{}])[0] or {}
    card0 = (cards or [{}])[0] or {}
    section_borders = sum(1 for s in sections if str(s.get("border", "")).split(" ")[0] not in ("", "0px"))
    motion = styles.get("motion") or []
    motion_blob = json.dumps(motion).lower()
    motion_kind = "none"
    if motion:
        motion_kind = "marquee" if "marquee" in motion_blob or "scroll" in motion_blob else "transition"
    hero_image = styles.get("heroImage") or {}
    shadows_measured = bool(has_shadow) or any("box-shadow" in str(c.get("shadow", "")) and "none" not in str(c.get("shadow", "")) for c in cards)

    # ---- per-section design system (background, columns, rhythm, media) ----
    # The reference page is a sequence of differently designed bands; a single
    # page-level palette cannot express it. Keep each detected section's own
    # design so the generator can reproduce the rhythm rather than one template.
    def _design_for_section(s: dict[str, Any]) -> dict[str, Any]:
        cols = _column_count(s.get("columns"))
        bg_img = str(s.get("background_image") or "")
        grad = gradient_tokens(bg_img) if "gradient" in bg_img.lower() else {"enabled": False}
        pad = str(s.get("padding") or "").split()
        pad_y = px(pad[0], 0) if pad else 0
        border = str(s.get("border") or "")
        border_bottom = str(s.get("border_bottom") or "")
        border_on = border.split(" ")[0] not in ("", "0px") or border_bottom.split(" ")[0] not in ("", "0px")
        width = s.get("width") or 0
        return {
            "background": to_hex(s.get("background", "")),
            "background_image": bg_img[:300],
            "gradient": grad if grad.get("enabled") else None,
            "columns": cols,
            "align": s.get("align") or "",
            "padding_y": round(pad_y) if pad_y else None,
            "min_height": round(px(s.get("min_height", ""), 0)) or None,
            "cards": int(s.get("cards") or 0),
            "rows": int(s.get("rows") or 0),
            "images": int(s.get("images") or 0),
            "gap": round(px(s.get("gap", ""), 0)) or None,
            "border": border_on,
            "radius": s.get("radius") or "",
            "full_bleed": bool(width and fetched.screenshot_px and width >= (fetched.screenshot_px[0] or 1440) * 0.9),
            "layout": "grid" if cols >= 2 else "stack",
            "justify": s.get("justify") or "",
            "align_items": s.get("align_items") or "",
            "font": readable_family(s.get("font", "")),
            "size": s.get("size") or "",
            "weight": s.get("weight") or "",
            "height": s.get("height") or 0,
        }

    section_design: dict[str, dict[str, Any]] = {}
    for s in detected:
        design = _design_for_section(s)
        if s["type"] in section_design:
            # keep the richer/dominant variant for repeated sections
            prev = section_design[s["type"]]
            if (s.get("height") or 0) > (prev.get("height") or 0):
                section_design[s["type"]] = design
        else:
            section_design[s["type"]] = design
    if hero and hero["type"] in section_design:
        # hero measurements override the generic first-section values
        section_design[hero["type"]].update({
            "align": hero.get("align") or section_design[hero["type"]].get("align") or "",
            "columns": max(hero_columns, section_design[hero["type"]].get("columns") or 0),
        })

    hero_left = int(hero_image.get("left") or 0)
    hero_media_side = "right"
    if hero_image and hero_image.get("top", 0) < 1100 and hero_left and fetched.screenshot_px:
        hero_media_side = "right" if hero_left > (fetched.screenshot_px[0] or 1440) * 0.42 else "left"
    if band_enabled:
        hero_composition = "band"
    elif hero_columns >= 2 and (hero or {}).get("height", 0) > 280:
        hero_composition = "split"
    elif align == "center":
        hero_composition = "centered"
    elif char_class == "mono":
        hero_composition = "terminal"
    elif nav_style == "side":
        hero_composition = "sidebar"
    elif (round(heading_size) or 0) >= 104 and (hero or {}).get("height", 0) >= 320:
        hero_composition = "poster"
    elif char_class == "serif":
        hero_composition = "editorial"
    elif grid_evidence:
        hero_composition = "editorial"
    else:
        hero_composition = "centered"

    hero_design = {
        "composition": hero_composition,
        "align": align,
        "columns": hero_columns,
        "min_height": round(px((hero or {}).get("min_height", ""), 0)) or None,
        "height": (hero or {}).get("height") or 0,
        "background": to_hex((hero or {}).get("background", "")),
        "background_image": str((hero or {}).get("background_image") or "")[:300],
        "media_side": hero_media_side if hero_image else "none",
        "media_treatment": "full-bleed" if (hero_image.get("width") or 0) >= 1000 else "inline" if hero_image else "none",
        "has_media": bool(hero_image),
        "has_gradient": bool(gradient.get("enabled")),
        "header_band": band if band_enabled else "",
        "uppercase": transform == "uppercase",
        "kicker": (hero or {}).get("align") == "center" or bool(nav_links),
        "heading_size": round(heading_size) or None,
    }
    tokens = {
        "colors": {
            "bg": bg,
            "ink": ink,
            "accent": accent,
            "surface": surface,
            "muted": mix(ink, bg, 0.55),
            "gradient": gradient,
            "mode": "dark" if luminance(bg) < 0.4 else "light",
        },
        "typography": {
            "heading_family": heading_font or "",
            "body_family": body_font or heading_font or "",
            "character": char_class,
            "heading_size": round(heading_size) or None,
            "h2_size": round(h2_size) or None,
            "body_size": round(body_size, 1) if body_size else None,
            "scale": round(heading_size / body_size, 2) if heading_size and body_size else None,
            "weight": str(weight or "") or None,
            "h2_weight": str(h2_style.get("weight") or "") or None,
            "line_height": line or styles.get("bodyLine") or None,
            "body_line_height": styles.get("bodyLine") or None,
            "tracking": spacing,
            "h2_tracking": h2_style.get("spacing") or None,
            "uppercase": transform == "uppercase",
            "h2_uppercase": (h2_style.get("transform") or "").lower() == "uppercase",
        },
        "shape": {
            "radius_px": round(radius_px),
            "radius": radius,
            "shadow": shadows_measured,
            "border": section_borders > 0 or bool(str(card0.get("border", "")).split(" ")[0] not in ("", "0px")),
        },
        "layout": {
            "container": container,
            "columns": max(page_columns, 1),
            "hero": system,
            "hero_media": "right" if split else ("image" if hero_image else "none"),
            "hero_detail": hero_design,
            "section_design": section_design,
            "section_pattern": "grid" if grid_evidence else "stack",
            "timeline": timeline,
            "header_band": band if band_enabled else "",
        },
        "spacing": {
            "density": density,
            "section_padding": section_pad or None,
            "gap": gap or None,
        },
        "nav": {
            "style": nav_style,
            "sticky": nav_position in ("fixed", "sticky"),
            "uppercase": nav_case == "uppercase",
            "tracking": nav_spacing if nav_spacing not in ("normal", "") else None,
            "items": len(nav_links),
            "background": to_hex(nav_info.get("background", "")),
            "border": str(nav_info.get("border", "")).split(" ")[0] not in ("", "0px"),
            "height": round(nav_info.get("height") or 0) or None,
            "width": round(nav_width) if nav_width and nav_width < 1400 else None,
            "radius": nav_info.get("radius") or None,
            "max_width": nav_info.get("max_width") if nav_info.get("max_width") not in ("none", "") else None,
            "padding": nav_info.get("padding") or None,
            "floating": bool(nav_info.get("radius") and px(nav_info.get("radius", ""), 0) >= 20 and nav_width < 1250),
            "font_size": nav_link.get("size") or None,
            "weight": nav_link.get("weight") or None,
        },
        "components": {
            "button_radius": round(px(button0.get("radius", ""), radius_px)),
            "button_radius_style": radius,
            "button_fill": to_hex(button0.get("background", "")) or accent,
            "button_color": to_hex(button0.get("color", "")) or "",
            "button_border": str(button0.get("border", "")).split(" ")[0] not in ("", "0px"),
            "button_padding": button0.get("padding") or "",
            "card_radius": card0.get("radius") or radius,
            "card_radius_px": round(px(card0.get("radius", ""), card_radius)) if card0.get("radius") else round(card_radius),
            "card_background": to_hex(card0.get("background", "")) or "",
            "card_shadow": bool(card0.get("shadow")) and "none" not in str(card0.get("shadow")),
            "card_border": str(card0.get("border", "")).split(" ")[0] not in ("", "0px"),
            "card_padding": card0.get("padding") or "",
            "project_cards": bool(project_section and project_cards >= 2),
            "timeline": timeline,
            "badges": bool(re.search(r"badge|chip|tag|pill", fetched.html[:400000], re.I)),
            "profile_image": bool(re.search(r"<img[^>]+(avatar|profile|portrait|headshot)", fetched.html[:400000], re.I)),
            "social_links": bool(re.search(r"github|linkedin|dribbble|behance|twitter|instagram", fetched.html[:600000], re.I)),
        },
        "motion": {"enabled": bool(motion), "kind": motion_kind},
        "media": {
            "images": len(soup.find_all("img")),
            "hero_image": bool(hero_image),
            "image_heavy": len(soup.find_all("img")) >= 6,
            "treatment": "full-bleed" if (hero_image.get("width") or 0) >= 1000 else "inline" if hero_image else "none",
        },
    }

    # ---- evidence-based confidence (no arbitrary scores) ----
    signals = [
        ("rendered_dom", fetched.method == "browser", 0.22),
        ("sections_detected", len(detected) >= 2, 0.16),
        ("navigation_detected", bool(nav_links), 0.10),
        ("font_measured", bool(heading_font), 0.10),
        ("palette_sampled", len(color_counts) >= 3, 0.10),
        ("layout_measured", max(page_columns, 0) >= 1, 0.08),
        ("spacing_measured", bool(section_pad or gap), 0.06),
        ("mobile_measured", bool(mobile), 0.08),
        ("screenshot_captured", bool(fetched.preview), 0.05),
        ("gradient_detected", gradient["enabled"], 0.03),
        ("motion_detected", bool(motion), 0.02),
    ]
    total_weight = sum(w for _, _, w in signals)
    measured_weight = sum(w for _, ok, w in signals if ok)
    score = measured_weight / total_weight if total_weight else 0
    confidence = round(min(0.97, 0.3 + 0.67 * score), 2)
    fidelity = {
        "method": fetched.method,
        "score": round(score, 3),
        "signals": {name: ok for name, ok, _ in signals},
        "missing": [name for name, ok, _ in signals if not ok],
        "notes": [
            "Browser-rendered DOM and computed styles were measured." if fetched.method == "browser" else "Static HTML/CSS only — layout, motion and responsive behaviour are inferred.",
            "Mobile layout was measured at 390px." if mobile else "Mobile layout was not measured; responsive behaviour is inferred from CSS.",
        ],
    }

    return {
        "version": 1,
        "source_url": fetched.final_url,
        "title": title[:120],
        "method": fetched.method,
        "confidence": confidence,
        "warnings": warnings,
        "sections": [
            {
                "type": s["type"],
                "label": s.get("heading") or s["type"].title(),
                "order": i,
                "heading": s.get("heading", ""),
                "height": s.get("height", 0),
                "images": s.get("images", 0),
                "cards": s.get("cards", 0),
                "rows": s.get("rows", 0),
                "columns": s.get("columns", 0),
                "background": section_design.get(s["type"], {}).get("background", ""),
                "design": section_design.get(s["type"], {}),
            }
            for i, s in enumerate(detected)
        ],
        "section_order": order,
        "navigation": {"style": nav_style, "items": [l.get("text") for l in nav_links if l.get("text")][:10], "count": len(nav_links), "sticky": nav_position in ("fixed", "sticky")},
        "layout": {
            "system": system,
            "columns": max(page_columns, 1),
            "container": container,
            "alignment": align,
            "hero_media": "right" if split else "none",
            "asymmetric": bool(page_columns >= 3),
            "split_screen": split,
        },
        "typography": {
            "heading_family": heading_font or "system sans",
            "body_family": body_font or heading_font or "system sans",
            "character": char_class,
            "heading_size": round(heading_size) or None,
            "weight": weight or None,
            "line_height": line or None,
            "letter_spacing": spacing or "normal",
            "uppercase": transform == "uppercase",
        },
        "colors": {
            "background": bg,
            "ink": ink,
            "accent": accent,
            "surface": surface,
            "dark": luminance(bg) < 0.4,
            "gradient": gradient["enabled"],
        },
        "components": {
            "buttons": {"count": len(buttons), "radius": radius, "filled": True},
            "cards": {"count": project_cards, "radius": "soft" if card_radius >= 6 else "sharp", "shadow": has_shadow, "border": True},
            "timeline": timeline,
            "project_cards": bool(project_section and project_cards >= 2),
            "badges": bool(re.search(r"badge|chip|tag|pill", fetched.html[:400000], re.I)),
            "profile_image": bool(re.search(r"<img[^>]+(avatar|profile|portrait|headshot)", fetched.html[:400000], re.I)),
            "social_links": bool(re.search(r"github|linkedin|dribbble|behance|twitter|instagram", fetched.html[:600000], re.I)),
        },
        "spacing": {"density": density, "section_padding": section_pad or None, "gap": gap or None},
        "responsive": responsive,
        "tokens": tokens,
        "fidelity": fidelity,
        "analysis": {
            "engine": fetched.method,
            "measured": fetched.method == "browser",
            "degraded": fetched.method != "browser",
            "label": "Browser-measured" if fetched.method == "browser" else "Degraded static analysis",
        },
        "image_placement": "hero-right" if split else "inline",
        "preview": fetched.preview,
        "measured": {
            "sections_found": len(detected),
            "nav_links": len(nav_links),
            "headings": len(soup.find_all(["h1", "h2", "h3"])),
            "images": len(soup.find_all("img")),
            "screenshot": fetched.screenshot_px,
        },
    }


def recipe_from_blueprint(bp: dict[str, Any]) -> dict[str, Any]:
    """Map the blueprint to the template renderer's recipe vocabulary."""
    layout = bp["layout"]
    typo = bp["typography"]
    nav = bp["navigation"]
    comps = bp["components"]
    colors = bp["colors"]
    sections = bp.get("section_order") or []

    if bp.get("tokens", {}).get("layout", {}).get("header_band"):
        hero = "band"
    elif colors.get("gradient") and layout["system"] != "split-hero" and typo["character"] != "mono":
        hero = "gradient"
    elif layout["system"] == "centred":
        hero = "centered"
    elif layout["system"] == "split-hero":
        hero = "split"
    elif typo["character"] == "mono":
        hero = "terminal"
    elif typo["character"] == "serif":
        hero = "editorial"
    elif (typo.get("heading_size") or 0) >= 64:
        hero = "poster"
    elif layout["system"] == "sidebar":
        hero = "split"
    else:
        hero = "editorial"

    nav_style = nav["style"]
    if nav_style == "none":
        nav_style = "none"
    elif nav["count"] >= 8 and nav["style"] == "top":
        nav_style = "top"

    project_style = "grid" if (comps["cards"]["count"] >= 2 or layout["columns"] >= 2) else "list"
    skill_style = "bars" if "skill" in sections and layout["system"] == "split-hero" else "chips"
    heading = "caps" if typo.get("uppercase") else "plain"

    font = "sans"
    fam = f"{typo.get('heading_family', '')} {typo.get('character', '')}".lower()
    if "mono" in fam:
        font = "mono"
    elif "serif" in fam and "sans" not in fam:
        font = "fraunces" if typo["character"] == "display" else "serif"
    elif typo["character"] == "display":
        font = "display"
    elif typo["character"] == "serif":
        font = "serif"
    elif "grotesk" in fam or "space" in fam:
        font = "grotesk"
    else:
        font = "manrope"

    palette = {
        "id": "reference",
        "name": bp.get("title") or "Reference palette",
        "mode": "dark" if colors["dark"] else "light",
        "bg": colors["background"],
        "ink": colors["ink"],
        "accent": colors["accent"],
        "strong": colors["surface"],
        "tags": ["Reference"],
    }
    return {
        "id": "reference",
        "name": "Reference design",
        "kicker": "Portfolio",
        "blurb": "An original layout generated from the reference site's structure.",
        "description": "Layout, section order, typography and colours were measured from the reference page and rebuilt as an original Portfolify design. No copy, images or branding are reused.",
        "categories": ["Professional Portfolio"],
        "styles": ["Dark" if colors["dark"] else "Light", "Minimal"],
        "hero": hero,
        "nav": nav_style,
        "projectStyle": project_style,
        "skillStyle": skill_style,
        "heading": heading,
        "density": bp["spacing"]["density"],
        "sections": [s for s in sections if s in DEFAULT_ORDER] or DEFAULT_ORDER,
        "palette": palette,
        "font": font,
        "fontFamily": typo.get("heading_family") or "",
        "bodyFamily": typo.get("body_family") or "",
        "radius": comps["cards"]["radius"],
        "tokens": bp.get("tokens") or {},
        "fidelity": bp.get("fidelity") or {},
        "popularity": 0,
        "added": "2026-11-29",
        "featured": False,
    }


def analyze(url: str, *, allow_browser: bool = True) -> dict[str, Any]:
    """Analyse a public URL and return {blueprint, recipe, warnings, method}."""
    raw = url.strip()
    if "://" in raw:
        scheme = urlparse(raw).scheme.lower()
        if scheme not in ("http", "https"):
            raise ReferenceError("Only http:// and https:// URLs can be analysed.")
    elif raw.lower().startswith(("file:", "ftp:", "data:", "javascript:", "about:")):
        raise ReferenceError("Only http:// and https:// URLs can be analysed.")
    else:
        raw = "https://" + raw
    assert_public_url(raw)

    fetched: FetchResult | None = None
    browser_error = ""
    if allow_browser and not ensure_browser(install=False):
        allow_browser = False
        browser_error = "The browser renderer could not start on this server."
    if allow_browser:
        try:
            fetched = fetch_rendered(raw)
        except ImportError:
            browser_error = "The browser renderer is not installed on this server."
        except ReferenceError:
            raise
        except Exception as exc:  # timeout, blocked, crashed
            browser_error = f"Browser rendering failed ({str(exc)[:120]})."
    if fetched is None:
        fetched = fetch_static(raw)
        fetched.css = fetch_css(fetched.html, fetched.final_url)
        fetched.warnings.append(browser_error or "Rendered browser analysis is disabled — using static HTML analysis.")

    bp = blueprint_from(fetched)
    recipe = recipe_from_blueprint(bp)
    if not bp["sections"]:
        # alternative extraction already attempted inside blueprint_from
        bp["warnings"].append("Analysis is incomplete: the page structure could not be read reliably.")
    return {"blueprint": bp, "recipe": recipe, "method": fetched.method, "warnings": bp["warnings"]}
