"""Content blueprint: decide WHAT appears, independently of any design.

The reference website or template decides presentation. This module decides
which sections a particular resume actually supports, in what order, based on
the person's discipline and seniority. It never creates entries: it only
selects and orders sections that already contain content.
"""
from __future__ import annotations

import re
from typing import Any

SECTION_ORDER = [
    "about", "skills", "projects", "experience", "education", "certifications",
    "achievements", "publications", "research", "leadership", "extracurricular", "contact",
]

LABELS = {
    "about": "About", "skills": "Skills", "projects": "Projects", "experience": "Experience",
    "education": "Education", "certifications": "Certifications", "achievements": "Achievements",
    "publications": "Publications", "research": "Research", "leadership": "Leadership",
    "extracurricular": "Activities", "contact": "Contact",
}

PROFILE_TYPES = {
    "designer": r"\b(ui/?ux|ux|ui|product design|visual design|interaction design|graphic design|designer|figma|design systems?)\b",
    "data": r"\b(data scien\w*|machine learning|ml engineer|data analyst|analytics|data engineer|pytorch|tensorflow|scikit-learn|statistic\w*)\b",
    "research": r"\b(researcher|research scientist|ph\.?d|postdoc|research assistant|publications?|journals?|thesis)\b",
    "security": r"\b(cyber\s*security|information security|infosec|security analyst|security engineer|penetration test\w*|soc analyst|cissp|compTIA security)\b",
    "product": r"\b(product manager|product owner|product lead|roadmap|product strategy)\b",
    "marketing": r"\b(marketing|digital marketing|seo|content strateg\w*|social media|brand manager|campaigns?|growth)\b",
    "healthcare": r"\b(nurse|nursing|clinical|healthcare|health care|physician|medical|pharmac\w*|dentist|therapist|patient care|hospital)\b",
    "education": r"\b(teacher|teaching|educator|lecturer|professor|curriculum|school|classroom|tutor)\b",
    "engineering": r"\b(mechanical|civil|electrical|electronics|manufacturing|structural|industrial|aerospace|automotive|robotics)\b",
    "finance": r"\b(accountant|accounting|finance|financial analyst|audit\w*|taxation|chartered accountant|cpa|cfa)\b",
    "creative": r"\b(photograph\w*|filmmak\w*|videograph\w*|illustrat\w*|artist|creative director|copywriter|writer|content creator|storyteller)\b",
    "business": r"\b(business analyst|consultant|consulting|operations|finance|accounting|strategy|sales)\b",
    "software": r"\b(software|developer|engineer|programmer|full[- ]?stack|frontend|backend|web|devops|cloud|sre)\b",
}

ORDERS = {
    "fresher": ["about", "skills", "projects", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "research", "contact"],
    "designer": ["about", "projects", "experience", "skills", "achievements", "education", "certifications", "publications", "research", "leadership", "extracurricular", "contact"],
    "data": ["about", "skills", "projects", "research", "publications", "experience", "education", "achievements", "certifications", "leadership", "extracurricular", "contact"],
    "research": ["about", "research", "publications", "projects", "skills", "experience", "education", "achievements", "certifications", "leadership", "extracurricular", "contact"],
    "security": ["about", "skills", "experience", "projects", "certifications", "education", "achievements", "publications", "research", "leadership", "extracurricular", "contact"],
    "product": ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "publications", "research", "contact"],
    "marketing": ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "publications", "contact"],
    "business": ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "contact"],
    "software": ["about", "experience", "skills", "projects", "achievements", "publications", "research", "certifications", "education", "leadership", "extracurricular", "contact"],
    "healthcare": ["about", "experience", "skills", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "research", "contact"],
    "education": ["about", "experience", "skills", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "contact"],
    "engineering": ["about", "skills", "projects", "experience", "education", "certifications", "achievements", "leadership", "publications", "contact"],
    "finance": ["about", "experience", "skills", "certifications", "education", "achievements", "projects", "leadership", "contact"],
    "creative": ["about", "projects", "experience", "skills", "achievements", "education", "certifications", "publications", "contact"],
    "professional": ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "extracurricular", "contact"],
}

TYPE_LABELS = {"designer": "Designer", "data": "Data & ML", "research": "Researcher", "security": "Cybersecurity", "product": "Product", "marketing": "Marketing", "business": "Business", "software": "Software", "healthcare": "Healthcare", "education": "Education", "engineering": "Engineering", "finance": "Finance", "creative": "Creative", "professional": "Professional"}


def _text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return " ".join(_text(v) for v in value)
    if isinstance(value, dict):
        return " ".join(_text(v) for v in value.values())
    return ""


def _items(portfolio: dict, key: str) -> list:
    value = portfolio.get(key)
    return value if isinstance(value, list) else []


def has_content(portfolio: dict, section: str) -> bool:
    profile = portfolio.get("profile") or {}
    if section == "about":
        return bool(_text(profile.get("about")).strip() or _text(profile.get("intro")).strip())
    if section == "contact":
        return bool(_text(profile.get("email")).strip() or _text(profile.get("phone")).strip() or _text(profile.get("location")).strip() or _items(portfolio, "links") or _items(profile, "links"))
    if section == "skills":
        return bool(_items(portfolio, "skills"))
    return bool(_items(portfolio, section))


def classify_profile(portfolio: dict) -> tuple[str, str, list[str]]:
    """Return (discipline, seniority, evidence). Discipline is inferred only
    from words the candidate actually wrote."""
    profile = portfolio.get("profile") or {}
    text = _text(profile.get("title")) + " " + _text(profile.get("about")) + " " + _text(portfolio.get("skills"))
    text += " " + " ".join(_text(p.get("name")) + " " + _text(p.get("description")) for p in _items(portfolio, "projects"))
    text += " " + " ".join(_text(e.get("role")) + " " + _text(e.get("description")) for e in _items(portfolio, "experience"))
    lower = text.lower()
    evidence: list[str] = []
    discipline = "professional"
    title = _text(profile.get("title")).lower()
    # The professional title is the strongest signal. "Digital Marketing
    # Specialist" must not become a data profile just because the body
    # mentions Google Analytics.
    for candidate in ("designer", "marketing", "product", "security", "research", "healthcare", "education", "engineering", "finance", "data", "business", "software", "creative"):
        if re.search(PROFILE_TYPES[candidate], title):
            discipline = candidate
            evidence.append(f"title matched {candidate} vocabulary")
            break
    if discipline == "professional":
        for candidate in ("research", "data", "designer", "security", "product", "marketing", "healthcare", "education", "engineering", "finance", "business", "software", "creative"):
            if re.search(PROFILE_TYPES[candidate], lower):
                discipline = candidate
                evidence.append(f"body matched {candidate} vocabulary")
                break
    if discipline == "professional" and _items(portfolio, "publications"):
        discipline = "research"
        evidence.append("publications present")
    if discipline == "professional" and _items(portfolio, "research"):
        discipline = "research"
        evidence.append("research entries present")

    experience = _items(portfolio, "experience")
    title_l = _text(profile.get("title")).lower()
    education = _items(portfolio, "education")
    student = bool(re.search(r"\b(student|fresher|recent graduate|final[- ]year|undergraduate|b\.?tech|b\.?e\.?|bachelor)\b", title_l + " " + lower[:1200]))
    if discipline == "research" and (_items(portfolio, "research") or _items(portfolio, "publications")):
        seniority = "early"
        evidence.append("research output present without a student profile")
    elif student and len(experience) < 2:
        seniority = "fresher"
        evidence.append("student/fresher profile with limited work history")
    elif len(experience) >= 2:
        seniority = "experienced"
        evidence.append(f"{len(experience)} experience entries")
    elif experience:
        seniority = "early"
        evidence.append("one experience entry")
    elif education and not experience:
        seniority = "fresher"
        evidence.append("education-led profile without work history")
    else:
        seniority = "early"
    if discipline == "designer":
        seniority = "designer"
    return discipline, seniority, evidence


def build_content_plan(portfolio: dict) -> dict:
    """Return a deterministic content blueprint for a portfolio payload.

    Shape: {profile_type, profile_label, seniority, sections: [{type,label,
    visible,reason}], order: [visible types], evidence: [...]}.
    Hidden rows are included so the editor can offer them later.
    """
    discipline, seniority, evidence = classify_profile(portfolio)
    key = "fresher" if seniority == "fresher" else discipline
    if key not in ORDERS:
        key = "professional"
    preferred = ORDERS[key]
    sections = []
    for section in preferred:
        present = has_content(portfolio, section)
        label = LABELS[section]
        if section == "projects" and discipline in ("designer", "creative"):
            label = "Selected Work"
        elif section == "projects" and discipline == "data":
            label = "Projects"
        reason = "content present" if present else "no content in the resume"
        sections.append({"type": section, "label": label, "visible": present, "reason": reason})
    for section in SECTION_ORDER:
        if section not in preferred:
            sections.append({"type": section, "label": LABELS[section], "visible": False, "reason": "not part of this profile order"})
    visible = [s["type"] for s in sections if s["visible"]]
    return {
        "profile_type": discipline,
        "profile_label": TYPE_LABELS.get(discipline, "Professional"),
        "seniority": seniority,
        "sections": sections,
        "order": visible,
        "evidence": evidence,
        "fabricates_content": False,
    }


def validate_no_fabrication(plan: dict, portfolio: dict) -> list[str]:
    """Return sections the plan marked visible without supporting content."""
    problems = []
    for row in plan.get("sections", []):
        if row.get("visible") and not has_content(portfolio, row.get("type", "")):
            problems.append(row.get("type", ""))
    return problems
