"""Universal reference evaluation.

Analyses ten structurally different reference fixtures, generates portfolios
from multiple real CVs for every reference, then compares the generated page
with the reference across background, layout, typography, colour, components,
section hierarchy and responsive behaviour.

Run with the local app on :3000:

    python3 tests/eval/run_eval.py                 # 3 CVs per reference
    EVAL_ALL_CVS=1 python3 tests/eval/run_eval.py  # all CVs
"""
from __future__ import annotations

import functools
import http.server
import json
import re
import os
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
os.environ["PORTFOLIFY_TEST_ALLOW_LOCAL"] = "1"

from PIL import Image, ImageDraw  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from server import content, reference, resume  # noqa: E402
from test_universal import CASES  # noqa: E402

FIXTURES = sorted((Path(__file__).parent / "references").glob("*.html"))
OUT = Path(__file__).parent / "out"
PORT = 8811
BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
CV_LIMIT = len(CASES) if os.getenv("EVAL_ALL_CVS") == "1" else min(3, len(CASES))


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


def build_portfolio(fixture: Path, case: dict, bp: dict, recipe: dict) -> tuple[dict, dict]:
    parsed = resume.parse_resume_text(case["text"])
    plan = content.build_content_plan(parsed)
    order = compose_order(plan, bp)
    rows = []
    for row in plan_rows(plan):
        rows.append({**row, "visible": row["type"] in order})
    rows.sort(key=lambda r: (not r["visible"], order.index(r["type"]) if r["type"] in order else 99))
    theme_id = f"tpl-ref-eval-{fixture.stem}-{case['id']}"
    portfolio = {
        "id": f"pf_eval_{fixture.stem}_{case['id']}".replace("-", "_"),
        "name": f"Eval — {fixture.stem} × {case['id']}",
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
            "name": f"Reference · {fixture.stem}",
        },
    }
    return portfolio, {"case": case["id"], "expected_order": order}


def palette(img_path: Path, count: int = 6) -> list[tuple[int, int, int]]:
    img = Image.open(img_path).convert("RGB")
    img = img.crop((0, 0, img.width, min(img.height, 900))).resize((320, 320))
    q = img.quantize(colors=count, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette() or []
    counts = sorted(q.getcolors() or [], reverse=True)
    out = []
    for _n, idx in counts[:count]:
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


def _hex(value: str) -> tuple[int, int, int]:
    value = (value or "").strip()
    if value.startswith("rgb"):
        nums = [int(float(x)) for x in value[value.find("(") + 1: value.find(")")].split(",")[:3]]
        return tuple(nums)  # type: ignore[return-value]
    value = value.lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    try:
        return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)
    except ValueError:
        return (0, 0, 0)


METRICS_JS = """() => {
  const root = document.querySelector('.rp, .tp');
  if (!root) return null;
  const hero = document.querySelector('.rp-hero, .tp-hero');
  const h1 = hero ? hero.querySelector('h1') : document.querySelector('h1');
  const h2 = document.querySelector('.rp-section h2, .tp-section h2');
  const card = document.querySelector('.rp-project, .tp-project');
  const grid = document.querySelector('.rp-project-grid, .tp-projects');
  const section = document.querySelector('.rp-section, .tp-section');
  const nav = document.querySelector('.rp-nav, .tp-top');
  const body = document.querySelector('.rp-section p, .tp-section p');
  const cs = getComputedStyle(root);
  const hs = h1 ? getComputedStyle(h1) : null;
  const h2s = h2 ? getComputedStyle(h2) : null;
  const ns = nav ? getComputedStyle(nav) : null;
  return {
    renderer: root.className,
    isReferenceRenderer: root.classList.contains('rp'),
    heroClass: hero ? hero.className : '',
    heroComposition: hero ? (hero.className.match(/rp-hero-([a-z]+)/) || [])[1] || '' : '',
    heroAlign: hero ? getComputedStyle(hero).textAlign : '',
    heroBg: hero ? getComputedStyle(hero).backgroundColor : '',
    heroBgImage: hero ? getComputedStyle(hero).backgroundImage : '',
    bg: cs.backgroundColor, bgImage: cs.backgroundImage,
    bgType: root.getAttribute('data-background-type') || '',
    bgAttachment: cs.backgroundAttachment, bgSize: cs.backgroundSize,
    bgBlend: cs.backgroundBlendMode,
    sectionBgImages: [...document.querySelectorAll('.rp-section, .tp-section')].map(s => getComputedStyle(s).backgroundImage),
    navBg: (() => { const n = document.querySelector('.rp-nav, .tp-top'); return n ? getComputedStyle(n).backgroundColor : ''; })(),
    navBackdrop: (() => { const n = document.querySelector('.rp-nav, .tp-top'); return n ? getComputedStyle(n).backdropFilter : ''; })(),
    cardBg: (() => { const c = document.querySelector('.rp-project, .tp-project'); return c ? getComputedStyle(c).backgroundColor : ''; })(),
    cardBackdrop: (() => { const c = document.querySelector('.rp-project, .tp-project'); return c ? getComputedStyle(c).backdropFilter : ''; })(),
    ink: cs.color, accent: cs.getPropertyValue('--rp-accent') || cs.getPropertyValue('--pf-accent'),
    font: hs ? hs.fontFamily : '', bodyFont: body ? getComputedStyle(body).fontFamily : '',
    h1Size: hs ? parseFloat(hs.fontSize) : 0,
    h1Weight: hs ? hs.fontWeight : '',
    h1Transform: hs ? hs.textTransform : '',
    h1Tracking: hs ? hs.letterSpacing : '',
    h2Size: h2s ? parseFloat(h2s.fontSize) : 0,
    h2Transform: h2s ? h2s.textTransform : '',
    cardRadius: card ? getComputedStyle(card).borderTopLeftRadius : '',
    cardShadow: card ? getComputedStyle(card).boxShadow : '',
    cardBorder: card ? getComputedStyle(card).borderTopColor : '',
    buttonRadius: (() => { const b = document.querySelector('.rp-btn, .tp-btn'); return b ? getComputedStyle(b).borderTopLeftRadius : ''; })(),
    projectCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
    sectionPadding: section ? getComputedStyle(section).paddingTop : '',
    sectionBackgrounds: [...document.querySelectorAll('.rp-section, .tp-section')].map(s => getComputedStyle(s).backgroundColor),
    sections: [...document.querySelectorAll('.rp-section, .tp-section')].map(s => s.id),
    navClass: nav ? nav.className : '',
    navRadius: ns ? ns.borderTopLeftRadius : '',
    navPosition: ns ? ns.position : '',
    className: root.className,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    h2Color: h2 ? getComputedStyle(h2).color : '',
    pColor: body ? getComputedStyle(body).color : '',
    inkVar: cs.getPropertyValue('--rp-ink') || cs.getPropertyValue('--pf-ink'),
    opacity: cs.opacity
  };
}"""

RESPONSIVE_JS = """() => ({
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  cols: (() => { const g = document.querySelector('.rp-project-grid, .tp-projects'); return g ? getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length : 0; })(),
  heroCols: (() => { const h = document.querySelector('.rp-hero, .tp-hero'); return h ? getComputedStyle(h).gridTemplateColumns.split(' ').filter(Boolean).length : 0; })(),
  h1Size: (() => { const h = document.querySelector('.rp-hero h1, .tp-hero h1'); return h ? parseFloat(getComputedStyle(h).fontSize) : 0; })(),
  navCollapsed: !!document.querySelector('.rp-mobile-menu, .tp-mobile-menu') && getComputedStyle(document.querySelector('.rp-mobile-menu, .tp-mobile-menu')).display !== 'none'
})"""


def build_comparison_sheet(results: list[dict], path: Path) -> None:
    """One reference/generated pair per fixture, labelled, for visual review."""
    first = {}
    for row in results:
        first.setdefault(row["fixture"], row)
    if not first:
        return
    width = 340
    rows_img = []
    for fixture, row in first.items():
        ref = Image.open(ROOT / row["screenshots"]["reference"]).convert("RGB")
        gen = Image.open(ROOT / row["screenshots"]["generated"]).convert("RGB")
        def fit(im):
            ratio = width / im.width
            return im.resize((width, min(1800, int(im.height * ratio))), Image.LANCZOS)
        a, b = fit(ref), fit(gen)
        h = max(a.height, b.height) + 34
        cell = Image.new("RGB", (width * 2 + 12, h), "#111111")
        cell.paste(a, (0, 30))
        cell.paste(b, (width + 12, 30))
        draw = ImageDraw.Draw(cell)
        draw.text((6, 8), f"{fixture} · reference", fill="#f4f0e8")
        draw.text((width + 18, 8), f"{fixture} · generated ({row['cv']})", fill="#f4f0e8")
        rows_img.append(cell)
    sheet = Image.new("RGB", (width * 2 + 12, sum(im.height + 10 for im in rows_img)), "#111111")
    y = 0
    for im in rows_img:
        sheet.paste(im, (0, y))
        y += im.height + 10
    sheet.save(path)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    httpd = serve_fixtures()
    results = []
    analyses = []
    for fixture in FIXTURES:
        analyses.append(reference.analyze(f"http://127.0.0.1:{PORT}/{fixture.name}", allow_browser=True))
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None, args=["--no-sandbox"])
            for i, fixture in enumerate(FIXTURES):
                url = f"http://127.0.0.1:{PORT}/{fixture.name}"
                analysis = analyses[i]
                bp, recipe = analysis["blueprint"], analysis["recipe"]
                tokens = bp.get("tokens") or {}
                ref_shot = OUT / f"{fixture.stem}-reference.png"
                rctx = browser.new_context(viewport={"width": 1440, "height": 900})
                rp = rctx.new_page()
                rp.goto(url, wait_until="networkidle")
                rp.add_style_tag(content="*{animation:none!important;transition:none!important}")
                rp.screenshot(path=str(ref_shot), full_page=True)
                rctx.close()
                for case in CASES[:CV_LIMIT]:
                    portfolio, meta = build_portfolio(fixture, case, bp, recipe)
                    workspace = {"version": 1, "portfolios": [portfolio], "activity": [], "settings": {"workspaceName": "Eval", "ownerName": "Eval"}}
                    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                    pg = ctx.new_page()
                    pg.add_init_script("localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(workspace)))
                    pg.goto(f"{BASE}/#/preview/p/{portfolio['id']}", wait_until="networkidle")
                    pg.wait_for_selector(".tp, .rp", timeout=20000)
                    pg.add_style_tag(content="*{animation:none!important;transition:none!important}")
                    pg.evaluate("""() => new Promise((resolve) => {
                      let y = 0;
                      const step = () => {
                        window.scrollTo(0, y);
                        y += 500;
                        if (y < document.documentElement.scrollHeight) setTimeout(step, 40);
                        else { window.scrollTo(0, 0); setTimeout(resolve, 220); }
                      };
                      step();
                    })""")
                    pg.wait_for_timeout(250)
                    stem = f"{fixture.stem}-{case['id']}"
                    gen_path = OUT / f"{stem}-generated.png"
                    pg.screenshot(path=str(gen_path), full_page=True)
                    metrics = pg.evaluate(METRICS_JS)
                    responsive = {}
                    for label, width in (("tablet", 820), ("mobile", 390)):
                        pg.set_viewport_size({"width": width, "height": 900})
                        pg.wait_for_timeout(300)
                        responsive[label] = pg.evaluate(RESPONSIVE_JS)
                        pg.screenshot(path=str(OUT / f"{stem}-{label}.png"), full_page=True)
                    ctx.close()

                    heading_family = (tokens.get("typography") or {}).get("heading_family") or ""
                    body_family = (tokens.get("typography") or {}).get("body_family") or heading_family
                    gen_sections = metrics["sections"]
                    expected_sections = meta["expected_order"]
                    expected_bg = tokens.get("colors", {}).get("bg", "#000")
                    expected_h1 = tokens.get("typography", {}).get("heading_size") or metrics["h1Size"]
                    expected_h2 = tokens.get("typography", {}).get("h2_size") or metrics["h2Size"]
                    expected_hero = tokens.get("layout", {}).get("hero_detail", {}).get("composition") or ""
                    expected_nav = tokens.get("nav", {}).get("style", "top")
                    section_designs = tokens.get("layout", {}).get("section_design", {}) or {}
                    expected_section_bgs = {
                        (d.get("background") or "").lower()
                        for d in section_designs.values()
                        if d.get("background")
                    }
                    generated_section_bgs = {b for b in ([metrics.get("heroBg")] + metrics["sectionBackgrounds"]) if b and b not in ("rgba(0, 0, 0, 0)", "transparent")}
                    bg_model = tokens.get("backgrounds") or bp.get("backgrounds") or {}
                    global_bg = bg_model.get("global") or {}
                    bg_type = global_bg.get("type") or "solid"
                    bg_validation = bg_model.get("validation") or {}
                    expected_gradients = global_bg.get("gradients") or []
                    expected_images = global_bg.get("images") or []
                    expected_section_css = {
                        (d.get("backgrounds") or {}).get("css") or ""
                        for d in section_designs.values()
                        if (d.get("backgrounds") or {}).get("css")
                    }
                    generated_section_images = [b for b in ([metrics.get("heroBgImage")] + metrics.get("sectionBgImages", [])) if b and b != "none"]
                    def _alpha(value):
                        m = re.search(r"rgba\([^)]*,\s*([\d.]+)\s*\)", str(value or ""))
                        return float(m.group(1)) if m else 1.0
                    nav_alpha = _alpha(tokens.get("nav", {}).get("background_css") or tokens.get("nav", {}).get("background"))
                    complex_bg = bg_type in ("gradient", "layered", "image", "video", "particles", "animated")
                    checks = {
                        "browser_measured": analysis["method"] == "browser",
                        "reference_renderer_used": metrics["isReferenceRenderer"],
                        "sections_rendered": gen_sections == expected_sections,
                        "background_matches": dist(_hex(metrics["bg"]), _hex(expected_bg)) <= 12,
                        "gradient_preserved": (not (tokens.get("colors", {}).get("gradient") or {}).get("enabled")) or "gradient" in metrics["bgImage"],
                        "background_type_matches": metrics["bgType"] == bg_type or (complex_bg and metrics["bgType"] in ("layered", "gradient", "image", "particles", "animated", "video")),
                        "background_layers_preserved": (not complex_bg) or ("gradient" in metrics["bgImage"] or "url(" in metrics["bgImage"] or metrics["bgType"] == "particles" or metrics["bgType"] == "animated"),
                        "background_gradient_count": len(expected_gradients) <= 1 or metrics["bgImage"].count("gradient") >= min(2, len(expected_gradients)),
                        "background_image_preserved": (not expected_images) or "url(" in metrics["bgImage"],
                        "background_fixed_preserved": (not global_bg.get("fixed")) or "fixed" in str(metrics["bgAttachment"]),
                        "section_backgrounds_preserved": (not expected_section_bgs) or bool(generated_section_bgs),
                        "section_background_layers_preserved": (not expected_section_css) or bool(generated_section_images),
                        "background_visual_validation": bool(bg_validation.get("consistent", True)),
                        "transparent_nav_preserved": (nav_alpha >= 0.99) or metrics["navBg"] in ("", "transparent", "rgba(0, 0, 0, 0)") or _alpha(metrics["navBg"]) < 0.99,
                        "card_surface_preserved": (not bg_model.get("cards")) or metrics["cardBg"] not in ("rgba(0, 0, 0, 0)", "transparent"),
                        "heading_font_matches": bool(heading_family) and heading_family.lower().split(",")[0].strip().strip('"') in metrics["font"].lower(),
                        "body_font_matches": bool(body_family) and body_family.lower().split(",")[0].strip().strip('"') in metrics["bodyFont"].lower(),
                        "type_scale_plausible": bool(metrics["h1Size"]) and abs(metrics["h1Size"] - expected_h1) <= max(18, expected_h1 * 0.35),
                        "h2_scale_plausible": (not metrics["h2Size"]) or abs(metrics["h2Size"] - expected_h2) <= max(10, expected_h2 * 0.6),
                        "heading_weight_matches": (not tokens.get("typography", {}).get("weight")) or str(metrics["h1Weight"]) == str(tokens["typography"]["weight"]),
                        "uppercase_matches": bool(tokens.get("typography", {}).get("uppercase")) == (metrics["h1Transform"] == "uppercase"),
                        "hero_composition_matches": (not expected_hero) or metrics["heroComposition"] == expected_hero,
                        "hero_alignment_matches": (not tokens.get("layout", {}).get("hero_detail", {}).get("align")) or metrics["heroAlign"] == tokens["layout"]["hero_detail"]["align"],
                        "desktop_columns": (len(portfolio["projects"]) < 2) or metrics["projectCols"] >= (2 if (tokens.get("layout", {}).get("columns") or 1) >= 2 else 1),
                        "radius_applied": (not metrics["cardRadius"]) or (not tokens.get("shape", {}).get("radius_px")) or metrics["cardRadius"] == f"{tokens.get('components', {}).get('card_radius_px')}px" or metrics["cardRadius"].startswith(str(tokens["shape"]["radius_px"])) or metrics["cardRadius"] == "0px",
                        "button_radius_applied": (not metrics["buttonRadius"]) or (tokens.get("components", {}).get("button_radius") is None) or metrics["buttonRadius"] in ("0px", f"{tokens['components']['button_radius']}px"),
                        "nav_style_matches": f"rp-nav-{expected_nav}" in metrics["className"] or f"tp-nav-{expected_nav}" in metrics["className"],
                        "nav_surface_matches": (not tokens.get("nav", {}).get("background")) or dist(_hex(metrics["navBg"]), _hex(tokens["nav"]["background"])) <= 20,
                        "spacing_preserved": (not tokens.get("spacing", {}).get("section_padding")) or abs(float(metrics["sectionPadding"].replace("px", "") or 0) - tokens["spacing"]["section_padding"]) <= max(16, tokens["spacing"]["section_padding"] * 0.45),
                        "desktop_no_overflow": metrics["overflow"] <= 1,
                        "tablet_no_overflow": responsive["tablet"]["overflow"] <= 1,
                        "mobile_no_overflow": responsive["mobile"]["overflow"] <= 1,
                        "mobile_single_column": responsive["mobile"]["cols"] <= 1,
                        "mobile_hero_stacked": responsive["mobile"]["heroCols"] <= 1,
                        "mobile_heading_scaled": responsive["mobile"]["h1Size"] <= metrics["h1Size"] + 1,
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
                            "body_family": body_family,
                            "heading_size": tokens.get("typography", {}).get("heading_size"),
                            "h2_size": tokens.get("typography", {}).get("h2_size"),
                            "columns": tokens.get("layout", {}).get("columns"),
                            "hero": expected_hero,
                            "radius_px": tokens.get("shape", {}).get("radius_px"),
                            "gradient": tokens.get("colors", {}).get("gradient", {}).get("enabled"),
                            "background_type": bg_type,
                            "background_layers": len(global_bg.get("layers") or []),
                            "background_gradients": len(expected_gradients),
                            "background_images": len(expected_images),
                            "background_fixed": bool(global_bg.get("fixed")),
                            "background_validation": bg_validation,
                            "nav": expected_nav,
                            "sections": bp.get("section_order"),
                            "section_designs": section_designs,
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
                            "tablet": str((OUT / f"{stem}-tablet.png").relative_to(ROOT)),
                            "mobile": str((OUT / f"{stem}-mobile.png").relative_to(ROOT)),
                        },
                    })
                    print(f"{fixture.stem:22s} cv={case['id']:20s} pass={all(checks.values())} "
                          f"failed={[k for k, v in checks.items() if not v]} palette={results[-1]['palette_distance']}")
            browser.close()
    finally:
        httpd.shutdown()

    build_comparison_sheet(results, OUT / "comparison-sheet.png")
    report = {
        "summary": {
            "fixtures": len(FIXTURES),
            "portfolios": len(results),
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


if __name__ == "__main__":
    raise SystemExit(main())
