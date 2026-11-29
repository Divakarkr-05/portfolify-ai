"""
Portfolify AI — backend service.

Responsibilities
  * PDF text extraction (PyMuPDF) + structured profile extraction (LLM)
  * Portfolio writing assistance (LLM), with honest "not configured" errors
  * Reference website analysis (SSRF-guarded fetch + design token synthesis)
  * Real publishing: each published portfolio gets a live, shareable URL
  * View tracking for the analytics page

Credentials are read from the environment only and never sent to the browser.
"""
from __future__ import annotations

import ipaddress
import io
import mimetypes
import json
import os
import re
import socket
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

try:
    from . import db as store
    from . import reference as refengine
    from . import content as content_engine
    from . import resume as resume_engine
    from . import scoring
    from . import seo
except ImportError:  # pragma: no cover - direct script execution
    import db as store  # type: ignore
    import reference as refengine  # type: ignore
    import content as content_engine  # type: ignore
    import resume as resume_engine  # type: ignore
    import scoring  # type: ignore
    import seo  # type: ignore

mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/x-icon", ".ico")
mimetypes.add_type("application/manifest+json", ".webmanifest")

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = ROOT / "data"
PUBLISHED = DATA / "published"  # legacy local files, read only when present
VIEWS = DATA / "views"

MODEL = os.getenv("PF_MODEL", "gpt-6-luna")
# Canonical origin for sitemap, canonical and og:url tags. Set PUBLIC_BASE_URL
# in production; the fallback is this project's configured public domain.
DEFAULT_PUBLIC_ORIGIN = "https://portfolify-ai.manus.space"
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "").strip().rstrip("/")
GOOGLE_SITE_VERIFICATION = os.getenv("GOOGLE_SITE_VERIFICATION", "").strip()


def ai_env() -> tuple[str, str]:
    """Prefer the platform LLM credentials, fall back to a user-provided provider."""
    key = os.getenv("MANUS_API_KEY", "").strip()
    base = os.getenv("MANUS_API_URL", "").strip()
    if key and base:
        return key, base.rstrip("/") + "/v1"
    key = os.getenv("OPENAI_API_KEY", "").strip()
    base = (os.getenv("OPENAI_API_BASE") or os.getenv("OPENAI_BASE_URL") or "").strip()
    return key, base
MAX_PDF_BYTES = 8 * 1024 * 1024
MAX_PUBLISH_BYTES = 1_500_000
MAX_REFERENCE_BYTES = 1_500_000
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,59}$")

app = FastAPI(title="Portfolify AI", version="1.0.0", docs_url="/api/docs", redoc_url=None)


@app.on_event("startup")
def prepare_database() -> None:
    import threading

    def _prepare() -> None:
        if store.init():
            try:
                store.prune_views()
            except Exception:
                pass

    def _browser() -> None:
        try:
            refengine.ensure_browser(install=True)
        except Exception:
            pass

    threading.Thread(target=_prepare, name="db-init", daemon=True).start()
    threading.Thread(target=_browser, name="browser-init", daemon=True).start()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


PLATFORM_ANALYTICS = "https://manus-analytics.com https://plausible.io"


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Baseline hardening headers for every response."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/p/"):
        # The public portfolio page is self-contained inline HTML. The hosting
        # platform injects its own analytics (Umami at manus-analytics.com and
        # plausible.io) into every HTML response; allow exactly those two
        # origins so visitors do not get a CSP violation on every page view.
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src * data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            f"font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline' {PLATFORM_ANALYTICS}; "
            f"connect-src 'self' {PLATFORM_ANALYTICS}; "
            "frame-ancestors 'none'; base-uri 'none'",
        )
        response.headers.setdefault("Cache-Control", "no-store")
    return response

# ----------------------------------------------------------------------------
# AI provider (OpenAI-compatible). Configured via environment.
# ----------------------------------------------------------------------------
_ai_client = None


def ai_status() -> dict:
    key, _ = ai_env()
    if not key:
        return {"configured": False, "mode": "demo", "model": MODEL, "reason": "No AI provider credentials are configured on the server."}
    return {"configured": True, "mode": "live", "model": MODEL}


def ai_client():
    global _ai_client
    if _ai_client is None:
        from openai import OpenAI

        key, base = ai_env()
        kwargs = {"api_key": key}
        if base:
            kwargs["base_url"] = base
        _ai_client = OpenAI(**kwargs)
    return _ai_client


class AIError(RuntimeError):
    pass


def call_ai(messages: list[dict], *, schema: dict | None = None, name: str = "result", max_tokens: int = 3000) -> Any:
    if not ai_status()["configured"]:
        raise AIError("No AI provider is configured on the server.")
    kwargs: dict[str, Any] = {
        "model": MODEL,
        "messages": messages,
        "max_completion_tokens": max_tokens,
        "extra_body": {"reasoning": {"effort": "low"}},
    }
    if schema:
        kwargs["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": name, "strict": True, "schema": schema},
        }
    try:
        resp = ai_client().chat.completions.create(**kwargs)
    except Exception as exc:  # network / provider errors
        raise AIError(f"AI provider error: {type(exc).__name__}") from exc
    content = resp.choices[0].message.content if resp.choices else None
    if not content:
        raise AIError("The AI provider returned an empty response.")
    if schema:
        try:
            return json.loads(content)
        except json.JSONDecodeError as exc:
            raise AIError("The AI provider returned malformed JSON.") from exc
    return content.strip()


# ----------------------------------------------------------------------------
# Simple in-memory rate limiting for expensive endpoints
# ----------------------------------------------------------------------------
_buckets: dict[str, deque] = defaultdict(deque)

TRUSTED_PROXIES = {
    item.strip()
    for item in os.environ.get("TRUSTED_PROXIES", "").split(",")
    if item.strip()
}


def _trusted_peer(peer: str) -> bool:
    if peer in TRUSTED_PROXIES:
        return True
    try:
        ip = ipaddress.ip_address(peer)
    except ValueError:
        return False
    # Only loopback / private-network reverse proxies may speak for a client.
    return ip.is_loopback or ip.is_private


def client_ip(request: Request) -> str:
    """Resolve the caller without letting arbitrary clients forge XFF.

    X-Forwarded-For is honoured only when the direct peer is a configured or
    private/loopback reverse proxy. The right-most untrusted hop is the real
    client; anything to its left is user-controlled and ignored.
    """
    peer = request.client.host if request.client else "unknown"
    if not _trusted_peer(peer):
        return peer
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [h.strip() for h in forwarded.split(",") if h.strip()]
    for hop in reversed(hops):
        try:
            ip = ipaddress.ip_address(hop)
        except ValueError:
            continue
        if not (ip.is_loopback or ip.is_private) and hop not in TRUSTED_PROXIES:
            return hop
    return peer


def rate_limit(request: Request, key: str, limit: int = 20, window: int = 60) -> None:
    ip = client_ip(request)
    bucket_key = f"{key}:{ip}"
    # Serverless/multi-instance deployments do not share memory: use the
    # database so rotating X-Forwarded-For values cannot get a fresh bucket
    # on every request. Fall back to memory when storage is unavailable.
    if store.status().get("ready") and hasattr(store, "hit_rate_limit"):
        try:
            allowed = store.hit_rate_limit(bucket_key, limit, window)
        except Exception:
            allowed = None
        if allowed is False:
            raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
        if allowed is True:
            return
    bucket = _buckets[bucket_key]
    now = time.time()
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(status_code=429, detail="Too many requests. Please wait a moment and try again.")
    bucket.append(now)


# ----------------------------------------------------------------------------
# Schemas
# ----------------------------------------------------------------------------
str_ = {"type": "string"}


def arr(item: dict) -> dict:
    return {"type": "array", "items": item}


def obj(props: dict) -> dict:
    return {"type": "object", "properties": props, "required": list(props.keys()), "additionalProperties": False}


PROFILE_SCHEMA = obj(
    {
        "name": str_,
        "title": str_,
        "intro": str_,
        "about": str_,
        "location": str_,
        "email": str_,
        "phone": str_,
        "links": arr(obj({"label": str_, "url": str_})),
        "skills": arr(obj({"name": str_, "category": str_})),
        "experience": arr(
            obj(
                {
                    "role": str_,
                    "company": str_,
                    "start": str_,
                    "end": str_,
                    "location": str_,
                    "description": str_,
                    "highlights": arr(str_),
                }
            )
        ),
        "education": arr(obj({"degree": str_, "school": str_, "start": str_, "end": str_, "details": str_})),
        "projects": arr(
            obj({"name": str_, "tagline": str_, "description": str_, "tech": arr(str_), "link": str_, "year": str_, "highlights": arr(str_)})
        ),
        "certifications": arr(obj({"name": str_, "issuer": str_, "year": str_})),
        "achievements": arr(obj({"title": str_, "detail": str_, "year": str_})),
        "publications": arr(obj({"title": str_, "authors": str_, "venue": str_, "year": str_, "link": str_, "description": str_})),
        "research": arr(obj({"title": str_, "area": str_, "description": str_, "year": str_, "link": str_})),
        "leadership": arr(obj({"role": str_, "organization": str_, "start": str_, "end": str_, "description": str_})),
        "extracurricular": arr(obj({"title": str_, "detail": str_, "year": str_})),
    }
)

DESIGN_SCHEMA = obj(
    {
        "mood": str_,
        "summary": str_,
        "palette": arr(str_),
        "heading_font": str_,
        "body_font": str_,
        "layout": str_,
        "density": str_,
        "theme_suggestion": str_,
        "accent": str_,
        "radius": str_,
        "section_order": arr(str_),
        "notes": str_,
    }
)

EXTRACT_SYSTEM = """You extract structured portfolio data from resume text for a universal portfolio builder.

Hard rules:
- Use ONLY information that appears in the resume. Never invent employers, dates, metrics, awards, skills or links.
- Leave a field as an empty string or empty array when the resume does not contain it.
- Do not assume a section exists. Freshers may have no experience; researchers may have publications; designers may have selected work instead of software projects; non-technical profiles may have leadership and extracurricular entries.
- Map the resume's own sections to the closest field: work experience -> experience, selected work/case studies -> projects, papers/patents -> publications, research assistantships -> research, positions of responsibility/volunteering -> leadership, clubs/interests -> extracurricular.
- Keep each description concise (1-3 sentences) and in the candidate's own terms. Do not add adjectives that are not supported.
- "highlights" may contain short bullet points copied or lightly condensed from the resume.
- Skills should be individual technologies or disciplines, not sentences. Give a short category such as "Languages", "Frontend", "Data", "Design" when inferable.
- "intro" is a one-sentence professional positioning derived from the resume's own content (max 180 characters).
- "about" is a 2-4 sentence professional summary grounded strictly in the resume.
- Normalise dates to a readable form, e.g. "May 2025", "2024", "Present".
- Links must be absolute URLs when the resume shows them; otherwise empty."""


def clean_str(value: Any, limit: int = 4000) -> str:
    if not isinstance(value, str):
        return ""
    return value.strip()[:limit]


def normalise_profile(raw: dict) -> dict:
    p = raw or {}
    # The deterministic parser returns {profile: {...}, skills: [...]}; the AI
    # schema is flat. Accept both without losing the identity fields.
    if isinstance(p.get("profile"), dict):
        p = {**p, **p["profile"]}
    links = [{"label": clean_str(l.get("label"), 40), "url": clean_str(l.get("url"), 300)} for l in p.get("links", []) if isinstance(l, dict)]
    return {
        "profile": {
            "name": clean_str(p.get("name"), 120),
            "title": clean_str(p.get("title"), 120),
            "intro": clean_str(p.get("intro"), 300),
            "about": clean_str(p.get("about"), 2500),
            "location": clean_str(p.get("location"), 120),
            "email": clean_str(p.get("email"), 160),
            "phone": clean_str(p.get("phone"), 60),
            "avatar": "",
            "links": [l for l in links if l["label"] or l["url"]],
        },
        "skills": [
            {"name": clean_str(s.get("name"), 60), "category": clean_str(s.get("category"), 40)}
            for s in p.get("skills", [])
            if isinstance(s, dict) and clean_str(s.get("name"), 60)
        ][:40],
        "experience": [
            {
                "role": clean_str(e.get("role"), 120),
                "company": clean_str(e.get("company"), 120),
                "start": clean_str(e.get("start"), 40),
                "end": clean_str(e.get("end"), 40),
                "location": clean_str(e.get("location"), 80),
                "description": clean_str(e.get("description"), 1200),
                "highlights": [clean_str(h, 240) for h in e.get("highlights", []) if clean_str(h, 240)][:6],
            }
            for e in p.get("experience", [])
            if isinstance(e, dict)
        ][:15],
        "education": [
            {
                "degree": clean_str(e.get("degree"), 160),
                "school": clean_str(e.get("school"), 160),
                "start": clean_str(e.get("start"), 40),
                "end": clean_str(e.get("end"), 40),
                "details": clean_str(e.get("details"), 600),
            }
            for e in p.get("education", [])
            if isinstance(e, dict)
        ][:10],
        "projects": [
            {
                "name": clean_str(e.get("name"), 120),
                "tagline": clean_str(e.get("tagline"), 140),
                "description": clean_str(e.get("description"), 1500),
                "tech": [clean_str(t, 40) for t in e.get("tech", []) if clean_str(t, 40)][:12],
                "link": clean_str(e.get("link"), 300),
                "year": clean_str(e.get("year"), 12),
                "highlights": [clean_str(h, 240) for h in e.get("highlights", []) if clean_str(h, 240)][:5],
            }
            for e in p.get("projects", [])
            if isinstance(e, dict)
        ][:20],
        "certifications": [
            {"name": clean_str(c.get("name"), 160), "issuer": clean_str(c.get("issuer"), 120), "year": clean_str(c.get("year"), 12)}
            for c in p.get("certifications", [])
            if isinstance(c, dict)
        ][:15],
        "achievements": [
            {"title": clean_str(a.get("title"), 160), "detail": clean_str(a.get("detail"), 400), "year": clean_str(a.get("year"), 12)}
            for a in p.get("achievements", [])
            if isinstance(a, dict)
        ][:15],
        "publications": [
            {
                "title": clean_str(x.get("title"), 240), "authors": clean_str(x.get("authors"), 300),
                "venue": clean_str(x.get("venue"), 180), "year": clean_str(x.get("year"), 12),
                "link": clean_str(x.get("link"), 300), "description": clean_str(x.get("description"), 800),
            }
            for x in p.get("publications", []) if isinstance(x, dict) and clean_str(x.get("title"), 240)
        ][:15],
        "research": [
            {
                "title": clean_str(x.get("title"), 200), "area": clean_str(x.get("area"), 160),
                "description": clean_str(x.get("description"), 1200), "year": clean_str(x.get("year"), 12),
                "link": clean_str(x.get("link"), 300),
            }
            for x in p.get("research", []) if isinstance(x, dict) and (clean_str(x.get("title"), 200) or clean_str(x.get("description"), 1200))
        ][:10],
        "leadership": [
            {
                "role": clean_str(x.get("role"), 160), "organization": clean_str(x.get("organization"), 160),
                "start": clean_str(x.get("start"), 40), "end": clean_str(x.get("end"), 40),
                "description": clean_str(x.get("description"), 1000),
            }
            for x in p.get("leadership", []) if isinstance(x, dict) and (clean_str(x.get("role"), 160) or clean_str(x.get("organization"), 160))
        ][:10],
        "extracurricular": [
            {"title": clean_str(x.get("title"), 180), "detail": clean_str(x.get("detail"), 500), "year": clean_str(x.get("year"), 12)}
            for x in p.get("extracurricular", []) if isinstance(x, dict) and (clean_str(x.get("title"), 180) or clean_str(x.get("detail"), 500))
        ][:10],
    }


# ----------------------------------------------------------------------------
# Health
# ----------------------------------------------------------------------------
@app.get("/api/health")
def health() -> dict:
    db = store.status()
    return {
        "ok": True,
        "service": "portfolify-ai",
        "version": "1.0.1",
        "ai": ai_status(),
        "storage": "mysql" if db["ready"] else "unavailable",
        "database": db,
        "time": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/ai/check")
def ai_check(request: Request) -> dict:
    """Make one tiny live model call so Settings can verify real connectivity.

    This deliberately does not report "connected" from an environment variable
    alone: a configured key with an unavailable model must fail visibly.
    """
    rate_limit(request, "ai-check", limit=6)
    status = ai_status()
    if not status["configured"]:
        return {**status, "ok": False, "error": status.get("reason") or "No AI provider is configured.", "checkedAt": datetime.now(timezone.utc).isoformat()}
    started = time.perf_counter()
    try:
        reply = call_ai(
            [
                {"role": "system", "content": "Reply with exactly: OK"},
                {"role": "user", "content": "Connectivity check."},
            ],
            max_tokens=16,
        )
    except AIError as exc:
        return {"ok": False, "configured": True, "mode": "live", "model": status["model"], "error": str(exc), "checkedAt": datetime.now(timezone.utc).isoformat()}
    return {
        "ok": True,
        "configured": True,
        "mode": "live",
        "model": status["model"],
        "latencyMs": round((time.perf_counter() - started) * 1000),
        "reply": str(reply)[:80],
        "checkedAt": datetime.now(timezone.utc).isoformat(),
    }
# ----------------------------------------------------------------------------
# Resume extraction
# ----------------------------------------------------------------------------
def extract_pdf_text(blob: bytes) -> tuple[str, int]:
    try:
        import pymupdf
    except ImportError:  # pragma: no cover
        try:
            import fitz as pymupdf  # type: ignore
        except ImportError as exc:
            raise HTTPException(status_code=503, detail="PDF processing is unavailable on this server.") from exc
    try:
        doc = pymupdf.open(stream=blob, filetype="pdf")
    except Exception as exc:
        raise HTTPException(status_code=422, detail="That file could not be read as a PDF. It may be corrupted or password-protected.") from exc
    if doc.needs_pass:
        raise HTTPException(status_code=422, detail="This PDF is password-protected. Please upload an unlocked copy.")
    if doc.page_count > 25:
        raise HTTPException(status_code=422, detail="That PDF has more than 25 pages. Please upload a resume (1-3 pages).")
    page_count = doc.page_count
    parts = []
    for page in doc:
        parts.append(page.get_text("text"))
    doc.close()
    return "\n".join(parts).strip(), page_count


def extract_docx_text(blob: bytes) -> tuple[str, int]:
    try:
        return resume_engine.extract_docx_text(blob)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="That file could not be read as a DOCX document. It may be corrupted or password-protected.") from exc


def extraction_payload(text: str, pages: int, *, engine: str, profile: dict | None, warning: str = "") -> dict:
    """One response shape for AI, local and browser-assisted extraction.

    The content plan is always computed from structured data, never from the
    reference design, so the CV decides which sections exist.
    """
    plan = content_engine.build_content_plan(profile) if profile else None
    return {
        "engine": engine,
        "model": MODEL if engine == "ai" else "",
        "pages": pages,
        "rawText": text[:40000],
        "profile": profile,
        "contentPlan": plan,
        "warning": warning,
    }


def local_extraction(text: str, pages: int) -> dict:
    parsed = normalise_profile(resume_engine.parse_resume_text(text))
    return extraction_payload(
        text, pages, engine="local", profile=parsed,
        warning="No AI model was available, so this resume was parsed with the deterministic local parser. Review every field before publishing.",
    )


@app.post("/api/extract/resume")
async def extract_resume(request: Request, file: UploadFile = File(...)) -> dict:
    rate_limit(request, "extract", limit=12)
    filename = (file.filename or "").lower()
    content_type = (file.content_type or "").lower()
    is_pdf = filename.endswith(".pdf") or content_type.endswith("pdf")
    is_docx = filename.endswith(".docx") or "wordprocessingml.document" in content_type
    if not (is_pdf or is_docx):
        raise HTTPException(
            status_code=415,
            detail="Upload a PDF or DOCX resume. Legacy .doc files should be saved as .docx or PDF first.",
        )
    blob = await file.read()
    if len(blob) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="That resume is larger than 8 MB. Please upload a smaller file.")
    if is_pdf:
        if not blob.startswith(b"%PDF"):
            raise HTTPException(status_code=422, detail="That file does not look like a valid PDF.")
        text, pages = extract_pdf_text(blob)
    else:
        if not blob.startswith(b"PK"):
            raise HTTPException(status_code=422, detail="That file does not look like a valid DOCX document.")
        text, pages = extract_docx_text(blob)
    if len(text) < 60:
        raise HTTPException(
            status_code=422,
            detail="No selectable text was found — this file is probably a scan or an image-only export. Use the manual entry option instead.",
        )
    if not ai_status()["configured"]:
        return local_extraction(text, pages)
    try:
        result = call_ai(
            [{"role": "system", "content": EXTRACT_SYSTEM}, {"role": "user", "content": f"Resume text:\n\n{text[:30000]}"}],
            schema=PROFILE_SCHEMA,
            name="profile",
            max_tokens=6000,
        )
    except AIError as exc:
        fallback = local_extraction(text, pages)
        fallback["warning"] = f"AI extraction failed ({exc}), so the deterministic local parser was used. Review every field."
        return fallback
    return extraction_payload(text, pages, engine="ai", profile=normalise_profile(result))


class TextPayload(BaseModel):
    text: str = Field(min_length=20, max_length=60000)


@app.post("/api/extract/text")
def extract_text(request: Request, payload: TextPayload) -> dict:
    rate_limit(request, "extract", limit=12)
    if not ai_status()["configured"]:
        return local_extraction(payload.text, 0)
    try:
        result = call_ai(
            [{"role": "system", "content": EXTRACT_SYSTEM}, {"role": "user", "content": f"Resume text:\n\n{payload.text[:30000]}"}],
            schema=PROFILE_SCHEMA,
            name="profile",
            max_tokens=6000,
        )
    except AIError as exc:
        fallback = local_extraction(payload.text, 0)
        fallback["warning"] = f"AI extraction failed ({exc}), so the deterministic local parser was used."
        return fallback
    return extraction_payload(payload.text, 0, engine="ai", profile=normalise_profile(result))


class PlanPayload(BaseModel):
    profile: dict = Field(default_factory=dict)
    skills: list = Field(default_factory=list)
    projects: list = Field(default_factory=list)
    experience: list = Field(default_factory=list)
    education: list = Field(default_factory=list)
    certifications: list = Field(default_factory=list)
    achievements: list = Field(default_factory=list)
    publications: list = Field(default_factory=list)
    research: list = Field(default_factory=list)
    leadership: list = Field(default_factory=list)
    extracurricular: list = Field(default_factory=list)


@app.post("/api/structure/plan")
def structure_plan(request: Request, payload: PlanPayload) -> dict:
    """Plan section selection and order from content only (never a template)."""
    rate_limit(request, "plan", limit=60)
    data = payload.model_dump()
    plan = content_engine.build_content_plan(data)
    plan["fabricated_sections"] = content_engine.validate_no_fabrication(plan, data)
    return plan


# ----------------------------------------------------------------------------
# Writing assistance
# ----------------------------------------------------------------------------
TASKS = {
    "headline": "Write 3 alternative professional headlines (one line each, max 80 characters). No numbering, separate them with blank lines.",
    "about": "Rewrite the About section as 2 short paragraphs (max 110 words total) in first person, grounded strictly in the context. Keep the person's own achievements; add no new facts.",
    "project": "Improve this project description: lead with the problem, then the build, then the outcome. Max 90 words, first person, no invented metrics. Give one version plus one sentence of rationale.",
    "experience": "Improve these experience descriptions: start each bullet with a strong verb, keep facts intact, max 60 words each. Give the improved bullets only.",
    "skills": "Suggest skills worth listing, using only technologies mentioned in the context plus clearly related tools. Label each as 'in your content' or 'worth adding if true'. Max 10 bullets.",
    "summary": "Write a 2-sentence professional summary (max 55 words) grounded strictly in the context.",
    "missing": "Identify what is missing or weak in this portfolio, in priority order. Max 7 short bullets, each with a concrete fix.",
}

TASK_SYSTEM = """You are a senior portfolio copywriter for a portfolio-builder product.

Absolute rules:
- Use ONLY facts found in the provided portfolio context. Never invent employers, job titles, dates, metrics, technologies, awards or clients.
- If a measurable result is not in the context, describe the work qualitatively instead of inventing numbers.
- Never add claims the person cannot verify.
- Plain text only, no markdown headings, no preamble like "Here are...".
- Match the person's seniority; keep it professional and specific, never generic filler."""


class AssistPayload(BaseModel):
    task: str
    context: dict = Field(default_factory=dict)
    instruction: str = ""


def _field(item, *keys) -> str:
    """Read the first non-empty field from a portfolio record.

    Workspace records mix shapes: skills may be plain strings or {name}
    objects, projects use title/desc in the editor but name/description in
    imported data. Never raise on any of them — a malformed record must not
    turn an AI request into a 500.
    """
    if isinstance(item, str):
        # A bare string is the record's name/title, never its issuer or year.
        return item.strip() if not keys or keys[0] in {"name", "title", "role", "degree", "field"} else ""
    if not isinstance(item, dict):
        return ""
    keys = keys or ("name", "title", "label")
    for key in keys:
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
        if isinstance(value, (int, float)) and str(value).strip():
            return str(value)
        if isinstance(value, list):
            parts = [_field(v, "name", "title", "label") for v in value]
            joined = ", ".join(p for p in parts if p)
            if joined:
                return joined
    return ""


def compact_context(ctx: dict) -> str:
    ctx = ctx if isinstance(ctx, dict) else {}
    p = ctx.get("profile") if isinstance(ctx.get("profile"), dict) else {}
    lines = [
        f"Name: {_field(p, 'name')}",
        f"Title: {_field(p, 'title', 'headline')}",
        f"Location: {_field(p, 'location')}",
        f"Intro: {_field(p, 'intro', 'tagline')}",
        f"About: {_field(p, 'about', 'summary', 'bio')}",
        "Skills: " + ", ".join(filter(None, (_field(s) for s in ctx.get("skills", [])[:25]))),
    ]
    for e in ctx.get("experience", [])[:6]:
        lines.append(f"Experience: {_field(e, 'role', 'title')} at {_field(e, 'company', 'org')} ({_field(e, 'start')}-{_field(e, 'end')}). {_field(e, 'description', 'desc', 'details')}")
    for e in ctx.get("projects", [])[:6]:
        lines.append(f"Project: {_field(e, 'name', 'title')} — {_field(e, 'tagline', 'subtitle')} [{_field(e, 'tech', 'tags', 'stack')}] {_field(e, 'description', 'desc')}")
    for e in ctx.get("education", [])[:3]:
        lines.append(f"Education: {_field(e, 'degree')}, {_field(e, 'school')} ({_field(e, 'start')}-{_field(e, 'end')}). {_field(e, 'details', 'description')}")
    for c in ctx.get("certifications", [])[:5]:
        lines.append(f"Certification: {_field(c, 'name', 'title')} — {_field(c, 'issuer', 'org')} {_field(c, 'year', 'date')}")
    for a in ctx.get("achievements", [])[:5]:
        lines.append(f"Achievement: {_field(a, 'title', 'name')} — {_field(a, 'detail', 'description')} {_field(a, 'year')}")
    target = ctx.get("target") if isinstance(ctx.get("target"), dict) else {}
    if target:
        lines.append(f"TARGET FIELD: {_field(target, 'field')} — current value: {_field(target, 'value')}")
    return "\n".join(l for l in lines if l.split(": ", 1)[-1].strip())


@app.post("/api/ai/assist")
def assist(request: Request, payload: AssistPayload) -> dict:
    rate_limit(request, "assist", limit=30)
    if payload.task not in TASKS:
        raise HTTPException(status_code=422, detail="Unknown writing task.")
    status = ai_status()
    if not status["configured"]:
        raise HTTPException(status_code=503, detail="No AI provider is configured on this server. The assistant is running in demo mode.")
    context = compact_context(payload.context)[:12000]
    user = f"{TASKS[payload.task]}\n\nPortfolio context:\n{context or '(empty portfolio)'}"
    if payload.instruction.strip():
        user += f"\n\nExtra instruction from the user (respect it, but never invent facts): {payload.instruction.strip()[:600]}"
    try:
        text = call_ai(
            [{"role": "system", "content": TASK_SYSTEM}, {"role": "user", "content": user}],
            max_tokens=1200,
        )
    except AIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"text": text, "engine": "ai", "model": MODEL, "task": payload.task}


# ----------------------------------------------------------------------------
# Reference website analysis
# ----------------------------------------------------------------------------
BLOCKED_HOSTS = {"localhost", "localhost.localdomain", "metadata.google.internal", "metadata"}


def assert_public_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=422, detail="Only http:// and https:// URLs can be analysed.")
    host = (parsed.hostname or "").lower().strip(".")
    if not host:
        raise HTTPException(status_code=422, detail="That URL has no hostname.")
    if host in BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        raise HTTPException(status_code=422, detail="Internal or local addresses cannot be analysed.")
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise HTTPException(status_code=422, detail="That domain could not be resolved.") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise HTTPException(status_code=422, detail="That address resolves to a private network and cannot be analysed.")
    return url


def fetch_reference(url: str) -> tuple[str, str, bytes]:
    headers = {"User-Agent": "PortfolifyBot/0.1 (+portfolio reference analysis)", "Accept": "text/html,application/xhtml+xml"}
    current = url
    with httpx.Client(timeout=httpx.Timeout(8.0), follow_redirects=False, headers=headers) as client:
        for _ in range(4):
            assert_public_url(current)
            try:
                with client.stream("GET", current) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        loc = resp.headers.get("location")
                        if not loc:
                            raise HTTPException(status_code=422, detail="The site redirected without a destination.")
                        current = urljoin(current, loc)
                        continue
                    if resp.status_code >= 400:
                        raise HTTPException(status_code=422, detail=f"The reference site responded with HTTP {resp.status_code}.")
                    ctype = resp.headers.get("content-type", "")
                    if "html" not in ctype:
                        raise HTTPException(status_code=422, detail="That URL is not an HTML page.")
                    chunks, size = [], 0
                    for chunk in resp.iter_bytes():
                        size += len(chunk)
                        if size > MAX_REFERENCE_BYTES:
                            raise HTTPException(status_code=413, detail="That page is too large to analyse (over 1.5 MB).")
                        chunks.append(chunk)
                    return current, ctype, b"".join(chunks)
            except HTTPException:
                raise
            except httpx.TimeoutException as exc:
                raise HTTPException(status_code=504, detail="The reference site took too long to respond.") from exc
            except httpx.HTTPError as exc:
                raise HTTPException(status_code=502, detail="The reference site could not be reached.") from exc
    raise HTTPException(status_code=422, detail="Too many redirects on the reference site.")


HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b")
RGB_RE = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})")


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def saturation(rgb: tuple[int, int, int]) -> float:
    mx, mn = max(rgb), min(rgb)
    return 0 if mx == 0 else (mx - mn) / mx


def analyse_html(html: str, final_url: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")
    # capture CSS before stripping it
    inline_styles = " ".join(s.get("style") or "" for s in soup.find_all(style=True))
    style_blocks = " ".join(st.get_text() for st in soup.find_all("style"))
    style_text = f"{inline_styles} {style_blocks}"[:600000]
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()

    title = (soup.title.string or "").strip() if soup.title and soup.title.string else ""
    meta = soup.find("meta", attrs={"name": "description"})
    description = (meta.get("content") or "").strip() if meta else ""

    # colour candidates from inline styles + stylesheet links
    css_links = [link.get("href") for link in soup.find_all("link", rel=lambda v: v and "stylesheet" in v)]
    font_links = [h for h in css_links if h and "fonts.googleapis" in h]
    font_names = re.findall(r"family=([A-Za-z+0-9]+)", " ".join(font_links))
    font_names = [f.replace("+", " ") for f in font_names][:4]
    font_names += [f for f in re.findall(r"font-family\s*:\s*([^;\"'}]+)", style_text)[:6]]

    hexes = HEX_RE.findall(style_text)
    rgb = RGB_RE.findall(style_text)
    counts: dict[str, int] = defaultdict(int)
    for h in hexes:
        counts[h.lower()] += 1
    for r, g, b in rgb:
        try:
            counts["#%02x%02x%02x" % (int(r), int(g), int(b))] += 1
        except ValueError:
            continue
    # keep distinct, readable colours; prefer saturated ones for accents
    seen, palette = set(), []
    for colour, _ in sorted(counts.items(), key=lambda kv: -kv[1]):
        if colour in seen:
            continue
        seen.add(colour)
        palette.append(colour)
        if len(palette) >= 8:
            break

    bg = None
    body_style = soup.body.get("style", "") if soup.body else ""
    m = re.search(r"background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})", body_style)
    if m:
        bg = m.group(1).lower()
    if not bg:
        m = re.search(r"(?:^|[}\s])(?:html|body|:root)[^{]{0,80}\{[^}]{0,400}?background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})", style_text)
        if m:
            bg = m.group(1).lower()
    dark = bool(bg and sum(hex_to_rgb(bg)) < 300)
    if not bg and palette:
        dark = sum(hex_to_rgb(palette[0])) < 200

    nav_links = len(soup.select("nav a")) or len(soup.select("header a"))
    headings = [h.get_text(" ", strip=True)[:60] for h in soup.find_all(["h1", "h2"])][:10]
    sections = len(soup.find_all("section")) or len(soup.find_all("h2"))
    images = len(soup.find_all("img"))
    text = soup.get_text(" ", strip=True)
    links = [a.get("href") for a in soup.find_all("a", href=True)][:40]
    socials = sorted({re.sub(r"^https?://(www\.)?", "", l).split("/")[0] for l in links if re.search(r"github|linkedin|dribbble|behance|twitter|x\.com|medium|youtube", l or "")})

    # layout heuristics
    gridish = len(re.findall(r"display\s*:\s*grid|grid-template", style_text)) > 2
    centred = bool(re.search(r"text-align\s*:\s*center", style_text))
    has_sidebar = bool(soup.select("aside")) or nav_links > 8

    return {
        "title": title[:140],
        "description": description[:300],
        "final_url": final_url,
        "palette": palette[:6],
        "background": bg,
        "dark": dark,
        "font_names": font_names,
        "nav_links": nav_links,
        "sections": sections,
        "images": images,
        "headings": headings,
        "socials": socials[:6],
        "text_chars": len(text),
        "grid": gridish,
        "centred": centred,
        "sidebar": has_sidebar,
    }


def heuristic_design(facts: dict) -> dict:
    palette = facts.get("palette") or []
    accent = next((c for c in palette if saturation(hex_to_rgb(c)) > 0.35), "#e9a93f")
    serif = any(re.search(r"serif|playfair|newsreader|fraunces|lora|merriweather|garamond|tiempos|gt-super", f, re.I) for f in facts.get("font_names", []))
    mono = any(re.search(r"mono|jetbrains|fira code|ibm plex mono", f, re.I) for f in facts.get("font_names", []))
    layout = "sidebar" if facts.get("sidebar") else "centred" if facts.get("centred") else "grid" if facts.get("grid") else "editorial"
    theme = "minimal-light"
    if facts.get("dark"):
        theme = "minimal-dark"
    if facts.get("grid") and not facts.get("dark"):
        theme = "corporate"
    return {
        "mood": "dark, technical and minimal" if facts.get("dark") else "bright, editorial and calm",
        "summary": f"A {layout} layout with {facts.get('sections', 0)} visible sections and roughly {facts.get('nav_links', 0)} navigation links.",
        "palette": palette[:6] or ["#faf7f0", "#1d1d1b", "#b4552d"],
        "heading_font": "serif" if serif else "mono" if mono else "sans",
        "body_font": "sans",
        "layout": layout,
        "density": "compact" if facts.get("text_chars", 0) > 6000 else "comfortable",
        "theme_suggestion": theme,
        "accent": accent,
        "radius": "soft" if facts.get("grid") else "sharp",
        "section_order": [],
        "notes": "Suggested by local heuristics from the page's markup (AI synthesis unavailable).",
        "_engine": "heuristic",
    }


class ReferencePayload(BaseModel):
    url: str = Field(min_length=6, max_length=2000)


@app.post("/api/analyze/reference")
def analyze_reference(request: Request, payload: ReferencePayload) -> dict:
    """Full reference analysis: render (when possible), read structure, return a blueprint."""
    rate_limit(request, "reference", limit=10)
    try:
        result = refengine.analyze(payload.url, allow_browser=True)
    except refengine.ReferenceError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc
    bp = result["blueprint"]
    recipe = result["recipe"]
    colors = bp["colors"]
    typo = bp["typography"]
    sections = bp.get("section_order") or []
    palette = [colors["background"], colors["ink"], colors["accent"], colors["surface"]]
    palette = [c for i, c in enumerate(palette) if c and c not in palette[:i]]
    analysis = {
        "mood": f"{'dark' if colors['dark'] else 'light'}, {typo['character']} and {bp['layout']['system'].replace('-', ' ')}",
        "summary": (
            f"{len(bp['sections'])} sections detected with {bp['navigation']['count']} navigation links, "
            f"a {bp['layout']['system'].replace('-', ' ')} layout and {typo['character']} typography."
        ),
        "palette": palette,
        "background": colors["background"],
        "accent": colors["accent"],
        "heading_font": {"serif": "serif", "mono": "mono", "display": "display"}.get(typo["character"], "sans"),
        "body_font": "sans",
        "layout": bp["layout"]["system"],
        "density": bp["spacing"]["density"],
        "theme_suggestion": "minimal-dark" if colors["dark"] else "minimal-light",
        "mode": "dark" if colors["dark"] else "light",
        "radius": recipe["radius"] if recipe["radius"] in ("soft", "sharp") else "default",
        "section_order": sections,
        "notes": "Measured from the rendered page and rebuilt as an original design. No source code, text or assets are copied.",
        "_engine": "reference-v2",
    }
    facts = {
        "title": bp.get("title", ""),
        "final_url": bp.get("source_url", ""),
        "nav_links": bp["navigation"]["count"],
        "sections": len(bp["sections"]),
        "headings": bp["measured"].get("headings", 0),
        "images": bp["measured"].get("images", 0),
        "method": bp["method"],
        "confidence": bp["confidence"],
        "detected": [s["type"] for s in bp["sections"]],
        # Previously missing: the Dashboard read `facts.dark` and always showed "Light".
        "dark": bool(colors.get("dark")),
        "layout": bp["layout"]["system"],
        "page_layout": (bp["layout"].get("page") or {}).get("type", "single"),
        "heading_font": typo.get("heading_family") or "",
        "font_evidence": (typo.get("evidence") or ""),
        "background_kind": ((bp.get("backgrounds") or {}).get("global") or {}).get("type", ""),
        "cards": (bp.get("components") or {}).get("cards", {}).get("count", 0),
        "buttons": (bp.get("components") or {}).get("buttons", {}).get("count", 0),
    }
    return {
        "analysis": analysis,
        "facts": facts,
        "engine": "reference-v2",
        "method": bp["method"],
        "blueprint": bp,
        "recipe": recipe,
        "warnings": bp.get("warnings", []),
        "preview": bp.get("preview", ""),
    }


# ----------------------------------------------------------------------------
# Publishing
# ----------------------------------------------------------------------------
class PublishPayload(BaseModel):
    slug: str
    data: dict
    editKey: str | None = None


PRIVATE_PUBLISH_KEYS = {"editKey", "sourceNote"}


def public_portfolio_data(value: Any) -> Any:
    """Strip owner-only fields before a portfolio is stored for public view.

    The edit key is a bearer credential: it must never appear at any depth of
    the public payload. Source notes can contain the author's private import
    context and are not needed to render the portfolio.
    """
    if isinstance(value, dict):
        return {k: public_portfolio_data(v) for k, v in value.items() if k not in PRIVATE_PUBLISH_KEYS}
    if isinstance(value, list):
        return [public_portfolio_data(v) for v in value]
    return value


def valid_slug(slug: str) -> str:
    if not SLUG_RE.match(slug):
        raise HTTPException(status_code=422, detail="Invalid portfolio address.")
    return slug


def public_base(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc)).split(",")[0].strip()
    return f"{proto}://{host}"


def seo_base(request: Request) -> str:
    """Configured public origin for canonical URLs and the sitemap.

    Production uses the configured project domain (or PUBLIC_BASE_URL); only
    local development falls back to the request origin so tests stay on
    localhost instead of claiming a production canonical.
    """
    if PUBLIC_BASE_URL:
        return PUBLIC_BASE_URL
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc)).split(",")[0].strip().lower()
    if host.startswith(("localhost", "127.0.0.1", "0.0.0.0", "[::1]", "testserver")):
        proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
        return f"{proto}://{host}"
    return DEFAULT_PUBLIC_ORIGIN


@app.post("/api/publish")
def publish(request: Request, payload: PublishPayload) -> dict:
    rate_limit(request, "publish", limit=30)
    blob = json.dumps(payload.data)
    if len(blob.encode("utf-8")) > MAX_PUBLISH_BYTES:
        raise HTTPException(status_code=413, detail="This portfolio is too large to publish (over 1.5 MB). Try removing the uploaded photo.")
    valid_slug(payload.slug)
    key = (payload.editKey or "").strip()
    if not key or len(key) > 64 or not re.fullmatch(r"[A-Za-z0-9_-]+", key):
        key = secrets.token_urlsafe(18)
    # The edit key never leaves the author's browser inside the public data blob.
    data = public_portfolio_data(payload.data)
    try:
        record = store.save_portfolio(payload.slug, data, key)
    except PermissionError as exc:
        raise HTTPException(status_code=409, detail="That public link is already in use. Publish again to get a new address.") from exc
    except Exception as exc:  # database unavailable
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now. Please try again in a moment.") from exc
    _og_cache.pop(payload.slug, None)
    return {
        "slug": payload.slug,
        "url": f"{public_base(request)}/p/{payload.slug}",
        "publishedAt": record["publishedAt"],
        "updatedAt": record["updatedAt"],
        "editKey": key,
    }


class SlugPayload(BaseModel):
    slug: str
    editKey: str = ""


@app.post("/api/unpublish")
def unpublish(request: Request, payload: SlugPayload) -> dict:
    rate_limit(request, "unpublish", limit=20)
    valid_slug(payload.slug)
    try:
        record = store.get_portfolio(payload.slug)
        if record and record.get("editKey") and record["editKey"] != payload.editKey:
            raise HTTPException(status_code=403, detail="This public link belongs to a different portfolio.")
        ok = store.set_published(payload.slug, False, payload.editKey)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    if not ok:
        raise HTTPException(status_code=404, detail="That portfolio has not been published.")
    _og_cache.pop(payload.slug, None)
    return {"slug": payload.slug, "published": False}


def load_published(slug: str) -> dict:
    valid_slug(slug)
    try:
        record = store.get_portfolio(slug)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    if not record:
        raise HTTPException(status_code=404, detail="This portfolio has not been published.")
    return record


@app.get("/api/published/{slug}")
def get_published(slug: str) -> dict:
    record = load_published(slug)
    if not record.get("published"):
        raise HTTPException(status_code=410, detail="This portfolio has been unpublished.")
    return {"slug": slug, "data": record["data"], "publishedAt": record["publishedAt"]}


# ----------------------------------------------------------------------------
# View tracking + analytics
# ----------------------------------------------------------------------------
def source_for(ref: str) -> str:
    if not ref:
        return "Direct"
    try:
        host = urlparse(ref).hostname or "Direct"
        return host.replace("www.", "")
    except ValueError:
        return "Direct"


class ViewPayload(BaseModel):
    ref: str = ""


BOT_UA = re.compile(
    r"bot|crawl|spider|slurp|preview|facebookexternalhit|twitterbot|linkedinbot|discordbot|whatsapp|"
    r"telegrambot|slack|embedly|pinterest|applebot|headless|lighthouse|pingdom|uptime|monitor|"
    r"semrush|ahrefs|screaming|curl|wget|python-requests|go-http-client",
    re.I,
)


@app.post("/api/view/{slug}")
def record_view(slug: str, request: Request, payload: ViewPayload | None = None) -> dict:
    record = load_published(slug)
    if not record.get("published"):
        raise HTTPException(status_code=410, detail="This portfolio is unpublished.")
    ref = (payload.ref if payload else "") or ""
    if not ref and request:
        ref = request.headers.get("referer", "")
    ua = request.headers.get("user-agent", "") if request else ""
    if BOT_UA.search(ua or ""):
        # Link-preview crawlers and monitors would otherwise inflate every count.
        return {"ok": True, "counted": False}
    try:
        store.record_view(slug, source_for(ref))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    return {"ok": True}


def series(daily: dict, days: int = 14) -> list[dict]:
    out = []
    today = datetime.now(timezone.utc).date()
    for i in range(days - 1, -1, -1):
        d = (today - timedelta(days=i)).isoformat()
        out.append({"date": d, "views": int(daily.get(d, 0))})
    return out


def analytics_for(slug: str) -> dict:
    valid_slug(slug)
    try:
        data = store.views_summary(slug)
        rec = store.get_portfolio(slug)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    published = bool(rec and rec.get("published"))
    updated = rec.get("updatedAt") if rec else None
    return {
        "slug": slug,
        "views": data["views"],
        "daily": data["daily"],
        "sources": data["sources"],
        "recent": data["recent"],
        "published": published,
        "updatedAt": updated,
    }


@app.get("/api/analytics/{slug}")
def analytics(request: Request, slug: str) -> dict:
    rate_limit(request, "analytics", limit=60)
    return analytics_for(slug)
@app.get("/api/analytics")
def analytics_all(request: Request) -> dict:
    """Site-wide totals only: per-portfolio names and view counts stay private."""
    rate_limit(request, "analytics", limit=60)
    try:
        rows = store.published_portfolios()
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    total = sum(store.views_summary(rec["slug"])["views"] for rec in rows)
    return {"totalViews": total, "published": len(rows), "portfolios": []}


# ----------------------------------------------------------------------------
# Public portfolio page
# ----------------------------------------------------------------------------
@app.get("/p/{slug}", response_class=HTMLResponse)
def public_page(request: Request, slug: str) -> HTMLResponse:
    try:
        record = load_published(slug)
    except HTTPException as exc:
        return HTMLResponse(
            f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="robots" content="noindex,nofollow"><title>Portfolio not found — Portfolify AI</title>
            <style>body{{background:#0a0a0b;color:#f4f0e8;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;text-align:center}}
            a{{color:#e9a93f}}</style></head><body><div><h1 style="font-weight:500">This portfolio isn't available</h1>
            <p style="color:#8f8b83">{"It has been unpublished or the link is incorrect." if exc.status_code in (404, 410) else exc.detail}</p>
            <p><a href="/">Go to Portfolify AI</a></p></div></body></html>""",
            status_code=exc.status_code,
        )
    if not record.get("published"):
        return HTMLResponse(
            """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="robots" content="noindex,nofollow"><title>Portfolio unpublished — Portfolify AI</title>
            <style>body{background:#0a0a0b;color:#f4f0e8;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;text-align:center}
            a{color:#e9a93f}</style></head><body><div><h1 style="font-weight:500">This portfolio has been unpublished.</h1>
            <p style="color:#8f8b83">The author removed this page from public view.</p><p><a href="/">Go to Portfolify AI</a></p></div></body></html>""",
            status_code=410,
        )
    data = record["data"]
    base = seo_base(request)
    canonical = f"{base}/p/{slug}"
    image = f"{base}/api/og/{slug}.png"
    metadata = seo.head_metadata(
        data, slug=slug, canonical=canonical, image=image, verification=GOOGLE_SITE_VERIFICATION
    )
    snapshot = seo.static_portfolio_html(data, canonical=canonical, slug=slug, base=base)
    safe = json.dumps(data).replace("</", "<\\/")
    html = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
{metadata}
<link rel="icon" type="image/png" sizes="32x32" href="/favicon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@400&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Space+Grotesk:wght@400;500;600&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&family=IBM+Plex+Mono:wght@400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app.css">
<style>
.pf-js .pf-static-shell{{display:none}}
.pf-static-shell{{max-width:1080px;margin:0 auto;padding:32px 24px 64px;font:15px/1.65 "Manrope",system-ui,sans-serif}}
.pf-static-header{{display:flex;flex-wrap:wrap;gap:16px 28px;align-items:center;justify-content:space-between;padding-bottom:18px;border-bottom:1px solid rgba(127,127,127,.25)}}
.pf-static-brand{{font-weight:600;color:inherit;text-decoration:none}}
.pf-static-header ul{{display:flex;flex-wrap:wrap;gap:14px;list-style:none;margin:0;padding:0}}
.pf-static-header a{{color:inherit;text-decoration:none;font-size:13px}}
.pf-static-main section{{padding:26px 0;border-bottom:1px solid rgba(127,127,127,.18)}}
.pf-static-main h1{{font-size:clamp(34px,6vw,64px);line-height:1.05;margin:8px 0}}
.pf-static-main h2{{font-size:clamp(22px,3vw,30px);margin:0 0 12px}}
.pf-static-main h3{{font-size:17px;margin:0 0 4px}}
.pf-static-main ul{{margin:0;padding-left:20px}}
.pf-static-main li{{margin:6px 0}}
.pf-static-role{{font-size:18px;color:#c9a24a;margin:0 0 8px}}
.pf-static-meta{{opacity:.7;font-size:13px}}
.pf-static-footer{{padding-top:24px;opacity:.7;font-size:12px}}
</style>
<script>document.documentElement.className='pf-js';window.__PORTFOLIO__={safe};window.__PF_SLUG__={json.dumps(slug)};</script>
</head><body><div id="root"><div class="pf-static-shell">{snapshot}</div></div><script src="/app.js" defer onerror="document.documentElement.className=''"></script>
<script>fetch('/api/view/{slug}',{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify({{ref:document.referrer||''}})}}).catch(function(){{}});</script>
<footer style="position:fixed;right:14px;bottom:12px;z-index:5;font:11px/1.4 system-ui;color:#8f8b83">
<a href="/" style="color:#e9a93f;text-decoration:none">Built with Portfolify AI</a>
<span title="Anonymous page views: referrer host and time only. No cookies, no IP addresses stored.">· anonymous views</span>
</footer>
</body></html>"""
    return HTMLResponse(html)


# ----------------------------------------------------------------------------
# Crawler documents: robots.txt, sitemap.xml and Search Console status
# ----------------------------------------------------------------------------
@app.get("/robots.txt", response_class=Response, include_in_schema=False)
def robots_txt(request: Request) -> Response:
    return Response(seo.robots_txt(seo_base(request)), media_type="text/plain")


@app.get("/sitemap", response_class=Response, include_in_schema=False)
@app.get("/sitemap.xml", response_class=Response, include_in_schema=False)
def sitemap_xml(request: Request) -> Response:
    try:
        rows = store.published_portfolios()
    except Exception:
        rows = []
    xml = seo.sitemap_xml(rows, seo_base(request))
    return Response(xml, media_type="application/xml", headers={"Cache-Control": "public, max-age=300"})


@app.get("/api/seo/status")
def seo_status(request: Request) -> dict:
    """Public, read-only search-readiness summary (no private workspace data)."""
    base = seo_base(request)
    try:
        rows = store.published_portfolios()
    except Exception:
        rows = []
    items = []
    for row in rows:
        data = row.get("data") or {}
        info = seo.seo_for(data)
        profile = data.get("profile") or {}
        items.append(
            {
                "slug": row.get("slug"),
                "name": profile.get("name") or "Portfolio",
                "url": f"{base}/p/{row.get('slug')}",
                "indexable": info["indexable"],
                "title": info["title"],
                "description": info["description"],
                "updatedAt": row.get("updatedAt"),
            }
        )
    return {
        "origin": base,
        "sitemapUrl": f"{base}/sitemap.xml",
        "robotsUrl": f"{base}/robots.txt",
        "verification": {
            "htmlMetaConfigured": bool(GOOGLE_SITE_VERIFICATION),
            "envVar": "GOOGLE_SITE_VERIFICATION",
        },
        "published": items,
        "indexable": sum(1 for i in items if i["indexable"]),
        "excluded": sum(1 for i in items if not i["indexable"]),
    }


class DeletePayload(BaseModel):
    slug: str
    editKey: str = ""


@app.post("/api/delete")
def delete_published(request: Request, payload: DeletePayload) -> dict:
    """Remove a published record so the link and sitemap entry disappear."""
    rate_limit(request, "delete", limit=20)
    valid_slug(payload.slug)
    try:
        ok = store.delete_portfolio(payload.slug, payload.editKey)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="The portfolio database is unavailable right now.") from exc
    if not ok:
        raise HTTPException(status_code=404, detail="That portfolio has not been published.")
    _og_cache.pop(payload.slug, None)
    return {"slug": payload.slug, "deleted": True}


def escape(value: str) -> str:
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


# ----------------------------------------------------------------------------
# Inspiration feed — real portfolios from a public directory, refreshed by
# scripts/sync_inspiration.py (screenshots + dominant palette + matched theme).
# ----------------------------------------------------------------------------
INSPIRATION = ROOT / "server" / "inspiration.json"

@app.get("/api/inspiration")
def inspiration(q: str = "", mode: str = "", limit: int = 60) -> dict:
    if not INSPIRATION.exists():
        return {"source": None, "updatedAt": None, "items": [], "total": 0}
    data = json.loads(INSPIRATION.read_text("utf-8"))
    items = data.get("items", [])
    needle = q.strip().lower()
    if needle:
        words = needle.split()
        items = [i for i in items if all(w in f"{i.get('name','')} {i.get('url','')} {i.get('palette','')} {i.get('mode','')}".lower() for w in words)]
    if mode in ("dark", "light"):
        items = [i for i in items if i.get("mode") == mode]
    return {
        "source": data.get("source"),
        "sourceUrl": data.get("sourceUrl"),
        "updatedAt": data.get("updatedAt"),
        "total": len(items),
        "items": items[: max(1, min(limit, 120))],
    }


# ----------------------------------------------------------------------------
# Social card (Open Graph image), generated on demand and cached in memory
# ----------------------------------------------------------------------------
FONT_DIR = Path(__file__).resolve().parent / "assets" / "fonts"
_og_cache: dict[str, tuple[float, bytes]] = {}


def _font(name: str, size: int, weight: int = 500):
    from PIL import ImageFont

    try:
        font = ImageFont.truetype(str(FONT_DIR / name), size)
        if name.startswith("Manrope"):
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                pass
        return font
    except Exception:
        return ImageFont.load_default()


def _wrap(draw, text: str, font, width: int, max_lines: int = 3) -> list[str]:
    words, lines, line = text.split(), [], ""
    for w in words:
        probe = f"{line} {w}".strip()
        if draw.textlength(probe, font=font) <= width:
            line = probe
        else:
            if line:
                lines.append(line)
            line = w
        if len(lines) == max_lines:
            break
    if line and len(lines) < max_lines:
        lines.append(line)
    return lines


def og_image(name: str, title: str, about: str, accent: str) -> bytes:
    from PIL import Image, ImageDraw

    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (10, 10, 11))
    d = ImageDraw.Draw(img)
    # soft accent glow
    glow = Image.new("RGB", (W, H), (10, 10, 11))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W - 520, -260, W + 260, 520], fill=accent)
    img = Image.blend(img, glow, 0.16)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([64, 64, W - 64, H - 64], radius=28, outline=(58, 56, 52), width=2)
    d.rectangle([64, 64, 64 + 8, 64 + 132], fill=accent)
    d.text((104, 92), "PORTFOLIFY AI", font=_font("Manrope.ttf", 20), fill=(233, 169, 63))
    y = 168
    for line in _wrap(d, name, _font("InstrumentSerif-Regular.ttf", 84), 900, 2):
        d.text((104, y), line, font=_font("InstrumentSerif-Regular.ttf", 84), fill=(244, 240, 232))
        y += 92
    y += 10
    for line in _wrap(d, title, _font("Manrope.ttf", 34), 940, 1):
        d.text((104, y), line, font=_font("Manrope.ttf", 34), fill=(200, 195, 185))
        y += 48
    y += 8
    for line in _wrap(d, about, _font("Manrope.ttf", 24), 940, 2):
        d.text((104, y), line, font=_font("Manrope.ttf", 24), fill=(150, 146, 138))
        y += 36
    d.text((104, H - 132), "portfolify-ai.manus.space", font=_font("Manrope.ttf", 22), fill=(120, 116, 108))
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


@app.get("/api/og-home.png")
def og_home():
    cached = _og_cache.get("__home__")
    now = time.time()
    if cached and now - cached[0] < 86400:
        return Response(cached[1], media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})
    png = og_image(
        "Portfolify AI",
        "Your portfolio, built by AI",
        "Turn your resume into a polished, editable portfolio in minutes. No code, no blank page.",
        "#e9a93f",
    )
    _og_cache["__home__"] = (now, png)
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/og/{slug}.png")
def og_for(slug: str):
    valid_slug(slug)
    now = time.time()
    cached = _og_cache.get(slug)
    if cached and now - cached[0] < 3600:
        return Response(cached[1], media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})
    try:
        record = load_published(slug)
    except HTTPException:
        raise HTTPException(status_code=404, detail="Portfolio not found.")
    if not record.get("published"):
        raise HTTPException(status_code=410, detail="This portfolio is unpublished.")
    data = record["data"] or {}
    profile = data.get("profile", {}) or {}
    accent = (data.get("design", {}) or {}).get("accent") or "#e9a93f"
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", accent or ""):
        accent = "#e9a93f"
    png = og_image(
        profile.get("name") or "Portfolio",
        profile.get("title") or "",
        (profile.get("intro") or profile.get("about") or "A portfolio built with Portfolify AI.")[:140],
        accent,
    )
    _og_cache[slug] = (now, png)
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


# ----------------------------------------------------------------------------
# Workspace backups — a sync code instead of accounts (no email needed)
# ----------------------------------------------------------------------------
BACKUP_CODE_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
MAX_BACKUP_BYTES = 4_000_000


class BackupPayload(BaseModel):
    code: str | None = None
    data: dict


class PdfPayload(BaseModel):
    data: dict = Field(default_factory=dict)


THEME_ACCENTS = {
    "minimal-dark": "#e9a93f", "minimal-light": "#b4552d", "creative-dev": "#c8c620",
    "corporate": "#b8863b", "modern-glass": "#8f7cf6",
}


def _pdf_text(value: Any, limit: int = 4000) -> str:
    return clean_str(value, limit).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


@app.post("/api/export/pdf")
def export_pdf(payload: PdfPayload):
    """Render the portfolio as a real, downloadable one-to-three page PDF résumé."""
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import mm
        from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer
    except ImportError:  # pragma: no cover - dependency missing
        raise HTTPException(status_code=503, detail="PDF export is unavailable on this server.")

    d = payload.data or {}
    if not isinstance(d, dict):
        raise HTTPException(status_code=400, detail="Send a portfolio object as {data: {...}}.")
    prof = d.get("profile") or {}
    name = _pdf_text(prof.get("name"), 120) or "Your Name"
    title = _pdf_text(prof.get("title"), 160)
    design = d.get("design") or {}
    accent_hex = _pdf_text(design.get("accent"), 9) if design.get("accent") else THEME_ACCENTS.get(str(d.get("theme")), "#b8863b")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", accent_hex):
        accent_hex = "#b8863b"
    accent = colors.HexColor(accent_hex)
    ink = colors.HexColor("#1c1b19")
    muted = colors.HexColor("#5f5b54")
    line = colors.HexColor("#d8d2c6")

    base = ParagraphStyle("base", fontName="Helvetica", fontSize=9.5, leading=14, textColor=ink)
    small = ParagraphStyle("small", parent=base, fontSize=8.5, leading=12, textColor=muted)
    h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=25, leading=28, textColor=ink, spaceAfter=2)
    h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=accent, spaceBefore=2)
    item = ParagraphStyle("item", parent=base, fontName="Helvetica-Bold", fontSize=10.5, leading=13)
    body = ParagraphStyle("body", parent=base, spaceAfter=4)

    story: list[Any] = [Paragraph(name, h1)]
    if title:
        story.append(Paragraph(title, ParagraphStyle("t", parent=base, fontSize=11.5, leading=15, textColor=accent)))
    meta = [v for v in [prof.get("email"), prof.get("phone"), prof.get("location")] if v]
    link_bits = [str(l.get("label")) for l in (prof.get("links") or []) if isinstance(l, dict) and l.get("label")]
    if meta or link_bits:
        story.append(Spacer(1, 4))
        story.append(Paragraph("  ·  ".join(_pdf_text(v, 200) for v in meta + link_bits), small))
    story.append(Spacer(1, 8))
    story.append(HRFlowable(width="100%", thickness=1, color=line, spaceAfter=10))

    def section(label: str) -> None:
        story.append(Spacer(1, 6))
        story.append(Paragraph(label.upper(), h2))
        story.append(HRFlowable(width="100%", thickness=0.6, color=line, spaceBefore=2, spaceAfter=7))

    def bullets(items: list[str]) -> None:
        for b in items:
            if b:
                story.append(Paragraph(f"• {_pdf_text(b, 600)}", body))

    def paragraphs(text: str) -> None:
        for para in re.split(r"\n\s*\n|\n", _pdf_text(text, 4000)):
            if para.strip():
                story.append(Paragraph(para.strip(), body))

    if prof.get("about") or prof.get("intro"):
        section("Profile")
        paragraphs(prof.get("about") or prof.get("intro"))

    skills = [s for s in (d.get("skills") or []) if isinstance(s, dict) and s.get("name")]
    if skills:
        section("Skills")
        story.append(Paragraph("  ·  ".join(_pdf_text(s.get("name"), 80) for s in skills), body))

    projects = [x for x in (d.get("projects") or []) if isinstance(x, dict) and x.get("name")]
    if projects:
        section("Projects")
        for pr in projects:
            story.append(Paragraph(_pdf_text(pr.get("name"), 160), item))
            sub = "  ·  ".join(_pdf_text(v, 80) for v in [pr.get("role"), pr.get("year")] if v)
            if pr.get("url"):
                sub = (sub + "  ·  " if sub else "") + _pdf_text(pr.get("url"), 200)
            if sub:
                story.append(Paragraph(sub, small))
            if pr.get("description"):
                story.append(Paragraph(_pdf_text(pr.get("description"), 900), body))
            if pr.get("tech"):
                tech = pr.get("tech")
                story.append(Paragraph("Tech: " + _pdf_text(", ".join(tech) if isinstance(tech, list) else tech, 200), small))
            story.append(Spacer(1, 4))

    experience = [x for x in (d.get("experience") or []) if isinstance(x, dict)]
    if experience:
        section("Experience")
        for ex in experience:
            role = _pdf_text(ex.get("role"), 160) or "Role"
            company = _pdf_text(ex.get("company"), 160)
            story.append(Paragraph(f"{role}{' — ' + company if company else ''}", item))
            when = " – ".join(_pdf_text(v, 40) for v in [ex.get("start"), ex.get("end")] if v)
            if when:
                story.append(Paragraph(when, small))
            if ex.get("description"):
                story.append(Paragraph(_pdf_text(ex.get("description"), 900), body))
            story.append(Spacer(1, 4))

    education = [x for x in (d.get("education") or []) if isinstance(x, dict)]
    if education:
        section("Education")
        for ed in education:
            story.append(Paragraph(_pdf_text(ed.get("degree") or ed.get("school"), 200), item))
            bits = [v for v in [ed.get("school") if ed.get("degree") else "", ed.get("year"), ed.get("grade")] if v]
            if bits:
                story.append(Paragraph("  ·  ".join(_pdf_text(v, 120) for v in bits), small))
            story.append(Spacer(1, 3))

    certs = [x for x in (d.get("certifications") or []) if isinstance(x, dict) and (x.get("name") or x.get("title"))]
    if certs:
        section("Certifications")
        bullets([f"{c.get('name') or c.get('title')}{' — ' + str(c.get('issuer')) if c.get('issuer') else ''}{' (' + str(c.get('year')) + ')' if c.get('year') else ''}" for c in certs])

    awards = [x for x in (d.get("achievements") or []) if isinstance(x, dict) and (x.get("title") or x.get("name"))]
    if awards:
        section("Achievements")
        bullets([f"{a.get('title') or a.get('name')}{' — ' + str(a.get('description')) if a.get('description') else ''}" for a in awards])

    publications = [x for x in (d.get("publications") or []) if isinstance(x, dict) and x.get("title")]
    if publications:
        section("Publications")
        for pub in publications:
            story.append(Paragraph(_pdf_text(pub.get("title"), 240), item))
            meta_line = "  ·  ".join(_pdf_text(v, 160) for v in [pub.get("authors"), pub.get("venue"), pub.get("year")] if v)
            if meta_line:
                story.append(Paragraph(meta_line, small))
            if pub.get("description"):
                story.append(Paragraph(_pdf_text(pub.get("description"), 700), body))
            story.append(Spacer(1, 3))

    research = [x for x in (d.get("research") or []) if isinstance(x, dict) and (x.get("title") or x.get("description"))]
    if research:
        section("Research")
        for row in research:
            story.append(Paragraph(_pdf_text(row.get("title") or row.get("area"), 200) or "Research", item))
            meta_line = "  ·  ".join(_pdf_text(v, 120) for v in [row.get("area") if row.get("title") else "", row.get("year")] if v)
            if meta_line:
                story.append(Paragraph(meta_line, small))
            if row.get("description"):
                story.append(Paragraph(_pdf_text(row.get("description"), 900), body))
            story.append(Spacer(1, 3))

    leadership = [x for x in (d.get("leadership") or []) if isinstance(x, dict) and (x.get("role") or x.get("organization"))]
    if leadership:
        section("Leadership")
        for row in leadership:
            label = " — ".join(_pdf_text(v, 120) for v in [row.get("role"), row.get("organization")] if v)
            story.append(Paragraph(label, item))
            when = " – ".join(_pdf_text(v, 40) for v in [row.get("start"), row.get("end")] if v)
            if when:
                story.append(Paragraph(when, small))
            if row.get("description"):
                story.append(Paragraph(_pdf_text(row.get("description"), 800), body))
            story.append(Spacer(1, 3))

    activities = [x for x in (d.get("extracurricular") or []) if isinstance(x, dict) and (x.get("title") or x.get("detail"))]
    if activities:
        section("Activities")
        bullets([f"{a.get('title') or 'Activity'}{' — ' + str(a.get('detail')) if a.get('detail') else ''}{' (' + str(a.get('year')) + ')' if a.get('year') else ''}" for a in activities])

    buf = io.BytesIO()

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(muted)
        canvas.drawString(18 * mm, 10 * mm, "Generated with Portfolify AI")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {canvas.getPageNumber()}")
        canvas.restoreState()

    doc = SimpleDocTemplate(
        buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
        topMargin=16 * mm, bottomMargin=18 * mm,
        title=f"{name} — Résumé", author=name, creator="Portfolify AI",
    )
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    pdf = buf.getvalue()
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "resume"
    return Response(
        content=pdf, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}-resume.pdf"', "Cache-Control": "no-store"},
    )


@app.post("/api/backup")
def save_backup(request: Request, payload: BackupPayload) -> dict:
    rate_limit(request, "backup", limit=12)
    blob = json.dumps(payload.data)
    if len(blob.encode("utf-8")) > MAX_BACKUP_BYTES:
        raise HTTPException(status_code=413, detail="This workspace is too large to back up (over 4 MB).")
    code = (payload.code or "").strip()
    if not code:
        code = secrets.token_urlsafe(9)
    elif not BACKUP_CODE_RE.match(code):
        raise HTTPException(status_code=422, detail="That sync code is not valid.")
    try:
        record = store.save_backup(code, payload.data)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Backup storage is unavailable right now.") from exc
    return record


class BackupRotatePayload(BaseModel):
    code: str
@app.post("/api/backup/rotate")
def rotate_backup(request: Request, payload: BackupRotatePayload) -> dict:
    rate_limit(request, "backup", limit=12)
    code = (payload.code or "").strip()
    if not BACKUP_CODE_RE.match(code):
        raise HTTPException(status_code=422, detail="That sync code is not valid.")
    new_code = secrets.token_urlsafe(9)
    try:
        record = store.rotate_backup(code, new_code)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Backup storage is unavailable right now.") from exc
    if not record:
        raise HTTPException(status_code=404, detail="No backup matches that sync code.")
    return record
@app.get("/api/backup/{code}")
def get_backup(request: Request, code: str) -> dict:
    rate_limit(request, "backup", limit=30)
    if not BACKUP_CODE_RE.match(code):
        raise HTTPException(status_code=422, detail="That sync code is not valid.")
    try:
        record = store.get_backup(code)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Backup storage is unavailable right now.") from exc
    if not record:
        raise HTTPException(status_code=404, detail="No backup matches that sync code.")
    return record


@app.delete("/api/backup/{code}")
def delete_backup(request: Request, code: str) -> dict:
    rate_limit(request, "backup", limit=10)
    if not BACKUP_CODE_RE.match(code):
        raise HTTPException(status_code=422, detail="That sync code is not valid.")
    try:
        store.delete_backup(code)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Backup storage is unavailable right now.") from exc
    return {"ok": True}


# ----------------------------------------------------------------------------
# Crawler files
# ----------------------------------------------------------------------------
# ----------------------------------------------------------------------------
# Portfolio score, job matching, badge and QR share kit
# ----------------------------------------------------------------------------
@app.post("/api/score")
def portfolio_score(request: Request, payload: dict) -> dict:
    """Deterministic quality score for the portfolio currently open in the studio."""
    rate_limit(request, "score", limit=60)
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        raise HTTPException(status_code=422, detail="Send the portfolio data as {data: {...}}.")
    return scoring.score_portfolio(data)


@app.post("/api/match")
def job_match(request: Request, payload: dict) -> dict:
    """Compare a pasted job posting against the portfolio and explain the gap."""
    rate_limit(request, "match", limit=30)
    description = payload.get("description") if isinstance(payload, dict) else None
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(description, str) or len(description.strip()) < 20:
        raise HTTPException(status_code=422, detail="Paste at least a couple of lines from the job posting.")
    if not isinstance(data, dict):
        raise HTTPException(status_code=422, detail="Send the portfolio data as {data: {...}}.")
    return scoring.match_job(description, data)


@app.get("/api/badge/{slug}.svg", include_in_schema=False)
def score_badge(slug: str):
    """Live, embeddable score badge for a published portfolio."""
    record = load_published(slug)
    if not record.get("published"):
        raise HTTPException(status_code=404, detail="This portfolio has not been published.")
    result = scoring.score_portfolio(record.get("data") or {})
    return Response(
        scoring.badge_svg(result["total"]),
        media_type="image/svg+xml",
        headers={"Cache-Control": "public, max-age=300"},
    )


@app.get("/api/qr/{slug}.png", include_in_schema=False)
def share_qr(slug: str, request: Request):
    """QR code for the live link, so the portfolio can leave the browser."""
    record = load_published(slug)
    if not record.get("published"):
        raise HTTPException(status_code=404, detail="This portfolio has not been published.")
    try:
        import segno
    except ImportError as exc:  # pragma: no cover
        raise HTTPException(status_code=503, detail="QR generation is unavailable on this server.") from exc
    url = f"{public_base(request).rstrip('/')}/p/{slug}"
    buf = io.BytesIO()
    segno.make(url, error="m").save(buf, kind="png", scale=8, border=2, dark="#12121a", light="#ffffff")
    return Response(buf.getvalue(), media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


# ----------------------------------------------------------------------------
# Brand icons and web manifest (served from the server so they survive any
# frontend build quirk; browsers request /favicon.ico on their own)
# ----------------------------------------------------------------------------
BRAND_DIR = Path(__file__).resolve().parent / "static" / "brand"
BRAND_FILES = {
    "favicon.ico": "image/x-icon",
    "favicon.png": "image/png",
    "apple-touch-icon.png": "image/png",
    "icon-192.png": "image/png",
    "icon-512.png": "image/png",
    "manifest.webmanifest": "application/manifest+json",
}


def _brand_response(name: str):
    path = BRAND_DIR / name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Not Found")
    return FileResponse(path, media_type=BRAND_FILES[name], headers={"Cache-Control": "public, max-age=86400"})


def _brand_route(name: str):
    def handler():
        return _brand_response(name)

    handler.__name__ = f"brand_{name.replace('.', '_')}"
    return handler


# One exact route per file: a bare /{name} route would shadow /app.js and the
# rest of the single-segment static files.
for _brand_name in BRAND_FILES:
    app.get(f"/{_brand_name}", include_in_schema=False)(_brand_route(_brand_name))


# ----------------------------------------------------------------------------
# Route manifest (served for platform tooling)
# ----------------------------------------------------------------------------
@app.get("/manus-routes.json", include_in_schema=False)
def routes_manifest():
    path = ROOT / "manus-routes.json"
    if path.exists():
        return JSONResponse(json.loads(path.read_text("utf-8")))
    return JSONResponse({"routes": [{"path": "/", "title": "Portfolify AI"}]})


# ----------------------------------------------------------------------------
# Static app
# ----------------------------------------------------------------------------
INSP_DIR = ROOT / "server" / "static" / "inspiration"
if INSP_DIR.exists():
    app.mount("/inspiration", StaticFiles(directory=str(INSP_DIR)), name="inspiration")

if DIST.exists():
    DIST_RESOLVED = DIST.resolve()

    # SPA fallback: client-side routes (/app/dashboard, /app/editor/...) must
    # return index.html on a hard refresh or direct link, otherwise users get a
    # raw 404. Real files are still served directly; unknown asset paths 404.
    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str, request: Request):
        if full_path.startswith(("api/", "inspiration/")):
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (DIST / full_path).resolve()
        if full_path and str(candidate).startswith(str(DIST_RESOLVED)) and candidate.is_file():
            return FileResponse(candidate)
        if full_path and "." in full_path.rsplit("/", 1)[-1]:
            raise HTTPException(status_code=404, detail="Not Found")
        # Client routes live in the hash (#/app/create), so a typed path such
        # as /app/create must be forwarded to the hash equivalent instead of
        # silently rendering the landing page.
        if full_path in ("app", "preview") or full_path.startswith(("app/", "preview/")):
            query = request.url.query
            target = f"/#/{full_path}" + (f"?{query}" if query else "")
            return RedirectResponse(target, status_code=307)
        # Unknown path: a genuine 404 (not a catch-all that pretends to work).
        if full_path:
            page = (
                "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
                "<meta name=\"robots\" content=\"noindex\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
                "<title>Page not found — Portfolify AI</title>"
                "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;"
                "background:#0e0e10;color:#f4f4f5}main{text-align:center;padding:32px}h1{font-size:44px;margin:8px 0 12px}"
                "p{color:#a1a1aa;margin:0 0 24px}a{display:inline-block;margin:0 6px;padding:10px 18px;border-radius:999px;"
                "background:#f4f4f5;color:#0e0e10;text-decoration:none;font-weight:600}a.ghost{background:transparent;color:#f4f4f5;"
                "border:1px solid #3f3f46}</style></head><body><main><span style=\"letter-spacing:.2em;color:#a1a1aa\">404</span>"
                "<h1>This page moved on.</h1><p>The address you opened doesn't exist in this build.</p>"
                "<a href=\"/\">Back to the site</a><a class=\"ghost\" href=\"/#/app/overview\">Open workspace</a></main></body></html>"
            )
            return HTMLResponse(page, status_code=404, headers={"Cache-Control": "no-store"})
        index = (DIST / "index.html").read_text("utf-8")
        base = seo_base(request)
        is_public_home = full_path in ("", "index.html")
        extra = []
        if is_public_home:
            extra = [
                f'<link rel="canonical" href="{base}/">',
                '<meta property="og:type" content="website">',
                '<meta property="og:site_name" content="Portfolify AI">',
                f'<meta property="og:url" content="{base}/">',
                '<meta property="og:title" content="Portfolify AI — Your portfolio, built by AI">',
                '<meta property="og:description" content="Turn your resume, experience and ideas into a polished, editable professional portfolio in minutes.">',
                f'<meta property="og:image" content="{base}/api/og-home.png">',
                '<meta name="twitter:card" content="summary_large_image">',
                '<meta name="twitter:title" content="Portfolify AI — Your portfolio, built by AI">',
                '<meta name="twitter:description" content="Turn your resume into a polished, editable portfolio in minutes.">',
                f'<meta name="twitter:image" content="{base}/api/og-home.png">',
            ]
        else:
            extra = ['<meta name="robots" content="noindex,nofollow">']
        if GOOGLE_SITE_VERIFICATION:
            extra.append(f'<meta name="google-site-verification" content="{GOOGLE_SITE_VERIFICATION}">')
        index = index.replace("</head>", "\n".join(extra) + "\n</head>")
        headers = {"Cache-Control": "no-cache, must-revalidate"}
        if not is_public_home:
            headers["X-Robots-Tag"] = "noindex, nofollow"
        return HTMLResponse(index, headers=headers)

    app.mount("/", StaticFiles(directory=str(DIST), html=True), name="app")
else:  # pragma: no cover
    @app.get("/")
    def missing_build():
        return JSONResponse({"detail": "Frontend build not found. Run `node build.mjs`."}, status_code=503)
