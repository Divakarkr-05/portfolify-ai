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
from pathlib import Path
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
GOTO_TIMEOUT_MS = 20_000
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
    screenshot_jpeg: bytes = b""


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
  const alphaOf = (value) => {
    const m = String(value || "").match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+))?\s*\)/i);
    if (!m) return /^#[0-9a-f]{3,8}$/i.test(String(value || "").trim()) ? 1 : 0;
    return m[1] === undefined ? 1 : parseFloat(m[1]);
  };
  const clean = (v, n) => String(v || "").slice(0, n || 1200);
  const pathOf = (el) => {
    if (!el || !el.tagName) return "";
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    return (el.tagName.toLowerCase() + id + cls).slice(0, 120);
  };
  const styleOf = (el, pseudo) => {
    try { return pseudo ? getComputedStyle(el, pseudo) : getComputedStyle(el); } catch (e) { return null; }
  };
  const describe = (el, pseudo) => {
    if (!el || !el.tagName) return null;
    const cs = styleOf(el, pseudo || null);
    if (!cs) return null;
    if (pseudo && (cs.content === "none" || cs.content === "normal" || cs.display === "none")) return null;
    const r = el.getBoundingClientRect();
    const image = cs.backgroundImage && cs.backgroundImage !== "none" ? clean(cs.backgroundImage, 1400) : "";
    const color = clean(cs.backgroundColor, 80);
    const painted = alphaOf(color) > 0.005 || !!image;
    if (pseudo && !painted) return null;
    return {
      source: pathOf(el) + (pseudo || ""),
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      cls: (typeof el.className === "string" ? el.className : "").slice(0, 140),
      pseudo: pseudo || "",
      color,
      image,
      painted,
      blend: clean(cs.backgroundBlendMode, 80),
      size: clean(cs.backgroundSize, 120),
      position_css: clean(cs.backgroundPosition, 120),
      attachment: clean(cs.backgroundAttachment, 40),
      clip: clean(cs.backgroundClip, 80),
      origin: clean(cs.backgroundOrigin, 80),
      repeat: clean(cs.backgroundRepeat, 80),
      opacity: clean(cs.opacity, 20),
      filter: clean(cs.filter, 160),
      backdrop: clean(cs.backdropFilter || cs.webkitBackdropFilter || "none", 160),
      mix_blend: clean(cs.mixBlendMode, 40),
      z_index: clean(cs.zIndex, 20),
      position: clean(cs.position, 30),
      display: clean(cs.display, 30),
      visibility: clean(cs.visibility, 20),
      pointer_events: clean(cs.pointerEvents, 30),
      box_shadow: clean(cs.boxShadow, 220),
      border: clean(`${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, 120),
      radius: clean(cs.borderRadius, 80),
      animation: clean(`${cs.animationName} ${cs.animationDuration}`, 120),
      transition: clean(`${cs.transitionProperty} ${cs.transitionDuration}`, 120),
      transform: clean(cs.transform, 120),
      top: Math.round(r.top + window.scrollY),
      left: Math.round(r.left),
      width: Math.round(r.width),
      height: Math.round(r.height),
      viewport_fixed: cs.position === "fixed",
      full_bleed: r.width >= window.innerWidth * 0.85,
      full_screen: r.width >= window.innerWidth * 0.75 && r.height >= window.innerHeight * 0.75,
    };
  };
  const layersOf = (el) => [describe(el, ""), describe(el, "::before"), describe(el, "::after")].filter(Boolean);
  const signature = (layer) => `${layer.color}|${layer.image}`;
  const uniqueLayers = (layers) => {
    const seen = new Set(), out = [];
    for (const layer of layers) {
      const key = signature(layer);
      if (seen.has(key)) continue;
      seen.add(key); out.push(layer);
    }
    return out.slice(0, 14);
  };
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
      background_layers: layersOf(el),
      backdrop: clean(cs.backdropFilter || "none", 160),
      filter: clean(cs.filter, 160),
      mix_blend: clean(cs.mixBlendMode, 40),
      opacity: clean(cs.opacity, 20),
      blend: clean(cs.backgroundBlendMode, 80),
      background_size: clean(cs.backgroundSize, 120),
      background_attachment: clean(cs.backgroundAttachment, 40),
      radius: cs.borderRadius,
      shadow: cs.boxShadow, border: cs.borderTopWidth + " " + cs.borderTopColor,
      borderBottom: cs.borderBottomWidth + " " + cs.borderBottomStyle + " " + cs.borderBottomColor,
      display: cs.display, align: cs.textAlign, columns: cs.gridTemplateColumns,
      gap: cs.gap, padding: cs.padding, margin: cs.margin,
      justify: cs.justifyContent, align_items: cs.alignItems, flex_direction: cs.flexDirection,
      max_width: cs.maxWidth, min_height: cs.minHeight,
      position: cs.position, z_index: cs.zIndex,
      rows: el.querySelectorAll("li, article, tr").length,
      cards: el.querySelectorAll("article, [class*=card], [class*=project], [class*=work-item]").length,
      images: el.querySelectorAll("img, picture, video").length,
      videos: [...el.querySelectorAll("video")].slice(0, 3).map(v => ({src: clean(v.currentSrc || v.src, 500), poster: clean(v.poster, 500), loop: !!v.loop, muted: !!v.muted})),
      canvases: el.querySelectorAll("canvas").length,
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
  // The display heading: the first h1 unless a larger above-the-fold h1/h2
  // carries the hero (sites often use h1 for a small logo/name in the nav).
  const displayHeading = (() => {
    const first = document.querySelector("h1");
    const size = (el) => parseFloat(getComputedStyle(el).fontSize) || 0;
    const fold = Math.max(window.innerHeight || 0, 700);
    const visible = [...document.querySelectorAll("h1,h2")].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top + window.scrollY < fold && (el.innerText || "").trim().length > 1;
    });
    if (!visible.length) return first;
    const best = visible.reduce((a, b) => size(b) > size(a) ? b : a);
    if (first && visible.includes(first) && size(first) >= size(best) * 0.8) return first;
    return best;
  })();
  const h1 = pick(displayHeading);
  const h2 = pick(document.querySelector("h2"));
  const p = pick(document.querySelector("p"));
  const link = pick(document.querySelector("a"));
  const container = pick(document.querySelector("main, [class*=container], [class*=wrapper]"));
  const headings = [...document.querySelectorAll("h1,h2,h3")].slice(0, 30).map(h => ({tag: h.tagName.toLowerCase(), text: (h.innerText || "").trim().slice(0, 80), size: getComputedStyle(h).fontSize, weight: getComputedStyle(h).fontWeight, spacing: getComputedStyle(h).letterSpacing, transform: getComputedStyle(h).textTransform}));
  const bgCandidates = [document.documentElement, document.body, ...document.querySelectorAll("main, section, main > div, #root > div, #__next > div, [class*=wrapper], [class*=background], [class*=page], [class*=hero], [class*=overlay], [class*=glow], [class*=noise], [class*=grain]")].slice(0, 100);
  const backgrounds = [];
  const globalCandidates = [];
  for (const el of bgCandidates) {
    const layers = layersOf(el);
    if (layers.length) backgrounds.push(...layers);
    if (el === document.documentElement || el === document.body || el.id === "root" || el.id === "__next" || el.tagName.toLowerCase() === "main" || el.parentElement === document.body) {
      globalCandidates.push({source: pathOf(el), layers});
    }
  }
  const colorSamples = [...document.querySelectorAll("a, button, [class*=accent], [class*=highlight], [class*=tag], [class*=badge], h1 span, h2 span, svg, [class*=link]")].slice(0, 160).map(el => {
    const cs = getComputedStyle(el);
    return {color: cs.color, background: cs.backgroundColor, border: cs.borderTopColor};
  });
  const samplePoint = (x, y) => {
    let el = document.elementFromPoint(x, y);
    const chain = [];
    let node = el;
    while (node && node !== document.documentElement && chain.length < 5) {
      const cs = getComputedStyle(node);
      const color = cs.backgroundColor;
      const image = cs.backgroundImage && cs.backgroundImage !== "none" ? clean(cs.backgroundImage, 1000) : "";
      if (alphaOf(color) > 0.01 || image) {
        chain.push({source: pathOf(node), color, image, opacity: cs.opacity, filter: cs.filter, backdrop: cs.backdropFilter || "none", position: cs.position, z_index: cs.zIndex});
      }
      node = node.parentElement;
    }
    return {x, y, chain};
  };
  const pageSamples = [
    [10, 10], [window.innerWidth - 10, 10],
    [10, window.innerHeight / 2], [window.innerWidth - 10, window.innerHeight / 2],
    [window.innerWidth / 2, 80], [window.innerWidth / 2, window.innerHeight - 20]
  ].map(([x, y]) => samplePoint(x, y));
  const decorative = [];
  const animated = [];
  const all = [...document.querySelectorAll("body *")].slice(0, 1400);
  for (const el of all) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const large = r.width >= window.innerWidth * 0.55 && r.height >= window.innerHeight * 0.45;
    const fixed = cs.position === "fixed";
    const effects = (cs.filter && cs.filter !== "none") || (cs.backdropFilter && cs.backdropFilter !== "none") || (cs.mixBlendMode && cs.mixBlendMode !== "normal") || (cs.boxShadow && cs.boxShadow !== "none");
    const painted = (cs.backgroundColor && alphaOf(cs.backgroundColor) > 0.01) || (cs.backgroundImage && cs.backgroundImage !== "none");
    if ((fixed || large) && (painted || effects)) {
      const d = describe(el, "");
      if (d) decorative.push({...d, role: fixed ? "fixed-layer" : "large-layer"});
    }
    if (painted && cs.animationName && cs.animationName !== "none" && cs.animationDuration && cs.animationDuration !== "0s") {
      animated.push({source: pathOf(el), animation: clean(cs.animationName, 80), duration: clean(cs.animationDuration, 40), image: clean(cs.backgroundImage, 800), color: clean(cs.backgroundColor, 80)});
    }
    if (decorative.length >= 16 && animated.length >= 8) break;
  }
  const canvases = [...document.querySelectorAll("canvas")].slice(0, 8).map(c => {
    const r = c.getBoundingClientRect();
    return {source: pathOf(c), width: Math.round(r.width), height: Math.round(r.height), fixed: getComputedStyle(c).position === "fixed", cls: clean(c.className, 140)};
  });
  const videos = [...document.querySelectorAll("video")].slice(0, 6).map(v => {
    const r = v.getBoundingClientRect();
    return {source: pathOf(v), src: clean(v.currentSrc || v.src, 500), poster: clean(v.poster, 500), autoplay: !!v.autoplay, loop: !!v.loop, muted: !!v.muted, width: Math.round(r.width), height: Math.round(r.height)};
  });
  // Whole class tokens only ("items-start"/"col-start" are not stars) and only
  // decorative, text-free elements (a "hero-bubble" with copy is a speech bubble).
  const particleToken = /(^|[\s_-])(particles?|stars?|starfield|confetti|snow(flakes?)?|bubbles?|noise|grain|blobs?|orbs?|aurora)($|[\s_-])/i;
  const particles = [...document.querySelectorAll("[class*=particle], [class*=star], [class*=confetti], [class*=snow], [class*=bubble], [class*=noise], [class*=grain], [class*=blob], [class*=orb], [class*=aurora]")].filter(el => {
    const cls = typeof el.className === "string" ? el.className : (el.getAttribute("class") || "");
    if (!particleToken.test(cls)) return false;
    if ((el.innerText || "").trim().length > 2) return false;
    return !el.querySelector("p,h1,h2,h3,a,button,img");
  }).slice(0, 20).map(el => {
    const cs = getComputedStyle(el);
    return {source: pathOf(el), cls: clean(el.className, 140), background: clean(cs.backgroundColor, 80), image: clean(cs.backgroundImage, 800), filter: clean(cs.filter, 120), animation: clean(cs.animationName, 80), width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height)};
  });
  const fontSet = [...new Set([...document.querySelectorAll("body,h1,h2,h3,p,a,button")].slice(0, 120).map(el => getComputedStyle(el).fontFamily))].slice(0, 12);
  const loadedFonts = [...document.fonts].map(f => f.family).slice(0, 20);
  const radii = [...document.querySelectorAll("a,button,[class*=card]")].slice(0, 40).map(el => getComputedStyle(el).borderRadius).filter(Boolean);
  const gradients = [];
  for (const el of bgCandidates) {
    const bi = getComputedStyle(el).backgroundImage;
    if (bi && bi.includes("gradient") && !gradients.includes(bi)) gradients.push(bi.slice(0, 1200));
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
  // A representative menu link: the modal font size among text links in the
  // detected nav, ignoring the brand/logo link (h1/heading or image inside).
  const navLink = pick((() => {
    const pool = [...(navEl || document).querySelectorAll(navEl ? "a" : "nav a")].filter(a => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && (a.innerText || "").trim().length > 1 && !a.closest("h1,h2") && !a.querySelector("h1,h2,img");
    });
    if (!pool.length) return document.querySelector("nav a");
    const counts = {};
    for (const a of pool) { const k = getComputedStyle(a).fontSize; counts[k] = (counts[k] || 0) + 1; }
    const modal = Object.entries(counts).sort((x, y) => y[1] - x[1])[0][0];
    return pool.find(a => getComputedStyle(a).fontSize === modal);
  })());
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
  return {sections, nav: {info: navInfo, links: navLinks, tag: navEl ? navEl.tagName.toLowerCase() : ""}, h1Bg, buttons, cards, imgs, styles: {body, h1, h2, p, link, container}, headings, backgrounds, global_candidates: globalCandidates, page_samples: pageSamples, decorative, animated, canvases, videos, particles, radii, colorSamples, fontSet, loadedFonts, gradients, motion, navLink, heroImage, bodySize, bodyLine: getComputedStyle(document.body).lineHeight, page: {width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight}};
}
"""
# Geometry/computed-style structure probe (page shell, sections, repeated items,
# style-based buttons, rendered fonts, decorative layers). Kept in its own file so
# it can be linted and tested; see server/structure_probe.js.
_STRUCTURE_SRC = (Path(__file__).resolve().parent / "structure_probe.js").read_text(encoding="utf-8")
STRUCTURE_SCRIPT = _STRUCTURE_SRC[_STRUCTURE_SRC.index("() =>"):]
# Where the analysis browser parks the pointer before measuring. Pointer-driven
# backgrounds (spotlights, cursor glows) are only painted after a mousemove.
POINTER_PROBE = (864, 360)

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
            _wait_for_fonts(page)
            # Fresh browser profiles commonly open theme-toggle sites in their
            # light default. If the page explicitly exposes a theme control,
            # capture its dark visual variant instead of silently importing a
            # different background from the one the user is viewing. Do not
            # click arbitrary buttons or assume dark mode on pages without a
            # declared theme control.
            try:
                theme_toggle = page.locator(
                    "[aria-label*='theme' i], [title*='theme' i], [data-theme-toggle]"
                ).first
                is_light = page.evaluate(
                    "() => document.documentElement.classList.contains('light')"
                )
                if theme_toggle.count() and is_light:
                    theme_toggle.click(timeout=1200)
                    page.wait_for_timeout(300)
                    _wait_for_fonts(page)
            except Exception:
                pass
            _scroll_page(page)
            try:
                page.mouse.move(POINTER_PROBE[0] - 200, POINTER_PROBE[1] - 120)
                page.mouse.move(*POINTER_PROBE, steps=4)
                page.wait_for_timeout(250)
            except Exception:
                pass
            html = page.content()
            data = page.evaluate(DOM_SCRIPT)
            try:
                structure = page.evaluate(STRUCTURE_SCRIPT) or {}
            except Exception:
                structure = {}
            preview = ""
            screenshot = b""
            try:
                screenshot = page.screenshot(full_page=True, type="jpeg", quality=78, timeout=8000)
                preview = _decode_preview(screenshot, 720)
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
                    "global_candidates": data.get("global_candidates") or [],
                    "page_samples": data.get("page_samples") or [],
                    "decorative": data.get("decorative") or [],
                    "animated": data.get("animated") or [],
                    "canvases": data.get("canvases") or [],
                    "videos": data.get("videos") or [],
                    "particles": data.get("particles") or [],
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
                    "structure": structure,
                    "pointer_probe": list(POINTER_PROBE),
                },
                dom_sections=data.get("sections") or [],
                nav={"info": data.get("nav", {}).get("info"), "links": data.get("nav", {}).get("links", []), "tag": data.get("nav", {}).get("tag", "")},
                mobile=mobile,
                preview=preview,
                screenshot_px=(1440, int((data.get("page") or {}).get("height") or 0)),
                screenshot_jpeg=screenshot,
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
            # Video/audio streams are large and not needed to measure layout.
            # Fonts ARE needed: without them the analysis browser renders the
            # fallback face and every typography/metric measurement is wrong.
            # Font URLs still go through the same public-URL validation below.
            if rtype == "media":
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


def _wait_for_fonts(page) -> None:  # pragma: no cover - browser side effect
    try:
        page.evaluate("Promise.race([document.fonts.ready.then(() => document.fonts.status), new Promise(r => setTimeout(() => r('timeout'), 2500))])")
    except Exception:
        pass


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
    bg_image = first("background-image")
    if not bg_image:
        bg_decl = first("background")
        if "gradient(" in bg_decl or "url(" in bg_decl:
            bg_image = bg_decl
    return {
        "body": {"font": font_names[0] if font_names else "", "background": bg, "background_image": bg_image, "color": ink},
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



GRADIENT_ANY_RE = re.compile(r"(repeating-)?(linear|radial|conic)-gradient\(((?:[^()]|\([^()]*\))*)\)", re.I)
CSS_URL_RE = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)", re.I)


def safe_css_url(value: str, base_url: str = "") -> str:
    """Only keep inert image URLs in generated inline styles."""
    value = str(value or "").strip()
    if not value:
        return ""
    if value.startswith(("http://", "https://", "data:image/")):
        return value[:1200]
    if base_url and not value.startswith(("javascript:", "data:")):
        resolved = urljoin(base_url, value)
        if resolved.startswith(("http://", "https://")):
            return resolved[:1200]
    return ""


def parse_gradients(image: str) -> list[dict[str, Any]]:
    """Parse every linear/radial/conic gradient in a computed background-image."""
    out: list[dict[str, Any]] = []
    for match in GRADIENT_ANY_RE.finditer(str(image or "")):
        prefix = (match.group(1) or "") + match.group(2)
        kind = match.group(2).lower()
        inner = match.group(3)
        colour_re = re.compile(r"rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b|\btransparent\b", re.I)
        ordered = sorted((m.start(), m.group(0).lower()) for m in colour_re.finditer(inner))
        stops = [colour for _, colour in ordered]
        if len(stops) < 2:
            continue
        before = inner[: max(0, inner.find(stops[0].lstrip("#")))] if stops else ""
        angle_match = re.search(r"(-?[\d.]+)deg", inner[:120])
        token: dict[str, Any] = {
            "type": kind,
            "css": match.group(0)[:1200],
            "from": stops[0],
            "to": stops[-1],
            "stops": stops[:8],
        }
        if kind == "linear":
            token["angle"] = int(float(angle_match.group(1))) if angle_match else 180
        else:
            shape = re.search(r"\b(circle|ellipse)\b", inner[:160], re.I)
            at = re.search(r"\bat\s+([^,]+)", inner[:200], re.I)
            token["shape"] = (shape.group(1).lower() if shape else "ellipse")
            token["position"] = (at.group(1).strip() if at else "center")
        if "repeating-" in prefix.lower():
            token["repeating"] = True
        out.append(token)
    return out


def background_layer_tokens(layer: dict[str, Any]) -> dict[str, Any]:
    """Normalise one computed background layer (element or pseudo-element)."""
    colour_raw = str(layer.get("color") or "")
    colour = to_hex(colour_raw)
    image = str(layer.get("image") or "")
    gradients = parse_gradients(image)
    urls = [safe_css_url(m.group(2)) for m in CSS_URL_RE.finditer(image)]
    urls = [u for u in urls if u]
    image_type = "image" if urls else "gradient" if gradients else "solid" if colour else "transparent"
    effects: list[str] = []
    for key, label in (("filter", "filter"), ("backdrop", "backdrop-filter"), ("mix_blend", "blend-mode")):
        value = str(layer.get(key) or "")
        if value and value not in ("none", "normal", "initial"):
            effects.append(label)
    shadow = str(layer.get("box_shadow") or "")
    if shadow and shadow != "none":
        effects.append("shadow")
    if float(layer.get("opacity") or 1) < 0.99:
        effects.append("transparency")
    return {
        "source": layer.get("source") or "",
        "tag": layer.get("tag") or "",
        "pseudo": layer.get("pseudo") or "",
        "kind": image_type,
        "color": colour,
        "color_css": colour_raw if colour_raw.startswith(("rgb", "#")) else "",
        "image": image[:1400],
        "gradients": gradients,
        "image_url": urls[0] if urls else "",
        "image_urls": urls[:4],
        "blend": layer.get("blend") or "",
        "size": layer.get("size") or "",
        "position": layer.get("position_css") or "",
        "attachment": layer.get("attachment") or "",
        "clip": layer.get("clip") or "",
        "opacity": layer.get("opacity") or "1",
        "filter": layer.get("filter") or "",
        "backdrop": layer.get("backdrop") or "",
        "mix_blend": layer.get("mix_blend") or "",
        "z_index": layer.get("z_index") or "",
        "position_css": layer.get("position") or "",
        "fixed": bool(layer.get("viewport_fixed") or "fixed" in (layer.get("attachment") or "").lower()),
        "full_screen": bool(layer.get("full_screen")),
        "box_shadow": shadow[:220] if shadow != "none" else "",
        "radius": layer.get("radius") or "",
        "animation": layer.get("animation") or "",
        "transition": layer.get("transition") or "",
        "effects": effects,
    }


def background_css(layers: list[dict[str, Any]], base_url: str = "") -> str:
    """Build a safe layered CSS background-image from measured layers."""
    parts = []
    for layer in layers:
        image = str(layer.get("image") or "")
        if image and image != "none":
            # Strip any unsafe url() targets while retaining gradients.
            def repl(match):
                target = safe_css_url(match.group(2), base_url)
                return f"url({match.group(1)}{target}{match.group(1)})" if target else "none"
            image = CSS_URL_RE.sub(repl, image)
            if "none" not in image or "gradient" in image:
                parts.append(image[:1400])
        elif layer.get("kind") == "solid" and layer.get("color"):
            solid = layer.get("color_css") or layer["color"]
            parts.append(f"linear-gradient({solid}, {solid})")
    return ", ".join(parts)[:2600]


def _visual_background_stats(jpeg: bytes, crop: tuple[int, int, int, int] | None = None) -> dict[str, Any]:
    """Sample screenshot borders to classify flat vs gradient/image surfaces."""
    try:
        import io
        from PIL import Image
        img = Image.open(io.BytesIO(jpeg)).convert("RGB")
        if crop:
            left, top, right, bottom = crop
            left = max(0, min(img.width - 1, left)); right = max(left + 1, min(img.width, right))
            top = max(0, min(img.height - 1, top)); bottom = max(top + 1, min(img.height, bottom))
            img = img.crop((left, top, right, bottom))
        w, h = img.size
        if w < 8 or h < 8:
            return {}
        # Border strips avoid headings, body copy and cards.
        xs = [max(0, int(w * 0.02)), max(0, int(w * 0.06)), min(w - 1, int(w * 0.94)), min(w - 1, int(w * 0.98))]
        ys = [max(0, int(h * 0.02)), max(0, int(h * 0.08)), min(h - 1, int(h * 0.92)), min(h - 1, int(h * 0.98))]
        pixels = []
        for x in xs:
            step = max(1, h // 90)
            for y in range(0, h, step):
                pixels.append(img.getpixel((x, y)))
        for y in ys:
            step = max(1, w // 90)
            for x in range(0, w, step):
                pixels.append(img.getpixel((x, y)))
        quant = [(r // 8 * 8, g // 8 * 8, b // 8 * 8) for r, g, b in pixels]
        counts = Counter(quant)
        dominant, dom_count = counts.most_common(1)[0]
        share = dom_count / max(1, len(quant))
        colours = ["#%02x%02x%02x" % c for c, _ in counts.most_common(6)]
        means = [sum(p[i] for p in pixels) / len(pixels) for i in range(3)]
        variance = sum((p[i] - means[i]) ** 2 for p in pixels for i in range(3)) / max(1, len(pixels) * 3)
        if share >= 0.9:
            kind = "flat"
        elif share >= 0.62:
            kind = "subtle-gradient"
        else:
            kind = "gradient-or-image"
        return {
            "type": kind,
            "dominant": "#%02x%02x%02x" % dominant,
            "colors": colours,
            "dominant_share": round(share, 3),
            "variation": round(variance ** 0.5, 1),
            "samples": len(pixels),
        }
    except Exception:
        return {}


def _visual_crop(section: dict[str, Any], screenshot_px: tuple[int, int]) -> tuple[int, int, int, int] | None:
    if not screenshot_px or not screenshot_px[0]:
        return None
    scale = 1.0
    top = int(section.get("top") or 0)
    height = int(section.get("height") or 0)
    if height < 20:
        return None
    return (0, max(0, top - 4), screenshot_px[0], top + height + 4)


_ALPHA_RE = re.compile(r"rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+))?\s*\)", re.I)


def _css_alpha(value: str) -> float:
    m = _ALPHA_RE.search(str(value or ""))
    if not m:
        return 0.0
    return 1.0 if m.group(1) is None else float(m.group(1))


def decorative_overlays(computed: dict[str, Any]) -> list[dict[str, Any]]:
    """Page-level decoration painted by positioned layers rather than by the
    body/root background: fixed or full-page gradient overlays (including
    pointer-following spotlights) and large blurred colour blobs."""
    structure = computed.get("structure") or {}
    probe = computed.get("pointer_probe") or []
    vw = int((structure.get("viewport") or {}).get("width") or 1440)
    page_h = int(structure.get("page_height") or 900) or 900
    out: list[dict[str, Any]] = []
    for d in structure.get("decorative") or []:
        image = str(d.get("image") or "")
        gradient = "gradient(" in image.lower()
        blur = bool(d.get("blur")) and _css_alpha(d.get("color")) > 0.02
        if not (gradient or blur):
            continue
        if not (d.get("full_screen") or d.get("position") == "fixed" or blur):
            continue
        role_effect = "overlay-gradient"
        if blur and not gradient:
            cx = round(((d.get("left") or 0) + (d.get("width") or 0) / 2) / max(1, vw) * 100)
            cy = round(((d.get("top") or 0) + (d.get("height") or 0) / 2) / max(1, page_h) * 100)
            image = f"radial-gradient(circle at {cx}% {cy}%, {d.get('color')}, rgba(0, 0, 0, 0) 55%)"
            role_effect = "blur-glow"
        layer = background_layer_tokens({
            "source": d.get("source"), "tag": d.get("tag"), "color": "", "image": image,
            "opacity": d.get("opacity") or "1", "filter": d.get("filter") or "", "mix_blend": d.get("blend") or "",
            "z_index": d.get("z_index") or "", "position": d.get("position") or "",
            "viewport_fixed": d.get("position") == "fixed", "full_screen": bool(d.get("full_screen")),
        })
        layer["role"] = "overlay"
        layer["role_effect"] = role_effect
        if probe and len(probe) == 2:
            token = f"{int(probe[0])}px {int(probe[1])}px"
            if token in image:
                # The gradient centre equals where the analysis browser parked
                # the pointer: the reference repaints this layer on mousemove.
                layer["pointer"] = True
                layer["role_effect"] = "pointer-spotlight"
                layer["pointer_x"], layer["pointer_y"] = int(probe[0]), int(probe[1])
                layer["pointer_css"] = image.replace(token, f"var(--rp-mx, {int(probe[0])}px) var(--rp-my, {int(probe[1])}px)")[:1400]
        out.append(layer)
        if len(out) >= 4:
            break
    return out


def background_system(
    fetched: FetchResult,
    sections: list[dict[str, Any]],
    cards: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Resolve the page's background hierarchy from computed CSS plus screenshot evidence."""
    computed = fetched.computed or {}
    raw_layers: list[dict[str, Any]] = []
    for candidate in computed.get("global_candidates") or []:
        for layer in candidate.get("layers") or []:
            raw_layers.append(layer)
    if not raw_layers:
        # Degraded pages may not expose wrapper candidates; fall back to large
        # painted layers only, never to every card or section.
        raw_layers = [layer for layer in (computed.get("backgrounds") or []) if layer.get("full_bleed") or layer.get("full_screen")]
    # Prefer gradients/images over flat ancestors; keep pseudo overlays after their base.
    layers = [background_layer_tokens(layer) for layer in raw_layers]
    dedup, seen = [], set()
    for layer in layers:
        key = (layer["kind"], layer["color"], layer["image"])
        if key in seen:
            continue
        seen.add(key)
        dedup.append(layer)
    layers = dedup[:10]
    overlays = decorative_overlays(computed)
    if overlays:
        # Overlays paint above the page surface, so they lead the CSS layer list.
        layers = overlays + [layer for layer in layers if layer.get("kind") != "transparent"]
    gradients = [g for layer in layers for g in layer.get("gradients") or []]
    images = [u for layer in layers for u in layer.get("image_urls") or []]
    colours = [layer["color"] for layer in layers if layer.get("color")]
    screenshot_stats = _visual_background_stats(fetched.screenshot_jpeg) if fetched.screenshot_jpeg else {}
    if gradients and not colours:
        colours = [gradients[0].get("from") or ""]
    if not colours and screenshot_stats.get("dominant"):
        colours = [screenshot_stats["dominant"]]
    base_colour = colours[0] if colours else ""
    css = background_css(layers)
    animated = computed.get("animated") or []
    particles = computed.get("particles") or []
    canvases = computed.get("canvases") or []
    videos = [v for v in computed.get("videos") or [] if v.get("src") or v.get("poster")]
    fixed = any(layer.get("fixed") for layer in layers)
    if videos:
        kind = "video"
    elif canvases or particles:
        kind = "particles"
    elif animated:
        kind = "animated"
    elif gradients and (images or len(gradients) > 1):
        kind = "layered"
    elif gradients:
        kind = "gradient"
    elif images:
        kind = "image"
    elif base_colour:
        kind = "solid"
    else:
        kind = "transparent"
    effects = sorted({effect for layer in layers for effect in layer.get("effects") or []} | {o["role_effect"] for o in overlays if o.get("role_effect")})
    if overlays and kind in ("solid", "transparent", "gradient"):
        kind = "layered" if base_colour or len(layers) > 1 else "gradient"
    css_visual = "flat" if kind == "solid" else "complex" if kind in ("gradient", "layered", "image", "video", "particles", "animated") else "transparent"
    shot_visual = screenshot_stats.get("type") or ""
    consistent = True
    note = ""
    if screenshot_stats:
        if css_visual == "flat" and shot_visual in ("gradient-or-image",):
            consistent = False
            note = "Screenshot shows a non-flat background but computed CSS reported a flat surface."
        elif css_visual == "complex" and shot_visual == "flat":
            consistent = False
            note = "Computed CSS has a complex background but the screenshot border sampled as flat (possible overlay or blocked asset)."
        elif css_visual == "transparent" and shot_visual not in ("", "flat"):
            consistent = False
            note = "Page layers are transparent but the screenshot shows a visible background."
    validation = {
        "method": fetched.method,
        "css_type": css_visual,
        "screenshot_type": shot_visual,
        "screenshot": screenshot_stats,
        "consistent": consistent,
        "note": note,
        "available": bool(screenshot_stats),
    }
    section_backgrounds: dict[str, dict[str, Any]] = {}
    for section in sections:
        raw = section.get("background_layers") or []
        own = [background_layer_tokens(layer) for layer in raw if layer.get("painted")]
        own = [layer for layer in own if layer.get("kind") != "transparent"]
        if own:
            own_kind = "layered" if len(own) > 1 and any(l.get("gradients") for l in own) else own[0]["kind"]
            section_backgrounds[section["type"]] = {
                "type": own_kind,
                "layers": own,
                "css": background_css(own),
                "color": own[0].get("color") or "",
                "inherits_global": False,
                "fixed": any(l.get("fixed") for l in own),
                "effects": sorted({e for l in own for e in l.get("effects") or []}),
                "visual": _visual_background_stats(fetched.screenshot_jpeg, _visual_crop(section, fetched.screenshot_px)) if fetched.screenshot_jpeg else {},
            }
        else:
            section_backgrounds[section["type"]] = {
                "type": "transparent",
                "layers": [],
                "css": "",
                "color": "",
                "inherits_global": True,
                "fixed": False,
                "effects": [],
                "visual": _visual_background_stats(fetched.screenshot_jpeg, _visual_crop(section, fetched.screenshot_px)) if fetched.screenshot_jpeg else {},
            }
    if not consistent and css_visual == "flat" and any(not item.get("inherits_global") for item in section_backgrounds.values()):
        consistent = True
        note = "Complex screenshot is explained by measured section-level backgrounds; the global surface itself is flat."
        validation["consistent"] = consistent
        validation["note"] = note
    card_surfaces = []
    for card in (cards or [])[:6]:
        raw = card.get("background_layers") or []
        own = [background_layer_tokens(layer) for layer in raw if layer.get("painted")]
        own = [layer for layer in own if layer.get("kind") != "transparent"]
        if own:
            card_surfaces.append({"css": background_css(own), "color": own[0].get("color") or "", "type": own[0]["kind"], "backdrop": own[0].get("backdrop") or "", "blend": own[0].get("blend") or "", "radius": own[0].get("radius") or ""})
    return {
        "version": 1,
        "global": {
            "type": kind,
            "color": base_colour,
            "css": css,
            "layers": layers,
            "gradients": gradients[:6],
            "image": images[0] if images else "",
            "images": images[:4],
            "video": (videos[0].get("src") or videos[0].get("poster")) if videos else "",
            "fixed": fixed,
            "animated": bool(animated),
            "particles": bool(canvases or particles),
            "effects": effects,
            "dominant_colors": (screenshot_stats.get("colors") or [])[:6],
            "overlays": [{k: o.get(k) for k in ("source", "image", "pointer", "role_effect", "fixed", "opacity")} for o in overlays][:6],
            "pointer": next(({"css": o.get("pointer_css"), "x": o.get("pointer_x"), "y": o.get("pointer_y")} for o in overlays if o.get("pointer")), None),
            "screenshot": screenshot_stats,
        },
        "sections": section_backgrounds,
        "cards": card_surfaces,
        "decorative": (computed.get("decorative") or [])[:12],
        "animated": animated[:8],
        "particles": particles[:12],
        "canvases": canvases[:6],
        "videos": videos[:4],
        "validation": validation,
    }


def static_background_system(styles: dict[str, Any], html: str, base_url: str = "") -> dict[str, Any]:
    """Build the same background contract from CSS when no browser render is available."""
    body = styles.get("body") or {}
    image = body.get("background_image") or ""
    colour = to_hex(body.get("background") or "")
    gradients = parse_gradients(image)
    urls = [safe_css_url(m.group(2), base_url) for m in CSS_URL_RE.finditer(image)]
    urls = [u for u in urls if u]
    kind = "layered" if gradients and (urls or len(gradients) > 1) else "gradient" if gradients else "image" if urls else "solid" if colour else "transparent"
    layer = {
        "source": "html/body (static CSS)",
        "kind": kind,
        "color": colour,
        "color_css": body.get("background") or "",
        "image": image[:1400],
        "gradients": gradients,
        "image_url": urls[0] if urls else "",
        "image_urls": urls[:4],
        "effects": [],
    }
    return {
        "version": 1,
        "global": {
            "type": kind,
            "color": colour,
            "css": background_css([layer], base_url),
            "layers": [layer] if kind != "transparent" else [],
            "gradients": gradients,
            "image": urls[0] if urls else "",
            "images": urls[:4],
            "fixed": "fixed" in str(image),
            "animated": False,
            "particles": False,
            "effects": [],
            "dominant_colors": [colour] if colour else [],
            "screenshot": {},
        },
        "sections": {},
        "cards": [],
        "decorative": [],
        "animated": [],
        "particles": [],
        "canvases": [],
        "videos": [],
        "validation": {"method": "static", "css_type": kind, "screenshot_type": "", "consistent": True, "note": "No browser screenshot; visual validation unavailable.", "available": False},
    }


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


# ---------------------------------------------------------------------------
# Font family resolution
# ---------------------------------------------------------------------------
GENERIC_FAMILIES = {"sans-serif", "serif", "monospace", "cursive", "fantasy", "math", "emoji", "fangsong", "inherit", "initial", "unset"}
# Aliases that mean "use the operating system's UI font". A stack that leads
# with one of these renders the OS font on the designer's machine, so later
# entries (Roboto, Helvetica, Arial...) are only per-OS fallbacks.
SYSTEM_FONT_ALIASES = {"system-ui", "-apple-system", "blinkmacsystemfont", "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded", "segoe ui"}
EMOJI_FONT_RE = re.compile(r"emoji|symbol|twemoji|emojione", re.I)
# Build tools (next/font, Vite font plugins) emit hashed family names such as
# "__Inter_20b187" or "__Space_Grotesk_Fallback_4c3d1a". The real family is
# the part between the leading underscores and the hash.
HASHED_FONT_RE = re.compile(r"^__([A-Za-z][A-Za-z0-9_]*?)(_Fallback)?_[0-9a-f]{5,8}$", re.I)
CSS_VAR_FONT_RE = re.compile(r"^var\(--(?:font-)?([a-z0-9-]+)", re.I)


def decode_font_name(name: str) -> str:
    """Return the human family name for hashed/variable font names, else ''."""
    name = str(name or "").strip().strip("\"'")
    m = HASHED_FONT_RE.match(name)
    if m:
        words = [w for w in m.group(1).split("_") if w]
        return " ".join(w if w.isupper() else w[:1].upper() + w[1:] for w in words)
    m = CSS_VAR_FONT_RE.match(name)
    if m and m.group(1).lower() not in ("sans", "serif", "mono", "body", "heading", "display", "base", "primary", "secondary", "fonts-body"):
        words = [w for w in m.group(1).split("-") if w and w not in ("font", "fonts")]
        if len(words) > 1 and words[-1].lower() in ("sans", "serif", "mono"):
            words = words[:-1]
        return " ".join(w[:1].upper() + w[1:] for w in words)
    return ""


def readable_font_family(value: str) -> str:
    """First real family in a CSS font-family stack.

    Returns '' for system stacks (system-ui / -apple-system / ui-sans-serif...)
    so callers report "system sans" rather than a per-OS fallback such as
    Roboto, and never returns emoji/symbol faces or metric-fallback faces.
    """
    for part in str(value or "").split(","):
        name = part.strip().strip("\"'").strip()
        if not name:
            continue
        low = name.lower()
        if low in GENERIC_FAMILIES or low in SYSTEM_FONT_ALIASES:
            return ""
        if EMOJI_FONT_RE.search(name) or "fallback" in low:
            continue
        decoded = decode_font_name(name)
        if decoded:
            return decoded
        if name.startswith(("__", "var(")):
            continue
        if len(name) < 2:
            continue
        if re.search(r"[A-Za-z]W\d\d", name) and " " not in name:
            continue
        if re.fullmatch(r"[a-z0-9_-]{12,}", name):
            continue
        return name
    return ""


def system_generic(value: str) -> str:
    """'serif' / 'mono' / 'sans' when a stack resolves to a system or generic face."""
    for part in str(value or "").split(","):
        low = part.strip().strip("\"'").lower()
        if low in ("ui-serif", "serif"):
            return "serif"
        if low in ("ui-monospace", "monospace"):
            return "mono"
        if low in SYSTEM_FONT_ALIASES or low in GENERIC_FAMILIES:
            return "sans"
    return ""


def blueprint_from(fetched: FetchResult, html_for_static: str | None = None) -> dict[str, Any]:
    warnings: list[str] = list(fetched.warnings)
    soup = BeautifulSoup(fetched.html, "html.parser")
    title = (soup.title.string or "").strip() if soup.title and soup.title.string else ""

    # ---- sections ----
    sections: list[dict[str, Any]] = []
    structure = (fetched.computed or {}).get("structure") or {}
    page_height = int(structure.get("page_height") or (fetched.screenshot_px or (0, 0))[1] or 0)
    dom_candidates = list(fetched.dom_sections or [])
    # Utility-class and CSS-in-JS sites rarely use <section> wrappers. The
    # structure probe adds the targets of in-page navigation anchors and the
    # block that owns each section heading; they are only kept when they can be
    # classified (never as anonymous "content" filler).
    for block in structure.get("blocks") or []:
        if page_height and (block.get("height") or 0) > page_height * 0.6:
            continue
        dom_candidates.append({**block, "_extra": True})
    if dom_candidates:
        dom_candidates.sort(key=lambda b: (b.get("top") or 0, 0 if not b.get("_extra") else 1))
    if dom_candidates:
        for order, s in enumerate(dom_candidates):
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
            if not kind and s.get("text") and not s.get("_extra"):
                kind = classify_section(re.sub(r"\s+", " ", s["text"])[:300])
            if not kind and s.get("_extra") and s.get("origin") == "nav-target" and s.get("text"):
                kind = classify_section(re.sub(r"\s+", " ", s["text"])[:300])
            if not kind and s.get("_extra"):
                continue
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
                "size": s.get("size", ""),
                "images": s.get("images", 0),
                "columns": len([part for part in str(s.get("columns") or "").split() if part.endswith(("px", "fr", "%"))]),
                "align": s.get("align", ""),
                "display": s.get("display", ""),
                "padding": s.get("padding", ""),
                "background": to_hex(s.get("background", "")),
                "background_layers": s.get("background_layers") or [],
                "backdrop": s.get("backdrop") or "",
                "filter": s.get("filter") or "",
                "background_image": str(s.get("backgroundImage") or "")[:1400],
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
                "width": s.get("width", 0),
                "source": "structure" if s.get("_extra") else "dom",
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
    if not nav_links and (structure.get("nav_fallback") or {}).get("links"):
        fb = structure["nav_fallback"]
        nav_links = [{"text": l.get("text", ""), "href": l.get("href", "")} for l in fb["links"] if l.get("text")]
        nav = {"links": nav_links, "tag": "div", "info": {"position": "sticky" if fb.get("sticky") else "static", "width": fb.get("width"), "flex_direction": "column" if fb.get("vertical") else "row"}}
        warnings.append("Navigation was inferred from link geometry (the page has no <nav> landmark).")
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
    shell = structure.get("shell") or {}
    nav_geo = structure.get("nav") or {}
    nav_placement = "bar"
    if shell.get("type") == "columns" and int(shell.get("nav_column", -1)) >= 0:
        col = int(shell["nav_column"])
        ratios = shell.get("ratios") or []
        sticky_cols = shell.get("sticky") or []
        # Navigation stacked inside a pinned page column is a side navigation,
        # whatever its pixel width (a 48% intro column is still a side column).
        if nav_geo.get("vertical") or (col < len(sticky_cols) and sticky_cols[col]):
            nav_style = "side"
            nav_placement = "column"
            if col < len(ratios) and ratios[col] <= 30:
                nav_placement = "rail"
    if not nav_links:
        nav_style = "none"
        warnings.append("No navigation links were detected — the design will use a minimal mark instead of a menu.")
    elif len(nav_links) == 1 and nav_style == "top" and fetched.computed:
        # a single link (usually the name/home link) is a mark, not a menu
        nav_style = "none"
        warnings.append("The reference has no menu (one link only) — the design uses a minimal mark instead of a menu.")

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
    # A split hero is copy beside media (or two copy columns). A 3+ column
    # grid of short link blurbs inside the first block is a list, not a split.
    split = bool(hero and hero.get("height", 0) > 280 and (hero_columns == 2 or (hero_columns >= 2 and hero.get("images"))))
    # Copy beside one large figure is also a split, even when the grid is a
    # 12-track utility grid (column count != 2) or the media is positioned.
    _hero_img = styles.get("heroImage") or {}
    _vw = (fetched.screenshot_px[0] if fetched.screenshot_px else 0) or 1440
    if not split and hero and _hero_img and hero_align != "center" and hero.get("height", 0) > 280 and nav_style != "side":
        _w = int(_hero_img.get("width") or 0)
        _l = int(_hero_img.get("left") or 0)
        _t = int(_hero_img.get("top") or 0)
        _ih = int(_hero_img.get("height") or 0)
        _h_top = int(hero.get("top") or 0)
        beside = _l >= _vw * 0.42 or (_l + _w) <= _vw * 0.58
        # the figure may be positioned above the section box (a header band),
        # so require overlap with the first screenful rather than the section box
        within = _t < _vw * 0.78 and (_t + _ih) >= _h_top - 600
        if _vw * 0.28 <= _w <= _vw * 0.75 and beside and within:
            split = True
    card_sections = sum(1 for s in sections if (s.get("cards") or 0) >= 2)
    grid_evidence = bool(page_columns >= 3 or card_sections >= 2)
    groups = structure.get("groups") or []
    grid_groups = [g for g in groups if (g.get("columns") or 1) >= 2]
    if grid_groups:
        grid_evidence = True
    page_layout: dict[str, Any] = {}
    if shell.get("type") == "columns" and (shell.get("columns") or 0) >= 2:
        ratios = [int(r) for r in (shell.get("ratios") or [])]
        sticky_cols = list(shell.get("sticky") or [])
        intro_col = int(shell.get("h1_column", -1))
        nav_col = int(shell.get("nav_column", -1))
        lead = intro_col if intro_col >= 0 else nav_col
        content_col = int(shell.get("content_column", 0))
        sticky_idx = next((i for i, v in enumerate(sticky_cols) if v), -1)
        if lead >= 0 and lead != content_col:
            page_layout = {
                "type": "split",
                "columns": int(shell.get("columns") or 2),
                "ratios": ratios,
                "intro_column": "left" if lead == 0 else "right",
                "sticky": "left" if sticky_idx == 0 else "right" if sticky_idx > 0 else "",
                "nav_in_intro": nav_col == lead,
                "container": int(shell.get("container") or 0) or None,
                "gap": int(shell.get("gap") or 0) or None,
                "source": "geometry",
            }
        else:
            page_layout = {
                "type": "content-aside",
                "columns": int(shell.get("columns") or 2),
                "ratios": ratios,
                "aside_column": "right" if content_col == 0 else "left",
                "aside_kind": "media" if any(bool(m) for i, m in enumerate(shell.get("media") or []) if i != content_col) else "text",
                "sticky": "left" if sticky_idx == 0 else "right" if sticky_idx > 0 else "",
                "container": int(shell.get("container") or 0) or None,
                "gap": int(shell.get("gap") or 0) or None,
                "source": "geometry",
            }
        page_columns = max(page_columns, int(shell.get("columns") or 2))
    system = "split-hero" if split else "centred" if align == "center" else "sidebar" if nav_style == "side" else "grid" if grid_evidence else "editorial"
    if page_layout.get("type") == "split":
        narrow = min(page_layout["ratios"] or [50])
        system = "sidebar" if narrow <= 30 else "split-page"
    elif page_layout.get("type") == "content-aside" and system == "editorial":
        system = "grid"
    container = 1180
    cont = styles.get("container") or {}
    if page_layout.get("container") and 600 <= page_layout["container"] <= 2000:
        container = max(int(page_layout["container"]), 960)
    elif cont.get("width"):
        measured = int(px(cont["width"], 1180))
        if 600 <= measured <= 2000:
            container = max(measured, 960)

    # ---- typography ----
    readable_family = readable_font_family

    probe_fonts = structure.get("fonts") or {}
    font_evidence: dict[str, Any] = {}
    heading_probe = probe_fonts.get("h1") or probe_fonts.get("h2") or {}
    body_probe = probe_fonts.get("body") or {}
    heading_font = readable_family(heading_probe.get("stack") or h1_style.get("font", ""))
    heading_generic = system_generic(heading_probe.get("stack") or h1_style.get("font", "")) if not heading_font else ""
    if heading_probe:
        font_evidence["heading"] = {k: heading_probe.get(k) for k in ("declared", "rendered", "source", "generic")}
        font_evidence["heading"]["stack"] = str(heading_probe.get("stack") or "")[:200]
    if body_probe:
        font_evidence["body"] = {k: body_probe.get(k) for k in ("declared", "rendered", "source", "generic")}
    if probe_fonts.get("faces"):
        font_evidence["loaded_faces"] = probe_fonts.get("faces")[:10]
    if not heading_font and heading_generic:
        pass
    elif not heading_font:
        for f in styles.get("loadedFonts") or []:
            if readable_family(f):
                heading_font = readable_family(f)
                break
    body_font = readable_family(body_probe.get("stack") or body_style.get("font", ""))
    body_generic = system_generic(body_probe.get("stack") or body_style.get("font", "")) if not body_font else ""
    if body_font in ("Times New Roman", "Times", "Arial", "Helvetica"):
        body_font = ""
    if not body_font and not body_generic:
        for f in styles.get("fontSet") or []:
            name = readable_family(f)
            if name and name not in ("Times New Roman", "Times", "Arial", "Helvetica"):
                body_font = name
                break
    font_names = styles.get("font_names") or []
    if not heading_font and font_names and not heading_generic:
        heading_font = readable_family(font_names[0])
    heading_size = px(h1_style.get("size", ""), 0)
    if not heading_size:
        heading_size = px((static_styles(html_for_static or fetched.html, fetched.css).get("h1") or {}).get("size", ""), 0)
    weight = h1_style.get("weight", "")
    transform = (h1_style.get("transform") or "").lower()
    spacing = h1_style.get("spacing", "normal")
    line = h1_style.get("line", "")
    char_class = "sans"
    if heading_generic == "mono":
        char_class = "mono"
    elif heading_generic == "serif":
        char_class = "serif"
    elif re.search(r"mono|courier|consolas|menlo|code", heading_font, re.I):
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
        h = to_hex(value.get("color", "") if isinstance(value, dict) else value)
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
    sampled_bg = next((to_hex(c.get("color", "") if isinstance(c, dict) else c) for c in (styles.get("backgrounds") or []) if to_hex(c.get("color", "") if isinstance(c, dict) else c)), "")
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
    if structure:
        # Style-measured buttons (padding + fill/outline) replace the class
        # selector list, which counted icon toggles and missed utility CSS.
        buttons = structure.get("buttons") or []
    card_groups = [g for g in groups if g.get("kind") == "card"]
    if card_groups:
        g0 = card_groups[0]
        cards = [{
            "radius": g0.get("hover_radius") if (not g0.get("boxed") and g0.get("hover_radius")) else g0.get("radius", ""),
            "background": g0.get("background", ""),
            "backgroundImage": g0.get("background_image", ""),
            "border": g0.get("border") or "0px",
            "shadow": g0.get("shadow", ""),
            "padding": g0.get("padding", ""),
        }] * sum(int(g.get("count") or 0) for g in card_groups)
    elif structure:
        cards = []
    card_radius = max((px(c.get("radius", ""), 0) for c in cards), default=radius_px)

    # ---- spacing ----
    gaps = [px(s.get("gap", ""), 0) for s in (fetched.dom_sections or [])]
    gap = max([g for g in gaps if g] or [0])
    # The hero often has extra breathing room that is not the page's section
    # rhythm. Use the median of the regular <section> bands (excluding the
    # first hero band and the header) so generated sections inherit the rhythm
    # the rest of the page actually uses.
    section_tags = [s for s in (fetched.dom_sections or []) if str(s.get("tag", "")).lower() == "section"]
    regular_sections = section_tags[1:] if len(section_tags) > 1 else section_tags
    paddings = sorted(px((s.get("padding") or "").split(" ")[0], 0) for s in regular_sections)
    paddings = [p for p in paddings if p]
    section_pad = paddings[len(paddings) // 2] if paddings else 0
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

    def _section_type_at(top: int) -> str:
        best, best_h = "", 10 ** 9
        for sec in sections:
            st, sh = int(sec.get("top") or 0), int(sec.get("height") or 0)
            if st - 4 <= top < st + sh and sh < best_h and sec["type"] not in ("nav", "footer"):
                best, best_h = sec["type"], sh
        return best
    section_items: dict[str, dict[str, Any]] = {}
    for g in groups:
        kind_at = _section_type_at(int(g.get("top") or 0))
        if not kind_at or kind_at in section_items:
            continue
        section_items[kind_at] = {
            "kind": g.get("kind"),
            "count": int(g.get("count") or 0),
            "columns": int(g.get("columns") or 1),
            "boxed": bool(g.get("boxed")),
            "hover_surface": bool(g.get("hover_surface")),
            "media": bool(g.get("media")),
            "media_side": g.get("media_side") or "none",
            "meta_column": bool(g.get("meta_column")),
            "divider": bool(g.get("divider")),
            "tags": bool(g.get("tags")),
            "radius": g.get("hover_radius") or g.get("radius") or "",
        }
    timeline = bool(experience_section and ((experience_section.get("rows") or 0) >= 2 or (experience_section.get("dates") or 0) >= 2))
    exp_items = section_items.get("experience") or {}
    if not timeline and exp_items.get("count", 0) >= 2 and (exp_items.get("meta_column") or (experience_section.get("dates") or 0) >= 2):
        timeline = True

    # ---- background hierarchy (computed CSS + screenshot evidence) ----
    if fetched.computed:
        backgrounds = background_system(fetched, sections, cards)
    else:
        backgrounds = static_background_system(styles, html_for_static or fetched.html, fetched.final_url)
    global_bg = backgrounds.get("global") or {}
    if global_bg.get("type") in ("gradient", "layered", "image", "video", "particles", "animated"):
        if global_bg.get("color") and (not bg or luminance(bg) > 0.9):
            bg = global_bg["color"]
        if contrast_ratio(ink, bg) < 3.2:
            ink = "#f4f0e8" if luminance(bg) < 0.4 else "#1f1f1d"
        surface = mix(bg, "#ffffff", 0.08) if luminance(bg) < 0.4 else mix(bg, "#000000", 0.05)
    # A solid computed canvas confirmed by the dense screenshot border scan
    # beats the six-point preview sample (which lands on dark nav bars/photos).
    shot = global_bg.get("screenshot") or {}
    if (global_bg.get("type") == "solid" and global_bg.get("color") and shot.get("dominant")
            and (shot.get("dominant_share") or 0) >= 0.5
            and contrast_ratio(shot["dominant"], global_bg["color"]) < 1.2
            and contrast_ratio(bg, global_bg["color"]) >= 2.0):
        bg = global_bg["color"]
        measured_ink = to_hex(h1_style.get("color", "")) or to_hex(body_style.get("color", "")) or to_hex((styles.get("p") or {}).get("color", ""))
        ink = measured_ink if measured_ink and contrast_ratio(measured_ink, bg) >= 3.2 else ("#f4f0e8" if luminance(bg) < 0.4 else "#1f1f1d")
        surface = mix(bg, "#ffffff", 0.08) if luminance(bg) < 0.4 else mix(bg, "#000000", 0.05)
    if global_bg.get("type") in ("video", "particles", "animated") and not global_bg.get("animated"):
        global_bg["animated"] = global_bg["type"] == "animated"

    # ---- design tokens (measured where possible, inferred otherwise) ----
    gradient = gradient_tokens(styles.get("gradients") or [])
    overlay_images = " ".join(str(o.get("image") or "") for o in (global_bg.get("overlays") or []))
    base_gradients = [g for g in (global_bg.get("gradients") or []) if not (overlay_images and str(g.get("css") or "") in overlay_images)]
    if base_gradients:
        gradient = dict(base_gradients[0])
        gradient["enabled"] = True
    if not gradient["enabled"] and css_text:
        gradient = gradient_tokens(css_text)
    # A gradient found in the page CSS may belong to the hero or one section.
    # Only promote it to the global canvas when the computed global background
    # itself is a gradient/layered surface; a solid page must stay solid.
    if gradient["enabled"] and luminance(bg) > 0.82 and global_bg.get("type") in ("gradient", "layered"):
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
        items = section_items.get(s["type"]) or None
        if items and items.get("columns", 1) >= 2:
            cols = max(cols, items["columns"])
        bg_img = str(s.get("background_image") or "")
        grad = gradient_tokens(bg_img) if "gradient" in bg_img.lower() else {"enabled": False}
        pad = str(s.get("padding") or "").split()
        pad_y = px(pad[0], 0) if pad else 0
        border = str(s.get("border") or "")
        border_bottom = str(s.get("border_bottom") or "")
        border_on = border.split(" ")[0] not in ("", "0px") or border_bottom.split(" ")[0] not in ("", "0px")
        width = s.get("width") or 0
        section_bg = (backgrounds.get("sections") or {}).get(s["type"]) or {}
        return {
            "background": to_hex(s.get("background", "")) or section_bg.get("color") or "",
            "background_css": section_bg.get("css") or "",
            "backgrounds": section_bg,
            "background_image": (section_bg.get("css") or bg_img)[:1400],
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
            "items": items,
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
    if page_layout.get("type") == "split":
        hero_composition = "split-page"
    elif band_enabled:
        hero_composition = "band"
    elif split:
        hero_composition = "split"
    elif not hero_image and body_size and (
        (heading_size and heading_size <= body_size * 1.5)
        # browser-measured page with no headings at all: the intro is body-size text
        or (not heading_size and fetched.computed and not (fetched.computed.get("headings") or []) and px((hero or {}).get("size", ""), 0) <= body_size * 1.5)
    ):
        # the name is set at (or near) body size: a quiet text-only intro
        hero_composition = "minimal"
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
        "backgrounds": (backgrounds.get("sections") or {}).get("intro") or {},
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
            "background_css": global_bg.get("css") or "",
            "background_type": global_bg.get("type") or "solid",
        },
        "backgrounds": backgrounds,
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
            "h2_uppercase": (h2_style.get("transform") or "").lower() == "uppercase" or bool((structure.get("headings") or {}).get("uppercase")),
            "system_stack": bool(heading_generic) and not heading_font,
            "evidence": font_evidence or None,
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
            "page": page_layout,
            "measure": int(structure.get("measure") or 0) or None,
            "headings": {
                "numbered": bool((structure.get("headings") or {}).get("numbered")),
                "ruled": bool((structure.get("headings") or {}).get("ruled")),
                "visible": (structure.get("headings") or {}).get("visible"),
                "total": (structure.get("headings") or {}).get("total"),
                "measured": bool(structure.get("headings")),
            },
            "items": section_items,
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
            "placement": nav_placement,
            "vertical": bool(nav_geo.get("vertical")),
            "background": to_hex(nav_info.get("background", "")),
            "background_css": nav_info.get("background", "") if str(nav_info.get("background", "")).startswith(("rgb", "#")) else "",
            "backdrop": nav_info.get("backdrop") or "",
            "blend": nav_info.get("blend") or "",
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
            "card_background_css": card0.get("background", "") if str(card0.get("background", "")).startswith(("rgb", "#")) else "",
            "card_background_image": card0.get("backgroundImage", "") if card0.get("backgroundImage") not in ("none", "") else "",
            "card_backdrop": card0.get("backdrop") or "",
            "card_shadow": bool(card0.get("shadow")) and "none" not in str(card0.get("shadow")),
            "card_border": str(card0.get("border", "")).split(" ")[0] not in ("", "0px"),
            "card_padding": card0.get("padding") or "",
            "card_hover_surface": bool(card_groups and card_groups[0].get("hover_surface") and not card_groups[0].get("boxed")),
            "card_style": ("hover" if card_groups[0].get("hover_surface") and not card_groups[0].get("boxed") else "boxed") if card_groups else ("rows" if groups else None),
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
                "backgrounds": section_design.get(s["type"], {}).get("backgrounds", {}),
                "design": section_design.get(s["type"], {}),
            }
            for i, s in enumerate(detected)
        ],
        "section_order": order,
        "navigation": {"style": nav_style, "placement": nav_placement, "items": [l.get("text") for l in nav_links if l.get("text")][:10], "count": len(nav_links), "sticky": nav_position in ("fixed", "sticky") or bool(page_layout.get("sticky") and nav_placement != "bar")},
        "layout": {
            "system": system,
            "columns": max(page_columns, 1),
            "container": container,
            "alignment": align,
            "hero_media": "right" if split else "none",
            "asymmetric": bool(page_columns >= 3) or bool(page_layout.get("ratios") and abs((page_layout["ratios"] + [50])[0] - 50) >= 12),
            "split_screen": split or page_layout.get("type") == "split",
            "page": page_layout,
        },
        "typography": {
            "heading_family": heading_font or (f"system {heading_generic}" if heading_generic else "system sans"),
            "body_family": body_font or heading_font or (f"system {body_generic}" if body_generic else "system sans"),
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
            "buttons": {"count": len(buttons), "radius": radius, "filled": bool(not buttons or any(b.get("filled", True) for b in buttons))},
            "cards": {
                "count": project_cards,
                "radius": "soft" if card_radius >= 6 else "sharp",
                "shadow": shadows_measured,
                "border": bool(str(card0.get("border", "")).split(" ")[0] not in ("", "0px")),
                "style": ("hover" if card_groups[0].get("hover_surface") and not card_groups[0].get("boxed") else "boxed") if card_groups else None,
            },
            "repeated_items": [{"section": t, **v} for t, v in section_items.items()],
            "timeline": timeline,
            "project_cards": bool(project_section and project_cards >= 2),
            "badges": bool(re.search(r"badge|chip|tag|pill", fetched.html[:400000], re.I)),
            "profile_image": bool(re.search(r"<img[^>]+(avatar|profile|portrait|headshot)", fetched.html[:400000], re.I)),
            "social_links": bool(re.search(r"github|linkedin|dribbble|behance|twitter|instagram", fetched.html[:600000], re.I)),
        },
        "spacing": {"density": density, "section_padding": section_pad or None, "gap": gap or None},
        "responsive": responsive,
        "tokens": tokens,
        "backgrounds": backgrounds,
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


CHALLENGE_MARKERS = (
    "just a moment", "robot challenge", "attention required", "checking your browser",
    "verify you are human", "access denied", "are you a robot", "enable javascript and cookies to continue",
)


def bot_challenge(fetched: FetchResult) -> bool:
    """True when a CDN served an interstitial instead of the page (captcha/JS gate)."""
    url = (fetched.final_url or "").lower()
    html = (fetched.html or "")[:6000].lower()
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.S)
    title = (m.group(1) if m else "").strip()
    if any(marker in title for marker in CHALLENGE_MARKERS):
        return True
    if any(part in url for part in ("captcha", "challenge", "/cdn-cgi/")):
        return True
    return any(marker in html for marker in ("robot challenge screen", "cf-browser-verification", "challenge-platform"))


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
    if bot_challenge(fetched):
        bp["warnings"].insert(0, "The site answered with a bot-protection challenge page instead of its portfolio — this analysis is unreliable. Try again later.")
        bp["confidence"] = min(bp.get("confidence") or 0, 0.2)
        bp["analysis"]["degraded"] = True
    recipe = recipe_from_blueprint(bp)
    if not bp["sections"]:
        # alternative extraction already attempted inside blueprint_from
        bp["warnings"].append("Analysis is incomplete: the page structure could not be read reliably.")
    return {"blueprint": bp, "recipe": recipe, "method": fetched.method, "warnings": bp["warnings"]}
