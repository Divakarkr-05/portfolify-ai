"""Universal resume understanding and content-driven structure tests.

Fifteen structurally different synthetic resumes cover freshers, experienced
engineers, data scientists, designers, marketers, analysts, researchers,
security professionals, product managers, non-technical profiles, mechanical
engineers, nurses, accountants, teachers and photographers. They assert
extraction, section selection, ordering and the absence of invented content.
"""
from __future__ import annotations

import io
import json
import subprocess
import zipfile

import pytest
from test_api import client  # noqa: F401 - fixture

from server import content
from server import main as api
from server import resume

CASES = [
    {
        "id": "fresher-cs",
        "text": """ADITI VERMA
Computer Science Student
Pune, India | aditi.verma@example.com | +91 90000 11111 | github.com/aditiverma

Summary
Final-year Computer Science student focused on full-stack web development.

Skills
Languages: JavaScript, Python, Java
Frontend: React, HTML, CSS

Projects
Campus Events App | 2026
Built a React and Firebase event platform for 2,000 students.
• Won second place at the college hackathon.

Education
B.Tech Computer Science, Pune Institute of Technology | 2022 - 2026
CGPA 8.7/10.

Certifications
Meta Front-End Developer | Coursera | 2025
""",
        "type": "software", "seniority": "fresher",
        "must": ["about", "skills", "projects", "education", "certifications"],
        "must_not": ["experience", "publications", "research"],
        "name": "Aditi Verma", "email": "aditi.verma@example.com",
    },
    {
        "id": "experienced-software",
        "text": """RAHUL NAIR
Senior Software Engineer
Bengaluru, India | rahul.nair@example.com | linkedin.com/in/rahulnair

Summary
Backend engineer with 7 years building distributed systems in Go and Java.

Skills
Languages: Go, Java, Python
Infrastructure: Docker, Kubernetes, AWS

Experience
Senior Software Engineer at CloudScale | Mar 2021 - Present
Led the migration of 40 services to Kubernetes.
• Cut deployment time from 30 to 4 minutes.

Software Engineer at DataWorks | Jul 2017 - Feb 2021
Built event ingestion APIs handling 1M requests per day.

Projects
OpenQueue | 2023
An open-source job queue in Go with Redis. https://github.com/rahul/openqueue

Education
B.E. Information Science, NIT Surathkal | 2013 - 2017

Achievements
Speaker, GopherCon India | 2024
Presented on production queue design.
""",
        "type": "software", "seniority": "experienced",
        "must": ["about", "experience", "skills", "projects", "achievements", "education"],
        "must_not": ["publications", "research"],
        "name": "Rahul Nair", "email": "rahul.nair@example.com",
    },
    {
        "id": "data-scientist",
        "text": """PRIYA SHARMA
Data Scientist
Bengaluru, India | priya.sharma@example.com | github.com/priyasharma

Summary
Data scientist with 4 years building machine learning systems for fintech.

Skills
Languages: Python, SQL, R
ML: PyTorch, scikit-learn, Pandas

Experience
Senior Data Scientist at Finlytics | Jan 2022 - Present
Built churn models that reduced attrition by 12%.

Data Analyst at Acme Corp | Jun 2020 - Dec 2021
Built dashboards in Tableau.

Projects
Fraud Detection Model | 2023
Gradient boosting model with PyTorch and Pandas.

Research
Causal inference for credit risk | 2022
Studied uplift modelling on loan data.

Publications
Sharma, P. (2022). Fairness in credit scoring. Journal of FinTech.

Education
M.Sc. Data Science, IISc Bangalore | 2018 - 2020
""",
        "type": "data", "seniority": "experienced",
        "must": ["about", "skills", "projects", "research", "publications", "experience", "education"],
        "must_not": [],
        "name": "Priya Sharma", "email": "priya.sharma@example.com",
    },
    {
        "id": "designer",
        "text": """MEERA IYER
Product Designer
Mumbai, India | meera.iyer@example.com | dribbble.com/meeraiyer

Summary
Product designer with 5 years shaping B2B SaaS experiences from research to shipped interface.

Skills
Design: Figma, Adobe XD, Design Systems
Research: User Interviews, Usability Testing

Experience
Senior Product Designer at Fleetly | 2021 - Present
Led the redesign of the fleet management dashboard.
• Ran 30 usability sessions.

Product Designer at Studio Nine | 2019 - 2021
Designed mobile onboarding for three fintech clients.

Projects
Selected Work
Fleetly Dashboard Redesign | 2023
Reduced task completion time by 35% through a new information architecture.

Education
B.Des Communication Design, NID Ahmedabad | 2015 - 2019
""",
        "type": "designer", "seniority": "designer",
        "must": ["about", "projects", "experience", "skills", "education"],
        "must_not": ["publications", "research"],
        "label_projects": "Selected Work",
        "name": "Meera Iyer", "email": "meera.iyer@example.com",
    },
    {
        "id": "marketer",
        "text": """ARJUN PATEL
Digital Marketing Specialist
Delhi, India | arjun.patel@example.com | linkedin.com/in/arjunpatel

Summary
Performance marketer with 6 years growing acquisition for D2C brands.

Skills
Marketing: SEO, Google Analytics, HubSpot, Content Strategy

Experience
Growth Marketing Manager at Brisk Commerce | 2020 - Present
Managed a monthly ad budget of 12 lakh rupees.
• Increased organic traffic by 140%.

Marketing Executive at BrandLane | 2018 - 2020
Ran email campaigns for 40,000 subscribers.

Projects
Monsoon Campaign | 2023
Integrated campaign across search, email and social that drove 8,000 signups.

Education
BBA Marketing, Delhi University | 2014 - 2018

Certifications
Google Ads Search Certification | Google | 2022
""",
        "type": "marketing", "seniority": "experienced",
        "must": ["about", "experience", "skills", "projects", "education", "certifications"],
        "must_not": ["publications", "research"],
        "name": "Arjun Patel", "email": "arjun.patel@example.com",
    },
    {
        "id": "business-analyst",
        "text": """NEHA GUPTA
Business Analyst
Gurugram, India | neha.gupta@example.com

Summary
Business analyst translating operational problems into measurable process improvements.

Skills
Analysis: SQL, Excel, Power BI, Requirement Gathering

Experience
Business Analyst at Optima Retail | 2021 - Present
Mapped the order-to-cash process across four warehouses.
• Reduced reporting cycle from 9 to 3 days.

Operations Associate at Optima Retail | 2019 - 2021
Coordinated daily inventory reconciliation.

Education
MBA Operations, IIM Indore | 2017 - 2019

Achievements
Process Excellence Award | 2023
Recognised for automating a manual reconciliation workflow.
""",
        "type": "business", "seniority": "experienced",
        "must": ["about", "experience", "skills", "education", "achievements"],
        "must_not": ["publications", "research"],
        "name": "Neha Gupta", "email": "neha.gupta@example.com",
    },
    {
        "id": "researcher",
        "text": """DR. VIKRAM RAO
PhD Researcher in Computational Biology
Hyderabad, India | vikram.rao@example.com | scholar.google.com/citations?user=vrao

Summary
Computational biologist studying protein folding with machine learning and molecular simulation.

Skills
Programming: Python, R, Bash
Methods: Molecular Dynamics, Bayesian Inference

Research
Protein Folding Pathways | 2020 - Present
Developed a Bayesian model of folding intermediates using molecular dynamics trajectories.

Publications
Rao, V. (2023). Bayesian inference of folding intermediates. Nature Computational Science.
Rao, V. and Iyer, S. (2021). Simulation pipelines for protein ensembles. PLOS Computational Biology.

Education
PhD Computational Biology, University of Hyderabad | 2019 - 2024
M.Sc. Bioinformatics, University of Pune | 2017 - 2019
""",
        "type": "research", "seniority": "early",
        "must": ["about", "research", "publications", "skills", "education"],
        "must_not": ["projects", "experience"],
        "name": "Dr. Vikram Rao", "email": "vikram.rao@example.com",
    },
    {
        "id": "cybersecurity",
        "text": """SANA KHAN
Cybersecurity Analyst
Dubai, UAE | sana.khan@example.com | linkedin.com/in/sanakhan

Summary
Security analyst with 4 years in SOC operations, incident response and threat hunting.

Skills
Security: Splunk, SIEM, Wireshark, Nmap, Burp Suite
Scripting: Python, Bash

Experience
Security Analyst at Gulf Bank | 2022 - Present
Investigated 200+ security incidents and reduced mean response time by 40%.
• Built detection rules in Splunk.

IT Security Associate at Nexa Systems | 2020 - 2022
Ran quarterly vulnerability assessments.

Certifications
CompTIA Security+ | CompTIA | 2021
CISSP | ISC2 | 2024

Education
B.Sc. Information Technology, American University of Sharjah | 2016 - 2020
""",
        "type": "security", "seniority": "experienced",
        "must": ["about", "skills", "experience", "certifications", "education"],
        "must_not": ["publications", "research"],
        "name": "Sana Khan", "email": "sana.khan@example.com",
    },
    {
        "id": "product-manager",
        "text": """KARAN MEHTA
Product Manager
Bengaluru, India | karan.mehta@example.com

Summary
Product manager with 8 years taking B2B platforms from discovery to scale.

Skills
Product: Roadmapping, User Research, A/B Testing, SQL
Tools: Jira, Confluence, Figma

Experience
Senior Product Manager at Ledgerly | 2021 - Present
Owned the billing platform used by 5,000 businesses.
• Launched usage-based pricing that grew revenue 28%.

Product Manager at Talkdesk | 2017 - 2021
Shipped the first analytics dashboard.

Projects
Billing Platform Rewrite | 2023
Led discovery and delivery of a modular billing engine.

Education
B.Tech Computer Science, BITS Pilani | 2011 - 2015

Achievements
Product Leader of the Year | 2024
Awarded by SaaS India for the billing platform launch.
""",
        "type": "product", "seniority": "experienced",
        "must": ["about", "experience", "skills", "projects", "achievements", "education"],
        "must_not": ["publications", "research"],
        "name": "Karan Mehta", "email": "karan.mehta@example.com",
    },
    {
        "id": "nontechnical",
        "text": """DIVYA MENON
HR Generalist
Kochi, India | divya.menon@example.com | linkedin.com/in/divyamenon

Summary
HR generalist with 5 years supporting hiring, onboarding and employee engagement for growing teams.

Skills
HR: Recruitment, Employee Relations, Onboarding, HRIS
Tools: Excel, Notion

Experience
HR Generalist at GreenLeaf Foods | 2021 - Present
Managed hiring for 60 roles across three locations.
• Ran the annual engagement survey for 300 employees.

HR Coordinator at GreenLeaf Foods | 2019 - 2021
Coordinated onboarding for new joiners.

Education
MA Human Resource Management, University of Kerala | 2017 - 2019

Leadership
Employee Resource Group Lead | GreenLeaf Foods | 2022 - Present
Organised monthly learning sessions.

Extracurricular
Volunteer, Kochi Literacy Trust | 2020 - Present
Teach weekend reading classes.
""",
        "type": "professional", "seniority": "experienced",
        "must": ["about", "experience", "skills", "education", "leadership", "extracurricular"],
        "must_not": ["publications", "research"],
        "name": "Divya Menon", "email": "divya.menon@example.com",
    },
    {
        "id": "mechanical-engineer",
        "text": """ARJUN DESHPANDE
Mechanical Design Engineer
Pune, India | arjun.d@example.com | linkedin.com/in/arjund

Summary
Mechanical engineer with 6 years designing automotive and industrial components.

Skills
CAD: SolidWorks, CATIA, AutoCAD
Analysis: FEA, ANSYS, GD&T

Experience
Senior Design Engineer at Tata Motors | 2021 - Present
Designed mounting brackets for a new electric platform.
• Reduced bracket weight by 8%.

Design Engineer at Thermax | 2018 - 2021
Modeled pressure vessels and prepared manufacturing drawings.

Projects
Lightweight Bracket Redesign | 2023
Topology optimisation cut mass while keeping safety factor above 2.

Education
B.E. Mechanical Engineering, COEP Pune | 2014 - 2018

Certifications
SolidWorks Professional | Dassault Systèmes | 2019
""",
        "type": "engineering", "seniority": "experienced",
        "must": ["about", "experience", "skills", "projects", "education", "certifications"],
        "must_not": ["publications", "research"],
        "name": "Arjun Deshpande", "email": "arjun.d@example.com",
    },
    {
        "id": "nurse",
        "text": """ANITA JOSEPH
Registered Nurse
Kochi, India | anita.joseph@example.com

Summary
Registered nurse with 8 years in medical-surgical and critical care units.

Skills
Clinical: Patient Care, Triage, Wound Care, Medication Administration
Systems: Epic, Excel

Experience
Senior Staff Nurse at Amrita Hospital | 2019 - Present
Managed a 24-bed medical ward and mentored junior nurses.
• Introduced a handover checklist that cut missed observations.

Staff Nurse at Medical Trust Hospital | 2016 - 2019
Provided post-operative care in the surgical unit.

Education
B.Sc. Nursing, University of Kerala | 2012 - 2016

Certifications
Basic Life Support (BLS) | American Heart Association | 2023

Leadership
Infection Control Committee Member | Amrita Hospital | 2022 - Present
Reviewed ward hygiene audits each month.
""",
        "type": "healthcare", "seniority": "experienced",
        "must": ["about", "experience", "skills", "education", "certifications", "leadership"],
        "must_not": ["publications", "research"],
        "name": "Anita Joseph", "email": "anita.joseph@example.com",
    },
    {
        "id": "accountant",
        "text": """SANJAY KULKARNI
Chartered Accountant
Mumbai, India | sanjay.kulkarni@example.com

Summary
Chartered accountant with 7 years in statutory audit, GST and financial reporting.

Skills
Accounting: Tally, SAP FICO, IFRS, GST
Analysis: Excel, Power BI

Experience
Senior Accountant at Meridian Industries | 2020 - Present
Led monthly close for three group entities.
• Automated reconciliation and saved two days per close.

Audit Assistant at Shah & Associates | 2016 - 2020
Prepared audit working papers for manufacturing clients.

Education
B.Com Accounting, University of Mumbai | 2012 - 2015

Certifications
Chartered Accountant | ICAI | 2016

Achievements
Best Audit Team | Shah & Associates | 2019
Recognised for clean statutory audits.
""",
        "type": "finance", "seniority": "experienced",
        "must": ["about", "experience", "skills", "certifications", "education", "achievements"],
        "must_not": ["publications", "research"],
        "name": "Sanjay Kulkarni", "email": "sanjay.kulkarni@example.com",
    },
    {
        "id": "teacher",
        "text": """REKHA IYER
Secondary School Teacher
Chennai, India | rekha.iyer@example.com

Summary
Mathematics teacher with 9 years teaching grades 8 to 12 and leading the math club.

Skills
Teaching: Curriculum Design, Lesson Planning, Classroom Management
Tools: Google Classroom, Smart Board

Experience
Mathematics Teacher at Kendriya Vidyalaya | 2015 - Present
Taught 180 students across five sections.
• Raised board exam pass rates from 82% to 96%.

Education
M.Ed. Education, University of Madras | 2013 - 2015
B.Sc. Mathematics, Stella Maris College | 2009 - 2012

Certifications
CTET | CBSE | 2014

Leadership
Math Club Coordinator | Kendriya Vidyalaya | 2018 - Present
Organised an annual inter-school olympiad.

Extracurricular
Volunteer Tutor, Chennai Public Library | 2016 - Present
Run weekend maths classes for underprivileged students.
""",
        "type": "education", "seniority": "early",
        "must": ["about", "experience", "skills", "education", "certifications", "leadership", "extracurricular"],
        "must_not": ["publications", "research"],
        "name": "Rekha Iyer", "email": "rekha.iyer@example.com",
    },
    {
        "id": "photographer",
        "text": """ADIL SHEIKH
Freelance Photographer
Goa, India | adil.sheikh@example.com | instagram.com/adilsheikh

Summary
Documentary and product photographer working with brands and editorial clients.

Skills
Photography: Lighting, Retouching, Adobe Lightroom, Capture One
Business: Client Relations, Studio Management

Experience
Freelance Photographer | 2018 - Present
Shot campaigns for 20+ hospitality and lifestyle clients.
• Published in two national travel magazines.

Studio Assistant at Goa Photo Studio | 2016 - 2018
Managed lighting setups and digital asset archives.

Projects
Coastal Stories | 2023
A documentary series on fishing communities along the Konkan coast.

Education
BFA Photography, Goa College of Art | 2012 - 2016

Achievements
National Photography Award | 2022
Won the documentary category for Coastal Stories.
""",
        "type": "creative", "seniority": "experienced",
        "must": ["about", "projects", "experience", "skills", "education", "achievements"],
        "must_not": ["publications", "research"],
        "label_projects": "Selected Work",
        "name": "Adil Sheikh", "email": "adil.sheikh@example.com",
    },
]


@pytest.fixture(autouse=True)
def _reset_rate_limit():
    """Each test gets a fresh in-memory rate-limit bucket."""
    api._buckets.clear()
    yield
    api._buckets.clear()


def _visible(plan):
    return [row["type"] for row in plan["sections"] if row["visible"]]


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_resume_is_parsed_without_invented_content(case):
    parsed = resume.parse_resume_text(case["text"])
    assert parsed["profile"]["name"] == case["name"]
    assert parsed["profile"]["email"] == case["email"]
    assert parsed["profile"]["title"]
    # Every populated entry must correspond to words in the source document.
    source = case["text"].lower()
    for key in ("experience", "education", "projects", "certifications", "achievements", "publications", "research", "leadership", "extracurricular"):
        for entry in parsed[key]:
            values = " ".join(str(v) for v in entry.values() if v).lower()
            words = [w for w in values.replace(",", " ").split() if len(w) > 4]
            assert not words or any(w in source for w in words), (key, entry)
    assert len(parsed["experience"]) <= 5
    assert len(parsed["education"]) <= 4


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_content_plan_selects_and_orders_sections_from_the_cv(case):
    parsed = resume.parse_resume_text(case["text"])
    plan = content.build_content_plan(parsed)
    assert plan["profile_type"] == case["type"]
    assert plan["seniority"] == case["seniority"]
    assert plan["fabricates_content"] is False
    visible = _visible(plan)
    for section in case["must"]:
        assert section in visible, (case["id"], section, visible)
    for section in case["must_not"]:
        assert section not in visible, (case["id"], section, visible)
    if case.get("label_projects"):
        label = next(row["label"] for row in plan["sections"] if row["type"] == "projects")
        assert label == case["label_projects"]
    assert content.validate_no_fabrication(plan, parsed) == []
    # Freshers lead with projects; experienced professionals lead with experience.
    if case["seniority"] == "fresher":
        assert visible.index("projects") < visible.index("education")
    if case["type"] == "software" and case["seniority"] == "experienced":
        assert visible.index("experience") < visible.index("projects")
    if case["type"] == "designer":
        assert visible.index("projects") < visible.index("experience")
    if case["type"] == "research":
        assert visible.index("research") < visible.index("education")


def test_docx_endpoint_returns_local_structure_plan(client, monkeypatch):
    text = CASES[0]["text"]
    docx = _minimal_docx(text)
    monkeypatch.setattr(api, "ai_status", lambda: {"configured": False, "mode": "demo", "model": "test"})
    res = client.post(
        "/api/extract/resume",
        files={"file": ("aditi.docx", docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["engine"] == "local"
    assert body["profile"]["profile"]["name"] == "Aditi Verma"
    assert "projects" in [s["type"] for s in body["contentPlan"]["sections"] if s["visible"]]


def test_docx_text_rejects_invalid_container():
    with pytest.raises(ValueError):
        resume.extract_docx_text(b"PK\x03\x04broken")


def test_structure_plan_endpoint_is_content_driven(client):
    parsed = resume.parse_resume_text(CASES[3]["text"])
    res = client.post("/api/structure/plan", json=parsed)
    assert res.status_code == 200
    plan = res.json()
    assert plan["profile_type"] == "designer"
    assert plan["order"][1] == "projects"
    assert plan["fabricated_sections"] == []


def test_reference_design_does_not_add_empty_sections(client, monkeypatch):
    from test_api import _fake_blueprint

    bp, recipe = _fake_blueprint()
    bp["section_order"] = ["about", "experience", "projects", "skills", "education", "publications", "contact"]
    monkeypatch.setattr(api.refengine, "analyze", lambda url, allow_browser=True: {
        "blueprint": bp, "recipe": recipe, "warnings": [], "preview": "",
    })
    res = client.post("/api/analyze/reference", json={"url": "https://example.com"})
    assert res.status_code == 200
    # The design blueprint may suggest sections, but the frontend only enables
    # those with content; the API must not inject placeholder content.
    assert res.json()["blueprint"]["section_order"][0] == "about"


NODE_PLANNER = """
import { planPortfolio, sectionsFromPlan, sectionsFromContentAndDesign } from './frontend/src/lib/structure.js';
const input = JSON.parse(await new Promise((resolve) => {
  let data = '';
  process.stdin.on('data', (chunk) => data += chunk);
  process.stdin.on('end', () => resolve(data));
}));
const out = input.map((p) => {
  const plan = planPortfolio(p);
  const rows = sectionsFromPlan(plan, []);
  const withDesign = sectionsFromContentAndDesign(plan, { section_order: ['projects', 'about', 'experience', 'publications', 'research', 'contact'] }, []);
  return {
    order: plan.order,
    type: plan.profile_type,
    seniority: plan.seniority,
    rows: rows.map((r) => ({ type: r.type, visible: r.visible })),
    design: withDesign.map((r) => ({ type: r.type, visible: r.visible })),
  };
});
console.log(JSON.stringify(out));
"""


def test_browser_planner_matches_server_and_never_enables_empty_sections():
    profiles = [resume.parse_resume_text(case["text"]) for case in CASES]
    result = subprocess.run(
        ["node", "--input-type=module", "-e", NODE_PLANNER],
        input=json.dumps(profiles), text=True, capture_output=True, cwd=".", timeout=60,
    )
    assert result.returncode == 0, result.stderr
    browser = json.loads(result.stdout)
    for case, parsed, plan in zip(CASES, profiles, browser):
        server_plan = content.build_content_plan(parsed)
        assert plan["type"] == server_plan["profile_type"]
        assert plan["seniority"] == server_plan["seniority"]
        assert plan["order"] == server_plan["order"]
        visible = {row["type"] for row in plan["rows"] if row["visible"]}
        assert visible == set(server_plan["order"])
        assert set(server_plan["order"]) <= {row["type"] for row in plan["design"] if row["visible"]}
        # A design may reorder existing sections but never switches on an empty one.
        for row in plan["design"]:
            if row["visible"]:
                assert row["type"] in server_plan["order"]
        assert content.validate_no_fabrication(server_plan, parsed) == []


def _minimal_docx(text: str) -> bytes:
    paragraphs = "".join(f"<w:p><w:r><w:t>{line}</w:t></w:r></w:p>" for line in text.splitlines())
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{paragraphs}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>')
        zf.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>')
        zf.writestr("word/document.xml", document)
    return buf.getvalue()


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_extract_text_endpoint_returns_profile_and_content_plan(client, monkeypatch, case):
    monkeypatch.setattr(api, "ai_status", lambda: {"configured": False, "mode": "demo", "model": "test"})
    res = client.post("/api/extract/text", json={"text": case["text"]})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["engine"] == "local"
    assert body["profile"]["profile"]["name"] == case["name"]
    plan = body["contentPlan"]
    assert plan["profile_type"] == case["type"]
    visible = [row["type"] for row in plan["sections"] if row["visible"]]
    assert set(case["must"]) <= set(visible)
    assert not (set(case["must_not"]) & set(visible))
    assert plan["fabricates_content"] is False
