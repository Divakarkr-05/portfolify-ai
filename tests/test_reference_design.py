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
    assert report["summary"]["browser_measured"] == 10
    assert report["summary"]["checks_passed"] == report["summary"]["checks"]
    for row in report["results"]:
        assert row["passed"], (row["fixture"], [k for k, v in row["checks"].items() if not v])
