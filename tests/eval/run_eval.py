"""Universal reference evaluation: analyse ten fixtures, generate portfolios
from fifteen CVs, capture reference + generated screenshots and compare
structure, typography, colour, spacing, components and responsive behaviour.

Run with the local app on :3000 and the eval fixture server on :8811:

    python3 tests/eval/run_eval.py
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
os.environ["PORTFOLIFY_TEST_ALLOW_LOCAL"] = "1"

from PIL import Image  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from server import content, reference, resume  # noqa: E402
from test_universal import CASES  # noqa: E402

FIXTURES = sorted((Path(__file__).parent / "references").glob("*.html"))
OUT = Path(__file__).parent / "out"
PORT = 8811
BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")


def serve_fixtures() -> socketserver.TCPServer:
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(Path(__file__).parent / "references"))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def plan_rows(plan):
    return [{"id": f"sec-{row['type']}", "type": row["type"], "label": row["label"], "visible": row["visible"]} for row in plan["sections"]]


def compose_order(plan, blueprint):
    visible = {s["type"] for s in plan["sections"] if s["visible"]}
    design = [t for t in (blueprint.get("section_order") or []) if t in visible]
    return list(dict.fromkeys(design + [s["type"] for s in plan["sections"] if s["visible"]]))


def build_portfolio(index: int, case: dict, bp: dict, recipe: dict) -> tuple[dict, dict]:
    parsed = resume.parse_resume_text(case["text"])
    plan = content.build_content_plan(parsed)
    order = compose_order(plan, bp)
    rows = []
    for row in plan_rows(plan):
        rows.append({**row, "visible": row["type"] in order})
    rows.sort(key=lambda r: (not r["visible"], order.index(r["type"]) if r["type"] in order else 99))
    theme_id = f"tpl-ref-eval-{Path(FIXTURES[index].stem).name}"
    portfolio = {
        "id": f"pf_eval_{index}",
        "name": f"Eval — {FIXTURES[index].stem} × {case['id']}",
        "theme": theme_id,
        "status": "draft",
        "slug": "",
        "profile": parsed["profile"],
        "skills": parsed["skills"],
        "projects": parsed["projects"],
        "experience": parsed["experience"],
        "education": parsed["education"],
        "certifications": parsed["certifications"],
        "achievements": parsed["achievements"],
        "publications": parsed["publications"],
        "research": parsed["research"],
        "leadership": parsed["leadership"],
        "extracurricular": parsed["extracurricular"],
        "sections": rows,
        "design": {},
        "contentPlan": plan,
        "blueprint": {
            **bp,
            "recipe": recipe,
            "themeId": theme_id,
            "paletteId": "reference",
            "name": f"Reference · {FIXTURES[index].stem}",
        },
    }
    return portfolio, {"case": case["id"], "expected_order": order}


def palette(img_path: Path, count: int = 6) -> list[tuple[int, int, int]]:
    img = Image.open(img_path).convert("RGB")
    # Compare the first viewport: it carries the design language (hero, nav,
    # background) without being dominated by below-the-fold white space.
    img = img.crop((0, 0, img.width, min(img.height, 900))).resize((320, 320))
    q = img.quantize(colors=count, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette() or []
    counts = sorted(q.getcolors() or [], reverse=True)
    out = []
    for n, idx in counts[:count]:
        if idx * 3 + 2 < len(pal):
            out.append(tuple(pal[idx * 3: idx * 3 + 3]))
    return out


def dist(a, b) -> float:
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def palette_distance(a_path: Path, b_path: Path) -> float:
    a, b = palette(a_path), palette(b_path)
    if not a or not b:
        return 999
    return sum(min(dist(x, y) for y in b) for x in a) / len(a)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    httpd = serve_fixtures()
    results = []
    # Analyse first: reference.analyze owns its own Playwright instance, and
    # the sync API cannot be nested inside the screenshot session below.
    analyses = []
    for fixture in FIXTURES:
        url = f"http://127.0.0.1:{PORT}/{fixture.name}"
        analyses.append(reference.analyze(url, allow_browser=True))
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None, args=["--no-sandbox"])
            for i, fixture in enumerate(FIXTURES):
                url = f"http://127.0.0.1:{PORT}/{fixture.name}"
                analysis = analyses[i]
                bp, recipe = analysis["blueprint"], analysis["recipe"]
                case = CASES[i % len(CASES)]
                portfolio, meta = build_portfolio(i, case, bp, recipe)
                workspace = {"version": 1, "portfolios": [portfolio], "activity": [], "settings": {"workspaceName": "Eval", "ownerName": "Eval"}}
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                pg = ctx.new_page()
                pg.add_init_script("localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(workspace)))
                pg.goto(f"{BASE}/#/preview/p/{portfolio['id']}", wait_until="networkidle")
                pg.wait_for_selector(".tp", timeout=20000)
                pg.add_style_tag(content="*{animation:none!important;transition:none!important}")
                pg.evaluate("""() => new Promise((resolve) => {
                  let y = 0;
                  const step = () => {
                    window.scrollTo(0, y);
                    y += 500;
                    if (y < document.documentElement.scrollHeight) setTimeout(step, 40);
                    else { window.scrollTo(0, 0); setTimeout(resolve, 250); }
                  };
                  step();
                })""")
                pg.wait_for_timeout(300)
                gen_path = OUT / f"{fixture.stem}-generated.png"
                pg.screenshot(path=str(gen_path), full_page=True)
                metrics = pg.evaluate(
                    """() => {
                    const tp = document.querySelector('.tp');
                    const h1 = document.querySelector('.tp-hero h1');
                    const card = document.querySelector('.tp-project');
                    const grid = document.querySelector('.tp-projects');
                    const cs = getComputedStyle(tp);
                    const hcs = h1 ? getComputedStyle(h1) : null;
                    return {
                      bg: cs.backgroundColor, bgImage: cs.backgroundImage,
                      font: hcs ? hcs.fontFamily : '', h1Size: hcs ? parseFloat(hcs.fontSize) : 0,
                      h1Weight: hcs ? hcs.fontWeight : '',
                      h1Transform: hcs ? hcs.textTransform : '',
                      cardRadius: card ? getComputedStyle(card).borderTopLeftRadius : '',
                      cardShadow: card ? getComputedStyle(card).boxShadow : '',
                      cardBorder: card ? getComputedStyle(card).borderTopColor : '',
                      projectCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
                      sectionPadding: getComputedStyle(document.querySelector('.tp-section')).paddingTop,
                      sections: [...document.querySelectorAll('.tp-section')].map(s => s.id),
                      className: tp.className,
                      overflow: document.documentElement.scrollWidth - window.innerWidth,
                      h2Color: (() => { const h = document.querySelector('.tp-section h2'); return h ? getComputedStyle(h).color : ''; })(),
                      pColor: (() => { const p = document.querySelector('.tp-section p'); return p ? getComputedStyle(p).color : ''; })(),
                      inkVar: cs.getPropertyValue('--pf-ink'), softVar: cs.getPropertyValue('--pf-soft'),
                      opacity: cs.opacity
                    };
                  }"""
                )
                ref_shot = OUT / f"{fixture.stem}-reference.png"
                rctx = browser.new_context(viewport={"width": 1440, "height": 900})
                rp = rctx.new_page()
                rp.goto(url, wait_until="networkidle")
                rp.add_style_tag(content="*{animation:none!important;transition:none!important}")
                rp.screenshot(path=str(ref_shot), full_page=True)
                rctx.close()
                # tablet and mobile
                responsive = {}
                for label, width in (("tablet", 820), ("mobile", 390)):
                    pg.set_viewport_size({"width": width, "height": 900})
                    pg.wait_for_timeout(350)
                    responsive[label] = pg.evaluate(
                        """() => ({
                          overflow: document.documentElement.scrollWidth - window.innerWidth,
                          cols: (() => { const g = document.querySelector('.tp-projects'); return g ? getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length : 0; })(),
                          navCollapsed: !!document.querySelector('.tp-mobile-menu') && getComputedStyle(document.querySelector('.tp-mobile-menu')).display !== 'none'
                        })"""
                    )
                    pg.screenshot(path=str(OUT / f"{fixture.stem}-{label}.png"), full_page=True)
                pg.set_viewport_size({"width": 1440, "height": 900})
                ctx.close()

                tokens = bp.get("tokens") or {}
                heading_family = (tokens.get("typography") or {}).get("heading_family") or ""
                gen_sections = metrics["sections"]
                expected_sections = meta["expected_order"]
                checks = {
                    "browser_measured": analysis["method"] == "browser",
                    "sections_rendered": gen_sections == expected_sections,
                    "background_matches": dist(_hex(metrics["bg"]), _hex(tokens.get("colors", {}).get("bg", "#000"))) <= 12,
                    "heading_font_matches": bool(heading_family) and heading_family.lower().split(",")[0].strip().strip('"') in metrics["font"].lower(),
                    "type_scale_plausible": bool(metrics["h1Size"]) and abs(metrics["h1Size"] - (tokens.get("typography", {}).get("heading_size") or metrics["h1Size"])) <= max(18, (tokens.get("typography", {}).get("heading_size") or 0) * 0.35),
                    "gradient_preserved": (not (tokens.get("colors", {}).get("gradient") or {}).get("enabled")) or "gradient" in metrics["bgImage"],
                    "desktop_columns": (len(portfolio["projects"]) < 2) or metrics["projectCols"] >= (2 if (tokens.get("layout", {}).get("columns") or 1) >= 2 else 1),
                    "radius_applied": (not metrics["cardRadius"]) or (not tokens.get("shape", {}).get("radius_px")) or metrics["cardRadius"].startswith(str(tokens["shape"]["radius_px"])) or metrics["cardRadius"] == "0px",
                    "nav_style_matches": f"tp-nav-{tokens.get('nav', {}).get('style', 'top')}" in metrics["className"],
                    "desktop_no_overflow": metrics["overflow"] <= 1,
                    "tablet_no_overflow": responsive["tablet"]["overflow"] <= 1,
                    "mobile_no_overflow": responsive["mobile"]["overflow"] <= 1,
                    "mobile_single_column": responsive["mobile"]["cols"] <= 1,
                    "mobile_nav_collapsed": responsive["mobile"]["navCollapsed"],
                }
                results.append({
                    "fixture": fixture.stem,
                    "url": url,
                    "cv": case["id"],
                    "method": analysis["method"],
                    "fidelity": bp.get("fidelity"),
                    "confidence": bp.get("confidence"),
                    "blueprint": {
                        "bg": tokens.get("colors", {}).get("bg"),
                        "ink": tokens.get("colors", {}).get("ink"),
                        "accent": tokens.get("colors", {}).get("accent"),
                        "heading_family": heading_family,
                        "heading_size": tokens.get("typography", {}).get("heading_size"),
                        "columns": tokens.get("layout", {}).get("columns"),
                        "radius_px": tokens.get("shape", {}).get("radius_px"),
                        "gradient": tokens.get("colors", {}).get("gradient", {}).get("enabled"),
                        "nav": tokens.get("nav", {}).get("style"),
                        "sections": bp.get("section_order"),
                    },
                    "generated": metrics,
                    "responsive": responsive,
                    "expected_order": expected_sections,
                    "palette_distance": round(palette_distance(ref_shot, gen_path), 1),
                    "checks": checks,
                    "passed": all(checks.values()),
                    "screenshots": {
                        "reference": str(ref_shot.relative_to(ROOT)),
                        "generated": str(gen_path.relative_to(ROOT)),
                        "tablet": str((OUT / f"{fixture.stem}-tablet.png").relative_to(ROOT)),
                        "mobile": str((OUT / f"{fixture.stem}-mobile.png").relative_to(ROOT)),
                    },
                })
                print(f"{fixture.stem:22s} method={analysis['method']:7s} pass={all(checks.values())} "
                      f"failed={[k for k, v in checks.items() if not v]} palette={results[-1]['palette_distance']}")
            browser.close()
    finally:
        httpd.shutdown()

    report = {
        "summary": {
            "fixtures": len(results),
            "passed": sum(1 for r in results if r["passed"]),
            "browser_measured": sum(1 for r in results if r["method"] == "browser"),
            "checks": sum(len(r["checks"]) for r in results),
            "checks_passed": sum(sum(1 for v in r["checks"].values() if v) for r in results),
            "mean_palette_distance": round(sum(r["palette_distance"] for r in results) / max(1, len(results)), 1),
        },
        "results": results,
    }
    (OUT / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report["summary"], indent=2))
    return 0 if report["summary"]["passed"] == len(results) else 1


def _hex(value: str) -> tuple[int, int, int]:
    value = (value or "").strip()
    if value.startswith("rgb"):
        nums = [int(float(x)) for x in value[value.find("(") + 1: value.find(")")].split(",")[:3]]
        return tuple(nums)  # type: ignore[return-value]
    value = value.lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    try:
        return tuple(int(value[i: i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]
    except ValueError:
        return (0, 0, 0)


if __name__ == "__main__":
    raise SystemExit(main())
