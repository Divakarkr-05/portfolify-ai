"""Search-readiness helpers for published portfolios.

Everything here is derived from the portfolio's own public data: no invented
titles, descriptions, keywords or qualifications. The public page embeds a
semantic HTML snapshot so crawlers see the real content without running the
Preact bundle; the browser replaces that snapshot on hydration.
"""
from __future__ import annotations

import html
import json
import re
from typing import Any
from xml.sax.saxutils import escape as xml_escape

MAX_TITLE = 60
MAX_DESC = 155


def _text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _clip(value: str, limit: int) -> str:
    value = _text(value)
    if len(value) <= limit:
        return value
    cut = value[: limit + 1]
    if " " in cut:
        cut = cut[: cut.rfind(" ")]
    return cut.rstrip(" ,.;:-—") + "…"


def _safe_url(value: Any) -> str:
    url = _text(value)
    return url if re.match(r"^(https?:|mailto:|tel:)", url, re.I) else ""


def seo_for(data: dict) -> dict:
    """Return title, description, keywords and indexing choice for a portfolio."""
    profile = data.get("profile") or {}
    seo = data.get("seo") or {}
    name = _text(profile.get("name")) or "Portfolio"
    role = _text(profile.get("title"))
    auto_title = f"{name} — {role}" if role else f"{name} — Portfolio"
    title = _clip(seo.get("title") or auto_title, MAX_TITLE)
    about = _text(profile.get("about") or profile.get("intro"))
    auto_desc = about or (
        f"Portfolio of {name}{', ' + role if role else ''}. Projects, experience and contact details."
    )
    description = _clip(seo.get("description") or auto_desc, MAX_DESC)
    keywords: list[str] = []
    for candidate in [role] + [
        _text(s.get("name")) for s in (data.get("skills") or []) if isinstance(s, dict)
    ]:
        if candidate and candidate.lower() not in [k.lower() for k in keywords]:
            keywords.append(candidate)
        if len(keywords) >= 8:
            break
    indexable = seo.get("index") is not False
    return {
        "title": title,
        "description": description,
        "keywords": keywords[:8],
        "indexable": indexable,
    }


def _section_items(data: dict) -> list[tuple[str, str]]:
    """Visible sections in the user's chosen order (defaults to all)."""
    known = {
        "about",
        "skills",
        "projects",
        "experience",
        "education",
        "certifications",
        "achievements",
        "contact",
    }
    rows = data.get("sections")
    if not isinstance(rows, list) or not rows:
        return [(k, k.title()) for k in ("about", "skills", "projects", "experience", "education", "certifications", "achievements", "contact")]
    out: list[tuple[str, str]] = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        key = row.get("type")
        if key in known and key not in seen and row.get("visible", True):
            seen.add(key)
            out.append((key, _text(row.get("label")) or key.title()))
    return out


def _person_json_ld(data: dict, canonical: str, image: str) -> str:
    profile = data.get("profile") or {}
    seo = seo_for(data)
    person: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "Person",
        "name": _text(profile.get("name")) or "Portfolio",
    }
    if _text(profile.get("title")):
        person["jobTitle"] = _text(profile.get("title"))
    if seo["description"]:
        person["description"] = seo["description"]
    person["url"] = canonical
    person["image"] = image
    links = [
        _safe_url(link.get("url"))
        for link in (profile.get("links") or [])
        if isinstance(link, dict)
    ]
    links = [u for u in links if u.startswith(("http://", "https://"))]
    if links:
        person["sameAs"] = links
    knows = [k for k in seo["keywords"] if k.lower() != _text(profile.get("title")).lower()]
    if knows:
        person["knowsAbout"] = knows
    return json.dumps(person, ensure_ascii=False).replace("</", "<\\/")


def static_portfolio_html(data: dict, *, canonical: str, slug: str, base: str) -> str:
    """Semantic HTML snapshot of the public portfolio (crawler-visible)."""
    profile = data.get("profile") or {}
    name = _text(profile.get("name")) or "Portfolio"
    role = _text(profile.get("title"))
    parts: list[str] = []

    parts.append('<header class="pf-static-header">')
    parts.append(f'<a class="pf-static-brand" href="/">{html.escape(name)}</a>')
    nav = _section_items(data)
    if nav:
        parts.append('<nav aria-label="Portfolio sections"><ul>')
        for key, label in nav:
            parts.append(f'<li><a href="#{key}">{html.escape(label)}</a></li>')
        parts.append("</ul></nav>")
    parts.append("</header>")

    parts.append('<main id="top" class="pf-static-main">')
    parts.append('<section class="pf-static-hero">')
    parts.append(f"<h1>{html.escape(name)}</h1>")
    if role:
        parts.append(f'<p class="pf-static-role">{html.escape(role)}</p>')
    if _text(profile.get("intro")):
        parts.append(f'<p class="pf-static-intro">{html.escape(_text(profile.get("intro")))}</p>')
    if _text(profile.get("location")):
        parts.append(f'<p class="pf-static-meta">{html.escape(_text(profile.get("location")))}</p>')
    parts.append("</section>")

    for key, label in nav:
        parts.append(f'<section id="{key}" class="pf-static-section">')
        parts.append(f"<h2>{html.escape(label)}</h2>")
        if key == "about":
            about = _text(profile.get("about") or profile.get("intro"))
            if about:
                parts.append(f"<p>{html.escape(about)}</p>")
        elif key == "skills":
            skills = [_text(s.get("name")) for s in (data.get("skills") or []) if isinstance(s, dict)]
            skills = [s for s in skills if s]
            if skills:
                parts.append("<ul>" + "".join(f"<li>{html.escape(s)}</li>" for s in skills) + "</ul>")
        elif key == "projects":
            items = []
            for project in data.get("projects") or []:
                if not isinstance(project, dict):
                    continue
                title = _text(project.get("name"))
                if not title:
                    continue
                desc = _text(project.get("description") or project.get("tagline"))
                tech = [_text(t) for t in (project.get("tech") or []) if _text(t)]
                link = _safe_url(project.get("link"))
                body = f"<h3>{html.escape(title)}</h3>"
                if desc:
                    body += f"<p>{html.escape(desc)}</p>"
                if tech:
                    body += "<p>" + html.escape(", ".join(tech)) + "</p>"
                if link.startswith(("http://", "https://")):
                    body += f'<p><a href="{html.escape(link)}" rel="noopener">View project</a></p>'
                items.append(f"<li>{body}</li>")
            if items:
                parts.append("<ul>" + "".join(items) + "</ul>")
        elif key == "experience":
            items = []
            for job in data.get("experience") or []:
                if not isinstance(job, dict):
                    continue
                role_text = _text(job.get("role"))
                company = _text(job.get("company"))
                dates = " — ".join(x for x in (_text(job.get("start")), _text(job.get("end"))) if x)
                if not (role_text or company):
                    continue
                line = f"<h3>{html.escape(role_text or company)}</h3>"
                meta = ", ".join(x for x in (company if role_text else "", dates) if x)
                if meta:
                    line += f"<p>{html.escape(meta)}</p>"
                desc = _text(job.get("description"))
                if desc:
                    line += f"<p>{html.escape(desc)}</p>"
                items.append(f"<li>{line}</li>")
            if items:
                parts.append("<ul>" + "".join(items) + "</ul>")
        elif key == "education":
            items = []
            for edu in data.get("education") or []:
                if not isinstance(edu, dict):
                    continue
                degree = _text(edu.get("degree"))
                school = _text(edu.get("school"))
                dates = " — ".join(x for x in (_text(edu.get("start")), _text(edu.get("end"))) if x)
                if degree or school:
                    text = ", ".join(x for x in (degree, school, dates) if x)
                    items.append(f"<li>{html.escape(text)}</li>")
            if items:
                parts.append("<ul>" + "".join(items) + "</ul>")
        elif key == "certifications":
            items = []
            for cert in data.get("certifications") or []:
                if not isinstance(cert, dict):
                    continue
                text = ", ".join(x for x in (_text(cert.get("name")), _text(cert.get("issuer")), _text(cert.get("year"))) if x)
                if text:
                    items.append(f"<li>{html.escape(text)}</li>")
            if items:
                parts.append("<ul>" + "".join(items) + "</ul>")
        elif key == "achievements":
            items = []
            for award in data.get("achievements") or []:
                if not isinstance(award, dict):
                    continue
                text = ", ".join(x for x in (_text(award.get("title")), _text(award.get("year"))) if x)
                if text:
                    items.append(f"<li>{html.escape(text)}</li>")
            if items:
                parts.append("<ul>" + "".join(items) + "</ul>")
        elif key == "contact":
            contact = []
            if _text(profile.get("email")):
                contact.append(f'<li><a href="mailto:{html.escape(_text(profile.get("email")))}">{html.escape(_text(profile.get("email")))}</a></li>')
            if _text(profile.get("phone")):
                contact.append(f'<li><a href="tel:{html.escape(_text(profile.get("phone")))}">{html.escape(_text(profile.get("phone")))}</a></li>')
            if _text(profile.get("location")):
                contact.append(f"<li>{html.escape(_text(profile.get('location')))}</li>")
            for link in profile.get("links") or []:
                if isinstance(link, dict) and _text(link.get("label")) and _safe_url(link.get("url")):
                    contact.append(f'<li><a href="{html.escape(_safe_url(link.get("url")))}" rel="noopener">{html.escape(_text(link.get("label")))}</a></li>')
            if contact:
                parts.append("<ul>" + "".join(contact) + "</ul>")
        parts.append("</section>")

    parts.append("</main>")
    parts.append(f'<footer class="pf-static-footer"><p>© {html.escape(name)} · Built with Portfolify AI</p></footer>')
    return "".join(parts)


def head_metadata(data: dict, *, slug: str, canonical: str, image: str, verification: str = "") -> str:
    seo = seo_for(data)
    profile = data.get("profile") or {}
    tags = [
        f"<title>{html.escape(seo['title'])}</title>",
        f'<meta name="description" content="{html.escape(seo["description"])}">',
    ]
    if seo["keywords"]:
        tags.append(f'<meta name="keywords" content="{html.escape(", ".join(seo["keywords"]))}">')
    tags.append(
        f'<meta name="robots" content="{"index,follow,max-image-preview:large" if seo["indexable"] else "noindex,follow"}">'
    )
    tags += [
        f'<link rel="canonical" href="{html.escape(canonical)}">',
        '<meta property="og:type" content="profile">',
        f'<meta property="og:title" content="{html.escape(seo["title"])}">',
        f'<meta property="og:description" content="{html.escape(seo["description"])}">',
        f'<meta property="og:url" content="{html.escape(canonical)}">',
        '<meta property="og:site_name" content="Portfolify AI">',
        f'<meta property="og:image" content="{html.escape(image)}">',
        '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{html.escape(seo["title"])}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{html.escape(seo["title"])}">',
        f'<meta name="twitter:description" content="{html.escape(seo["description"])}">',
        f'<meta name="twitter:image" content="{html.escape(image)}">',
    ]
    if verification:
        tags.append(f'<meta name="google-site-verification" content="{html.escape(verification)}">')
    tags.append(
        '<script type="application/ld+json">'
        + _person_json_ld(data, canonical, image)
        + "</script>"
    )
    return "\n".join(tags)


def sitemap_xml(rows: list[dict], base: str) -> str:
    urls = [f"<loc>{xml_escape(base + '/')}</loc>"]
    for row in rows:
        data = row.get("data") or {}
        if not seo_for(data)["indexable"]:
            continue
        slug = row.get("slug")
        if not slug:
            continue
        lastmod = row.get("updatedAt") or ""
        entry = [f"<loc>{xml_escape(base + '/p/' + slug)}</loc>"]
        if lastmod:
            entry.append(f"<lastmod>{xml_escape(str(lastmod))}</lastmod>")
        urls.append("".join(entry))
    body = "".join(f"<url>{u}</url>" for u in urls)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + body
        + "</urlset>"
    )


def robots_txt(base: str) -> str:
    return (
        "User-agent: *\n"
        "Allow: /\n"
        "Allow: /api/og\n"
        "Disallow: /api/\n"
        "Disallow: /app/\n"
        "Disallow: /preview/\n"
        "Disallow: /inspiration/\n"
        "\n"
        f"Sitemap: {base}/sitemap.xml\n"
    )
