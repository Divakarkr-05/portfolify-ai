"""Portfolio quality scoring and job-description matching.

Both features are deterministic: no model call, no invented facts. They read
only what the user actually wrote, so the numbers are reproducible and can be
embedded on a public badge without leaking personal content.
"""
from __future__ import annotations

import re
from typing import Any

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")

GRADES = [(90, "A+"), (80, "A"), (70, "B"), (55, "C"), (0, "D")]


def _text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _items(value: Any) -> list[dict]:
    return [x for x in value if isinstance(x, dict)] if isinstance(value, list) else []


def _grade(total: int) -> str:
    for floor, label in GRADES:
        if total >= floor:
            return label
    return "D"


def _check(label: str, ok: bool, points: int, fix: str, target: str) -> dict:
    return {"label": label, "ok": bool(ok), "points": points if ok else 0, "max": points, "fix": fix, "target": target}


def score_portfolio(data: Any) -> dict:
    """Return a 0-100 score with per-category checks and prioritised fixes."""
    data = data if isinstance(data, dict) else {}
    profile = data.get("profile") if isinstance(data.get("profile"), dict) else {}
    projects = _items(data.get("projects"))
    experience = _items(data.get("experience"))
    skills = _items(data.get("skills"))
    certs = _items(data.get("certifications"))
    awards = _items(data.get("achievements"))
    education = _items(data.get("education"))
    sections = _items(data.get("sections"))
    links = _items(profile.get("links")) if isinstance(profile.get("links"), list) else []

    title = _text(profile.get("title"))
    intro = _text(profile.get("intro"))
    about = _text(profile.get("about"))
    email = _text(profile.get("email"))
    avatar = _text(profile.get("avatar"))
    location = _text(profile.get("location"))

    rich_projects = [
        p for p in projects
        if len(_text(p.get("description"))) >= 90 and (p.get("tech") or _text(p.get("link")))
    ]
    rich_experience = [e for e in experience if len(_text(e.get("description"))) >= 60]
    visible_sections = [s for s in sections if s.get("visible", True)]

    story = [
        _check("Headline is 15-90 characters", 15 <= len(title) <= 90, 8, "Write a specific headline, e.g. “Frontend engineer · React & design systems”.", "Profile"),
        _check("One-line intro is 60-200 characters", 60 <= len(intro) <= 200, 7, "Add a one-line intro that says what you do and for whom.", "Profile"),
        _check("About section is at least 280 characters", len(about) >= 280, 10, "Expand the About section with what you have shipped, measured results and what you are exploring.", "About"),
    ]
    proof = [
        _check("At least two projects", len(projects) >= 2, 8, "Add a second project — depth reads as proof, not padding.", "Projects"),
        _check("Two projects with a detailed description", len(rich_projects) >= 2, 8, "Give each project a 90+ character description with the problem, your role and the outcome.", "Projects"),
        _check("Projects list a stack or link", any(p.get("tech") or _text(p.get("link")) for p in projects), 6, "Tag each project with its stack and a live or repository link.", "Projects"),
        _check("Experience has a real description", len(rich_experience) >= 1, 8, "Describe one role in 60+ characters: scope, what you built, and the result.", "Experience"),
    ]
    credentials = [
        _check("At least eight skills", len(skills) >= 8, 6, "List at least eight skills grouped by category.", "Skills"),
        _check("At least one certification", len(certs) >= 1, 5, "Add a certification with issuer and year, or remove the section.", "Certifications"),
        _check("At least one achievement", len(awards) >= 1, 4, "Add an award, ranking or shipped milestone.", "Achievements"),
    ]
    contact = [
        _check("A valid contact email", bool(EMAIL_RE.match(email)), 6, "Add a professional email address visitors can actually reach.", "Contact"),
        _check("A profile photo", bool(avatar), 4, "Upload a clear headshot — pages with a face convert noticeably better.", "Profile"),
        _check("Location and at least one link", bool(location) and len(links) >= 1, 5, "Add your city and one link (GitHub, LinkedIn or Dribbble).", "Profile"),
    ]
    structure = [
        _check("Six or more visible sections", len(visible_sections) >= 6, 6, "Turn on the sections you have content for — a scannable page beats a long one.", "Sections"),
        _check("Contact section is visible", any(s.get("type") == "contact" and s.get("visible", True) for s in sections), 4, "Show the contact section so the page ends with a clear next step.", "Sections"),
        _check("Education is present", len(education) >= 1, 5, "Add your degree or programme — recruiters scan for it first.", "Education"),
    ]

    categories = [
        {"id": "story", "label": "Story & clarity", "checks": story},
        {"id": "proof", "label": "Proof of work", "checks": proof},
        {"id": "credentials", "label": "Credentials", "checks": credentials},
        {"id": "contact", "label": "Contact & identity", "checks": contact},
        {"id": "structure", "label": "Structure", "checks": structure},
    ]
    total = 0
    fixes: list[dict] = []
    for cat in categories:
        cat["score"] = sum(c["points"] for c in cat["checks"])
        cat["max"] = sum(c["max"] for c in cat["checks"])
        total += cat["score"]
        for c in cat["checks"]:
            if not c["ok"]:
                fixes.append({"points": c["max"], "text": c["fix"], "target": c["target"], "category": cat["label"]})

    fixes.sort(key=lambda f: -f["points"])
    total = max(0, min(100, total))
    return {
        "total": total,
        "grade": _grade(total),
        "categories": categories,
        "fixes": fixes[:5],
        "stats": {
            "projects": len(projects),
            "experience": len(experience),
            "skills": len(skills),
            "certifications": len(certs),
            "visibleSections": len(visible_sections),
        },
    }


# ---------------------------------------------------------------------------
# Job-description matching
# ---------------------------------------------------------------------------
# Weighted vocabulary of terms that show up in real postings. Matching is
# case-insensitive on word boundaries; multi-word terms win over single words.
TERMS: dict[str, list[str]] = {
    "languages": ["python", "javascript", "typescript", "java", "c++", "c#", "go", "golang", "rust", "kotlin", "swift", "php", "ruby", "scala", "sql", "bash", "html", "css", "dart", "r"],
    "frontend": ["react", "next.js", "nextjs", "vue", "nuxt", "angular", "svelte", "redux", "tailwind", "sass", "vite", "webpack", "jest", "storybook", "accessibility", "responsive design", "web performance"],
    "backend": ["node.js", "nodejs", "express", "fastapi", "django", "flask", "spring boot", "rails", "graphql", "rest api", "grpc", "microservices", "websockets", "celery"],
    "data": ["postgresql", "mysql", "mongodb", "redis", "elasticsearch", "kafka", "spark", "airflow", "dbt", "snowflake", "bigquery", "etl", "data pipelines", "pandas", "numpy"],
    "ml": ["machine learning", "deep learning", "pytorch", "tensorflow", "scikit-learn", "nlp", "computer vision", "llm", "rag", "transformers", "mlops", "recommender systems"],
    "cloud": ["aws", "azure", "gcp", "docker", "kubernetes", "terraform", "ci/cd", "github actions", "jenkins", "linux", "serverless", "cloudflare"],
    "product": ["figma", "user research", "design systems", "prototyping", "wireframes", "ux", "ui design", "product strategy", "roadmap", "a/b testing", "analytics", "stakeholder management", "agile", "scrum"],
    "soft": ["leadership", "communication", "mentoring", "collaboration", "ownership", "problem solving", "written communication"],
}
ALL_TERMS = {t: group for group, terms in TERMS.items() for t in terms}
TERM_RE = {t: re.compile(r"(?<![\w+#.])" + re.escape(t) + r"(?![\w+#])", re.I) for t in ALL_TERMS}

STOP = set("""a an the and or but if then else for to of in on at by with from as is are was were be been being this that these those it its your you our we they their his her i my me we us who what which when where why how all any both each few more most other some such no nor not only own same so than too very can will just don should now also into over under about above after again against between during before below up down out off further once here there when where while because both each from" role team work experience years year strong good great ability skills plus preferred required requirements responsibilities qualifications company job candidate applicants equal opportunity benefits salary apply position full time senior junior lead principal staff mid remote hybrid onsite contract intern graduate entry intern""".split())
WORD_RE = re.compile(r"[A-Za-z][A-Za-z+#.\-]{1,24}")
CAP_RE = re.compile(r"\b[A-Z][A-Za-z+#.\-]{2,20}\b")


def _corpus(data: dict) -> str:
    parts: list[str] = []
    profile = data.get("profile") if isinstance(data.get("profile"), dict) else {}
    parts += [str(profile.get(k) or "") for k in ("name", "title", "intro", "about", "location")]
    for s in _items(data.get("skills")):
        parts.append(str(s.get("name") or ""))
    for key in ("projects", "experience", "education", "certifications", "achievements", "custom"):
        for item in _items(data.get(key)):
            parts += [str(item.get(k) or "") for k in ("name", "tagline", "role", "company", "description", "issuer", "title")]
            tech = item.get("tech")
            if isinstance(tech, list):
                parts += [str(t) for t in tech]
    return " \n ".join(parts)


def match_job(description: str, data: Any) -> dict:
    """Compare a job posting against the portfolio and explain the gap."""
    data = data if isinstance(data, dict) else {}
    text = description if isinstance(description, str) else ""
    text = text[:20000]
    corpus = _corpus(data)
    found_in_jd: dict[str, int] = {}
    for term, rx in TERM_RE.items():
        n = len(rx.findall(text))
        if n:
            found_in_jd[term] = n

    # Job titles and technologies often appear capitalised and outside the
    # vocabulary ("Snowflake", "Figma"); add them as lower-priority signals.
    for token in CAP_RE.findall(text):
        low = token.lower().strip(".")
        if len(low) >= 3 and low not in STOP and low not in found_in_jd and low not in ALL_TERMS:
            found_in_jd.setdefault(low, 1)
            TERM_RE.setdefault(low, re.compile(r"(?<![\w+#.])" + re.escape(low) + r"(?![\w+#])", re.I))

    if not found_in_jd:
        return {
            "score": 0, "matched": [], "missing": [], "suggestions": [],
            "message": "No recognisable skills or tools found — paste the responsibilities and requirements section of the posting.",
            "title": _guess_title(text),
        }

    matched, missing = [], []
    got = lost = 0
    for term, weight in sorted(found_in_jd.items(), key=lambda kv: (-kv[1], kv[0])):
        hit = bool(TERM_RE[term].search(corpus))
        entry = {"term": term, "weight": weight, "group": ALL_TERMS.get(term, "mentioned")}
        if hit:
            matched.append(entry)
            got += weight
        else:
            missing.append(entry)
            lost += weight

    # A matched term inside the headline counts double: that is the line a
    # recruiter actually reads first.
    profile = data.get("profile") if isinstance(data.get("profile"), dict) else {}
    headline = f"{profile.get('title') or ''} {profile.get('intro') or ''}".lower()
    bonus = min(0.05, 0.01 * sum(1 for m in matched if m["term"] in headline))
    denom = got + lost
    raw = (got / denom + bonus) if denom else 0
    score = 100 if not missing else min(99, round(100 * raw))
    score = max(0, score)

    suggestions = []
    for m in missing[:4]:
        if m["group"] == "languages":
            suggestions.append(f"Add “{m['term'].title()}” to Skills if you have used it — the posting names it.")
        elif m["group"] == "soft":
            suggestions.append(f"Show “{m['term']}” with evidence in a project or role bullet, not as a claim.")
        else:
            suggestions.append(f"Work “{m['term']}” into a project description or your About section — it is a named requirement.")
    title = _guess_title(text)
    if title and title.lower() not in headline:
        suggestions.insert(0, f"Mirror their title in your headline, e.g. “{title}” — exact wording helps keyword screens.")

    return {
        "score": score,
        "grade": _grade(score),
        "matched": matched[:30],
        "missing": missing[:30],
        "suggestions": suggestions[:5],
        "title": title,
        "message": "" if missing else "Strong overlap — this portfolio covers every named requirement.",
    }


def _guess_title(text: str) -> str:
    m = re.search(r"(?:job title|position|role)\s*[:\-]\s*([^\n]{3,70})", text, re.I)
    if m:
        return m.group(1).strip(" .;")
    first = text.strip().split("\n")[0].strip()
    if 3 <= len(first) <= 70 and len(first.split()) <= 9:
        return first
    return ""


def badge_svg(score: int, label: str = "portfolio score") -> str:
    """A compact shields-style badge, safe to embed anywhere."""
    score = max(0, min(100, int(score)))
    color = "#3fb950" if score >= 85 else "#d29922" if score >= 70 else "#f85149"
    value = f"{score}/100"
    label_w = 7 + len(label) * 7
    value_w = 18 + len(value) * 8
    total = label_w + value_w
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{total}" height="28" role="img" aria-label="{label}: {value}">
<title>{label}: {value}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="{total}" height="28" rx="6" fill="#fff"/></clipPath>
<g clip-path="url(#r)">
<rect width="{label_w}" height="28" fill="#2b2b33"/>
<rect x="{label_w}" width="{value_w}" height="28" fill="{color}"/>
<rect width="{total}" height="28" fill="url(#s)"/>
</g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
<text x="{label_w / 2:.0f}" y="19" fill="#010101" fill-opacity=".3">{label}</text>
<text x="{label_w / 2:.0f}" y="18">{label}</text>
<text x="{label_w + value_w / 2:.0f}" y="19" fill="#010101" fill-opacity=".3">{value}</text>
<text x="{label_w + value_w / 2:.0f}" y="18">{value}</text>
</g>
</svg>"""
