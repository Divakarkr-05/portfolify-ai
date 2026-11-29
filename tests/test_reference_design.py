"""Reference design intelligence: tokens, evidence-based fidelity and the
ten-fixture evaluation corpus.

The heavy visual evaluation lives in tests/eval/run_eval.py (browser-rendered,
ten references x fifteen CVs). These tests keep the deterministic parts in the
normal suite: token extraction, gradient parsing, header-band detection and
fixture diversity.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from server import reference

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = sorted((ROOT / "tests" / "eval" / "references").glob("*.html"))


def test_ten_structurally_different_fixtures_exist():
    assert len(FIXTURES) == 10
    signatures = set()
    for path in FIXTURES:
        html = path.read_text()
        body = re.search(r"<body[^>]*>(.*)</body>", html, re.S)
        css = "\n".join(re.findall(r"<style>(.*?)</style>", html, re.S))
        bg = re.search(r"body\{[^}]*background(?:-color)?:\s*([^;]+)", css)
        font = re.search(r"body\{[^}]*font-family:\s*([^;]+)", css)
        signature = (
            bg.group(1).strip() if bg else "",
            font.group(1).strip() if font else "",
            len(re.findall(r"grid-template-columns", css)),
            "script" if "<script>" in html else "static",
            len(body.group(1)) // 500 if body else 0,
        )
        signatures.add(signature)
    assert len(signatures) == len(FIXTURES), "fixtures must not collapse to one design"


def test_gradient_parser_handles_nested_rgb_colors():
    gradient = reference.gradient_tokens(
        "background-image: linear-gradient(135deg, rgba(43, 16, 85, 0.9) 0%, rgb(117, 151, 222) 100%)"
    )
    assert gradient["enabled"] is True
    assert gradient["from"] == "#2b1055"
    assert gradient["to"] == "#7597de"
    assert gradient["angle"] == 135


def test_gradient_parser_returns_disabled_without_two_colors():
    assert reference.gradient_tokens("linear-gradient(red)")["enabled"] is False


@pytest.mark.parametrize("fixture", FIXTURES, ids=[f.stem for f in FIXTURES])
def test_static_blueprint_has_design_tokens_and_evidence(fixture, monkeypatch):
    html = fixture.read_text()
    fetched = reference.FetchResult(final_url=f"https://fixture.test/{fixture.name}", html=html, method="static")
    bp = reference.blueprint_from(fetched)
    tokens = bp["tokens"]
    for key in ("colors", "typography", "shape", "layout", "spacing", "nav", "components", "motion", "media"):
        assert key in tokens, key
    assert tokens["colors"]["bg"].startswith("#")
    assert tokens["colors"]["ink"].startswith("#")
    assert bp["fidelity"]["method"] == "static"
    assert 0 <= bp["fidelity"]["score"] <= 1
    assert "browser_dom" not in bp["fidelity"]["signals"] or bp["fidelity"]["signals"]["rendered_dom"] is False
    assert bp["fidelity"]["missing"], "static analysis must report what it could not measure"
    recipe = reference.recipe_from_blueprint(bp)
    assert recipe["tokens"] == tokens
    assert recipe["hero"] in {"band", "gradient", "centered", "split", "terminal", "editorial", "poster", "resume"}


def test_saved_visual_report_passes_when_present():
    report_path = ROOT / "tests" / "eval" / "out" / "report.json"
    if not report_path.exists():
        pytest.skip("visual evaluation has not been run")
    report = json.loads(report_path.read_text())
    assert report["summary"]["fixtures"] == 10
    assert report["summary"]["browser_measured"] == report["summary"]["portfolios"]
    assert report["summary"]["checks_passed"] == report["summary"]["checks"]
    for row in report["results"]:
        assert row["passed"], (row["fixture"], [k for k, v in row["checks"].items() if not v])


@pytest.mark.parametrize("fixture", FIXTURES, ids=[f.stem for f in FIXTURES])
def test_blueprint_exposes_per_section_design_and_hero_composition(fixture):
    fetched = reference.FetchResult(final_url=f"https://fixture.test/{fixture.name}", html=fixture.read_text(), method="static")
    bp = reference.blueprint_from(fetched)
    tokens = bp["tokens"]
    design = tokens["layout"]["section_design"]
    assert design, "every analysed page must expose section-level design tokens"
    for section in bp["sections"]:
        if section["type"] in ("nav", "footer"):
            continue
        assert section["type"] in design, section["type"]
        assert section["design"] == design[section["type"]]
    hero = tokens["layout"]["hero_detail"]
    assert hero["composition"] in {"band", "split", "centered", "terminal", "sidebar", "poster", "editorial"}
    assert "align" in hero and "columns" in hero
    assert tokens["nav"]["style"] in {"top", "side", "none"}
    for key in ("button_radius", "button_radius_style", "card_radius", "card_radius_px", "card_shadow", "card_border"):
        assert key in tokens["components"], key
    assert "section_padding" in tokens["spacing"] or "density" in tokens["spacing"]


def test_landmark_header_and_hero_are_not_classified_as_content():
    html = """<!doctype html><html><head><style>
    body{background:#faf7f0;color:#181818;font-family:Georgia,serif}
    header{display:flex;height:72px} section{min-height:600px;padding:100px}
    h1{font-size:96px} .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px}
    </style></head><body>
    <header><nav><a href="#about">About</a><a href="#work">Work</a></nav></header>
    <section id="hero" class="hero"><h1>Building things for the web</h1>
      <p>Selected work and projects.</p></section>
    <section id="projects" class="projects"><h2>Projects</h2>
      <div class="grid"><article class="card">One</article><article class="card">Two</article></div></section>
    </body></html>"""
    dom = [
        {"tag": "header", "id": "", "cls": "site-head", "role": "", "heading": "", "text": "About Work", "height": 72, "top": 0},
        {"tag": "section", "id": "hero", "cls": "hero", "role": "", "heading": "Building things for the web", "text": "Selected work and projects.", "height": 620, "top": 72, "columns": "1fr 1fr", "cards": 0, "images": 0},
        {"tag": "section", "id": "projects", "cls": "projects", "role": "", "heading": "Projects", "text": "Projects One Two", "height": 560, "top": 692, "columns": "1fr 1fr", "cards": 2, "images": 0},
    ]
    fetched = reference.FetchResult(final_url="https://fixture.test/hero", html=html, method="browser", dom_sections=dom)
    bp = reference.blueprint_from(fetched)
    types = [s["type"] for s in bp["sections"]]
    assert "nav" not in types, "landmark navigation must not become a content section"
    assert bp["navigation"]["count"] == 2
    assert bp["tokens"]["nav"]["style"] in {"top", "none"}
    assert "intro" in types, types
    assert "projects" in types, types
    assert "content" not in types, f"header copy leaked into a content section: {types}"
    hero = bp["tokens"]["layout"]["hero_detail"]
    assert hero["composition"] in {"split", "centered", "editorial", "poster", "band", "terminal"}
    assert bp["tokens"]["layout"]["section_design"]["intro"]["columns"] >= 2
    assert bp["tokens"]["layout"]["section_design"]["projects"]["cards"] == 2
    assert bp["tokens"]["components"]["project_cards"] is True


def test_saved_visual_report_covers_multiple_cvs():
    report_path = ROOT / "tests" / "eval" / "out" / "report.json"
    if not report_path.exists():
        pytest.skip("visual evaluation has not been run")
    report = json.loads(report_path.read_text())
    assert report["summary"]["portfolios"] == len(report["results"])
    assert report["summary"]["portfolios"] >= 30
    cvs = {row["cv"] for row in report["results"]}
    assert len(cvs) >= 3, "fidelity must be measured against multiple CVs"
    for row in report["results"]:
        assert row["screenshots"].get("generated")
        assert row["screenshots"].get("reference")
        assert row["checks"].get("reference_renderer_used"), row["fixture"]
        assert row["checks"].get("mobile_no_overflow"), row["fixture"]
