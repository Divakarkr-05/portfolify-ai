"""Universal resume understanding.

The AI extractor handles nuanced resumes, but Portfolify must still work when
the model is unavailable and must support DOCX as well as PDF. This module
contains a deterministic, layout-tolerant parser used as that fallback. It
only copies text found in the resume: every field it returns can be traced
back to the source document.
"""
from __future__ import annotations

import re
import zipfile
from html import unescape
from io import BytesIO
from typing import Any
from xml.etree import ElementTree as ET

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE = re.compile(r"(?:\+?\d[\d\s().-]{7,}\d)")
URL = re.compile(
    r"(?:https?://[^\s)>\]]+|(?:www\.)?(?:github|linkedin|dribbble|behance|medium|twitter|x|gitlab|kaggle|scholar)\.com/[^\s)>\]]+)",
    re.I,
)
DATE_RANGE = re.compile(
    r"((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{4})"
    r"\s*(?:–|-|—|to)\s*"
    r"((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{4}|present|current)",
    re.I,
)
YEAR = re.compile(r"\b(19|20)\d{2}\b")
BULLET = re.compile(r"^[-–—•*▪◦●]\s*")

SECTION_PATTERNS = {
    "summary": r"(?:professional\s+)?(?:summary|profile|objective|about\s*(?:me)?|personal\s+statement)",
    "skills": r"(?:technical\s+|core\s+|key\s+)?(?:skills|technologies|tech\s+stack|competencies|expertise|tools(?:\s*&\s*technologies)?)",
    "experience": r"(?:work\s+|professional\s+|relevant\s+)?(?:experience|employment(?:\s+history)?|career\s+history|internships?)",
    "education": r"(?:education|academic\s+(?:background|qualifications)|qualifications|academics)",
    "projects": r"(?:projects?|personal\s+projects|academic\s+projects|selected\s+(?:projects|work)|portfolio|case\s+studies)",
    "certifications": r"(?:certifications?|certificates?|licenses?|courses?|training)",
    "achievements": r"(?:achievements?|awards?|honors?|honours?|accomplishments|recognitions?)",
    "publications": r"(?:publications?|papers?|conference\s+papers?|journals?|patents?)",
    "research": r"(?:research(?:\s+experience|\s+interests?)?|investigations?)",
    "leadership": r"(?:leadership(?:\s+experience)?|volunteer(?:ing|\s+experience)?|community\s+(?:work|service)|positions?\s+of\s+responsibility)",
    "extracurricular": r"(?:extracurricular(?:\s+activities)?|activities|interests|hobbies|clubs?)",
    "languages": r"(?:languages?)",
}
SECTION_RE = {key: re.compile(rf"^\s*{pat}\s*(?::|—|–|-)?\s*$", re.I) for key, pat in SECTION_PATTERNS.items()}
INLINE_SECTION_RE = re.compile(
    rf"^\s*({SECTION_PATTERNS['summary']}|{SECTION_PATTERNS['skills']}|{SECTION_PATTERNS['experience']}|"
    rf"{SECTION_PATTERNS['education']}|{SECTION_PATTERNS['projects']}|{SECTION_PATTERNS['certifications']}|"
    rf"{SECTION_PATTERNS['achievements']}|{SECTION_PATTERNS['publications']}|{SECTION_PATTERNS['research']}|"
    rf"{SECTION_PATTERNS['leadership']}|{SECTION_PATTERNS['extracurricular']})\s*:\s*(.+)$",
    re.I,
)

KNOWN_SKILLS = [
    "JavaScript", "TypeScript", "Python", "Java", "C++", "C#", "Go", "Rust", "Ruby", "PHP", "Swift", "Kotlin",
    "React", "Next.js", "Vue", "Angular", "Svelte", "Node.js", "Express", "Django", "Flask", "FastAPI", "Spring Boot",
    "HTML", "CSS", "Sass", "Tailwind", "PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite", "Firebase", "Supabase",
    "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Linux", "Git", "CI/CD", "Terraform", "GraphQL", "REST APIs",
    "PyTorch", "TensorFlow", "scikit-learn", "Pandas", "NumPy", "OpenCV", "LangChain", "Figma", "Adobe XD",
    "Photoshop", "Illustrator", "Blender", "Unity", "Flutter", "React Native", "Jest", "Playwright", "Selenium",
    "SQL", "Tableau", "Power BI", "Excel", "R", "MATLAB", "Spark", "Hadoop", "Kafka", "Airflow", "dbt",
    "SEO", "Google Analytics", "HubSpot", "Salesforce", "Jira", "Confluence", "Notion", "Slack",
    "CISSP", "CompTIA Security+", "Wireshark", "Metasploit", "Burp Suite", "Nmap", "Splunk", "SIEM",
]

CATEGORY_HINTS = {
    "languages": "Languages", "programming languages": "Languages", "frontend": "Frontend",
    "front-end": "Frontend", "backend": "Backend", "back-end": "Backend", "data": "Data",
    "data science": "Data", "ml": "ML", "machine learning": "ML", "ai": "AI",
    "design": "Design", "tools": "Tools", "cloud": "Cloud", "devops": "DevOps",
    "frameworks": "Frameworks", "libraries": "Libraries", "databases": "Databases",
    "security": "Security", "testing": "Testing", "soft skills": "Soft skills",
}


def _clean(value: Any, limit: int = 4000) -> str:
    if not isinstance(value, str):
        return ""
    return re.sub(r"\s+", " ", value).strip()[:limit]


def _title_case(value: str) -> str:
    return re.sub(r"\b([a-z])", lambda m: m.group(1).upper(), value)


def extract_docx_text(blob: bytes) -> tuple[str, int]:
    """Return (text, pages) from a .docx container without third-party deps.

    Word paragraphs and table cells become lines. A page count is not stored in
    DOCX, so a conservative estimate is returned for UI display only.
    """
    try:
        with zipfile.ZipFile(BytesIO(blob)) as zf:
            if "word/document.xml" not in zf.namelist():
                raise ValueError("missing document.xml")
            xml = zf.read("word/document.xml")
    except (zipfile.BadZipFile, KeyError, ValueError) as exc:
        raise ValueError("not a valid DOCX document") from exc
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise ValueError("DOCX content is malformed") from exc
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    lines: list[str] = []
    for para in root.iter(f"{ns}p"):
        parts = [node.text or "" for node in para.iter(f"{ns}t")]
        text = "".join(parts).strip()
        if text:
            lines.append(text)
    text = "\n".join(lines).strip()
    pages = max(1, min(25, round(len(text) / 2600) + 1))
    return text, pages


def _split_sections(text: str) -> tuple[list[str], dict[str, list[str]]]:
    lines = [line.strip() for line in text.replace("\r", "\n").split("\n")]
    lines = [line for line in lines if line]
    buckets: dict[str, list[str]] = {key: [] for key in SECTION_PATTERNS}
    header: list[str] = []
    current = "header"
    for line in lines:
        matched = None
        for key, pattern in SECTION_RE.items():
            if pattern.match(line) and len(line) < 60:
                matched = key
                break
        if matched:
            current = matched
            continue
        inline = INLINE_SECTION_RE.match(line)
        # Inside a Skills block, "Research: User Interviews" is a skill
        # category, not a new Research section.
        if inline and current == "skills" and inline.group(1).lower().startswith("research"):
            inline = None
        if inline:
            label, rest = inline.group(1).lower(), inline.group(2).strip()
            for key, pattern in SECTION_PATTERNS.items():
                if re.fullmatch(pattern, label, re.I):
                    current = key
                    break
            if rest:
                buckets[current].append(rest)
            continue
        if current == "header":
            header.append(line)
        else:
            buckets[current].append(line)
    return header, buckets


def _links(raw: str) -> list[dict]:
    found: dict[str, str] = {}
    for match in URL.findall(raw):
        url = match.rstrip(".,;)")
        if not url.lower().startswith("http"):
            url = f"https://{url}"
        if "github" in url.lower():
            label = "GitHub"
        elif "linkedin" in url.lower():
            label = "LinkedIn"
        elif "dribbble" in url.lower():
            label = "Dribbble"
        elif "behance" in url.lower():
            label = "Behance"
        elif "kaggle" in url.lower():
            label = "Kaggle"
        elif "scholar" in url.lower():
            label = "Google Scholar"
        elif "gitlab" in url.lower():
            label = "GitLab"
        else:
            label = "Website"
        found.setdefault(label, url)
    return [{"label": label, "url": url} for label, url in found.items()]


def _location(header: list[str], raw: str) -> str:
    places = re.compile(
        r"\b(india|usa|united states|uk|united kingdom|canada|germany|france|netherlands|ireland|australia|"
        r"singapore|uae|dubai|japan|china|brazil|mexico|spain|italy|sweden|poland|remote|"
        r"bengaluru|bangalore|mumbai|delhi|pune|hyderabad|chennai|kolkata|kochi|coimbatore|london|"
        r"new york|san francisco|seattle|boston|austin|toronto|berlin|amsterdam|dublin|sydney)\b",
        re.I,
    )
    for line in header:
        if places.search(line) and len(line) < 90 and not EMAIL.search(line):
            value = EMAIL.sub("", PHONE.sub("", line))
            value = re.sub(r"[|·•]", " ", value)
            value = re.sub(r"\s+", " ", value).strip(" ,-")
            if value and len(value) < 70:
                return value
    match = places.search(raw[:1500])
    return match.group(0).title() if match else ""


def _date_range(line: str) -> tuple[str, str]:
    match = DATE_RANGE.search(line)
    if not match:
        return "", ""
    return match.group(1).strip(), match.group(2).strip()


def _strip_dates(line: str) -> str:
    cleaned = DATE_RANGE.sub(" ", line)
    cleaned = re.sub(r"\s*[|·(]\s*(?:19|20)\d{2}\s*[)|]?", " ", cleaned)
    cleaned = re.sub(r"\s+(?:19|20)\d{2}\s*$", "", cleaned)
    cleaned = re.sub(r"\s*\((?:19|20)\d{2}\)\s*\.?", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip(" |,–—-")


def _split_header(line: str) -> tuple[str, str]:
    cleaned = _strip_dates(line)
    parts = re.split(r"\s+(?:at|@)\s+|\s*[|—–]\s*|\s*·\s*|\s*,\s*", cleaned, maxsplit=1)
    if len(parts) >= 2 and len(parts[0]) < 90:
        return _clean(parts[0], 160), _clean(parts[1], 160)
    return _clean(cleaned, 160), ""


def _parse_entries(lines: list[str], kind: str) -> list[dict]:
    entries: list[dict] = []
    current: dict | None = None
    for line in lines:
        bullet = bool(BULLET.match(line))
        body_line = BULLET.sub("", line).strip()
        if not body_line:
            continue
        has_date = bool(DATE_RANGE.search(line))
        heading_like = (
            not bullet
            and len(line) <= 130
            and (not line.endswith(".") or current is None)
            and (
                has_date
                or bool(re.search(r"\s+(?:at|@)\s+|\s*[|—–]\s*", line))
                or bool(re.match(r"^(?:[A-Z][\w&.'-]+\s*){1,6}$", _strip_dates(line)))
                or current is None
            )
        )
        if heading_like and (current is None or current["_body"] or has_date or re.search(r"\s+(?:at|@)\s+|\s*[|—–]\s*", line)):
            if current:
                entries.append(current)
            start, end = _date_range(line)
            current = {"_header": _strip_dates(line), "_raw": line, "start": start, "end": end, "_body": [], "bullets": []}
            continue
        if current is None:
            current = {"_header": "", "_raw": "", "start": "", "end": "", "_body": [], "bullets": []}
        if bullet:
            current["bullets"].append(_clean(body_line, 300))
        current["_body"].append(_clean(body_line, 1500))
    if current:
        entries.append(current)

    out: list[dict] = []
    for entry in entries:
        header = entry["_header"]
        body = " ".join(entry["_body"]).strip()
        year_match = YEAR.search(entry.get("_raw") or "") or YEAR.search(body)
        year = year_match.group(0) if year_match else ""
        if kind == "experience":
            role, company = _split_header(header)
            out.append({
                "role": role, "company": company, "start": entry["start"], "end": entry["end"],
                "location": "", "description": body, "highlights": entry["bullets"][:6],
            })
        elif kind == "education":
            degree, school = _split_header(header)
            out.append({"degree": degree, "school": school, "start": entry["start"], "end": entry["end"], "details": body})
        elif kind == "projects":
            name, tagline = _split_header(header)
            tech = [skill for skill in KNOWN_SKILLS if re.search(rf"(?<![A-Za-z0-9+#.]){re.escape(skill)}(?![A-Za-z0-9+#])", body, re.I)]
            link_match = URL.search(body)
            out.append({
                "name": name, "tagline": tagline, "description": body, "tech": tech[:12],
                "link": link_match.group(0).rstrip(".,;)") if link_match else "",
                "year": year, "highlights": entry["bullets"][:4],
            })
        elif kind == "certifications":
            name, issuer = _split_header(header)
            out.append({"name": name, "issuer": issuer, "year": year})
        elif kind == "achievements":
            title, detail = _split_header(header)
            out.append({"title": title, "detail": detail or body, "year": year})
        elif kind == "publications":
            title, venue, authors = "", "", ""
            citation = re.match(r"^(.{2,200}?)\s*\(((?:19|20)\d{2})\)\.?\s*(.+)$", entry.get("_raw") or header)
            if citation:
                authors, year, rest = citation.group(1).strip(" .,"), citation.group(2), citation.group(3).strip()
                pieces = re.split(r"\.\s+", rest, maxsplit=1)
                title = pieces[0].strip(" .")
                venue = pieces[1].strip(" .") if len(pieces) > 1 else ""
            else:
                title, venue = _split_header(header)
            link_match = URL.search(body)
            out.append({"title": title, "authors": authors, "venue": venue, "year": year, "link": link_match.group(0) if link_match else "", "description": body})
        elif kind == "research":
            title, area = _split_header(header)
            out.append({"title": title, "area": area, "description": body, "year": year, "link": (URL.search(body) or [""])[0] if URL.search(body) else ""})
        elif kind == "leadership":
            role, organization = _split_header(header)
            role_words = re.compile(r"\b(lead|leader|president|vice president|head|chair|chairperson|coordinator|founder|co-founder|mentor|volunteer|secretary|treasurer|member|captain)\b", re.I)
            if role_words.search(organization) and not role_words.search(role):
                role, organization = organization, role
            out.append({"role": role, "organization": organization, "start": entry["start"], "end": entry["end"], "description": body})
        elif kind == "extracurricular":
            title, detail = _split_header(header)
            out.append({"title": title, "detail": detail or body, "year": year})
    return [item for item in out if any(str(v).strip() for k, v in item.items() if not k.startswith("_"))]


def _skills(lines: list[str], raw: str) -> list[dict]:
    skills: list[dict] = []
    seen: set[str] = set()
    for line in lines:
        category = ""
        text = BULLET.sub("", line)
        if ":" in text:
            label, rest = text.split(":", 1)
            if len(label) <= 30:
                category = CATEGORY_HINTS.get(label.strip().lower(), _title_case(label.strip()))
                text = rest
        for part in re.split(r"[,|;•·/]", text):
            name = part.strip(" .-–—")
            if 1 < len(name) <= 45 and name.lower() not in seen and not re.search(r"\b(and|with|using)\b", name, re.I):
                seen.add(name.lower())
                skills.append({"name": name, "category": category})
    for skill in KNOWN_SKILLS:
        if skill.lower() in seen:
            continue
        if re.search(rf"(?<![A-Za-z0-9+#.]){re.escape(skill)}(?![A-Za-z0-9+#])", raw, re.I):
            seen.add(skill.lower())
            skills.append({"name": skill, "category": ""})
    return skills[:40]


def parse_resume_text(text: str) -> dict:
    """Parse resume text into the portfolio data model. No invented values."""
    raw = (text or "").replace("\r", "\n")
    header, buckets = _split_sections(raw)
    email_match = EMAIL.search(raw)
    email = email_match.group(0) if email_match else ""
    phone_match = PHONE.search(EMAIL.sub(" ", raw[:2500]))
    phone = phone_match.group(0).strip() if phone_match else ""
    links = _links(raw)

    name = ""
    title = ""
    for line in header[:8]:
        candidate = line.strip()
        if not candidate or EMAIL.search(candidate) or PHONE.search(candidate) or URL.search(candidate):
            continue
        if re.search(r"\d{4}", candidate) or len(candidate) > 60:
            continue
        words = candidate.split()
        if 1 <= len(words) <= 5 and re.fullmatch(r"[A-Za-z][A-Za-z.'’\- ]+", candidate):
            name = candidate if not candidate.isupper() else _title_case(candidate.lower())
            idx = header.index(line)
            for nxt in header[idx + 1: idx + 4]:
                nxt = nxt.strip()
                if nxt and len(nxt) <= 90 and not EMAIL.search(nxt) and not PHONE.search(nxt) and not URL.search(nxt):
                    if not re.search(r"\b(india|usa|uk|remote|bengaluru|mumbai|delhi|chennai|pune|london|new york|toronto|berlin|dubai|singapore)\b", nxt, re.I):
                        title = re.sub(r"^[|\-–·•\s]+", "", nxt).strip()
                    break
            break
    if not name and header:
        name = _clean(header[0], 120)
    title = re.sub(r"\s+", " ", title)[:120]

    summary = " ".join(buckets["summary"]).strip()
    intro = ""
    if summary:
        first = re.split(r"(?<=[.!?])\s+", summary)[0]
        intro = first[:180]

    experience = _parse_entries(buckets["experience"], "experience")
    education = _parse_entries(buckets["education"], "education")
    projects = _parse_entries(buckets["projects"], "projects")
    certifications = _parse_entries(buckets["certifications"], "certifications")
    achievements = _parse_entries(buckets["achievements"], "achievements")
    publications = _parse_entries(buckets["publications"], "publications")
    research = _parse_entries(buckets["research"], "research")
    leadership = _parse_entries(buckets["leadership"], "leadership")
    extracurricular = _parse_entries(buckets["extracurricular"], "extracurricular")

    return {
        "profile": {
            "name": name, "title": title, "intro": intro, "about": summary[:2500],
            "location": _location(header, raw), "email": email, "phone": phone,
            "avatar": "", "links": links,
        },
        "skills": _skills(buckets["skills"], raw),
        "experience": experience[:15],
        "education": education[:10],
        "projects": projects[:20],
        "certifications": certifications[:15],
        "achievements": achievements[:15],
        "publications": publications[:15],
        "research": research[:10],
        "leadership": leadership[:10],
        "extracurricular": extracurricular[:10],
    }
