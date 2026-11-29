"""Real-website pipeline audit: original site -> blueprint -> generated portfolio.

Unlike run_eval.py (which checks generated output against the blueprint), this
script records what the analyser extracted from *real* public websites so the
blueprint itself can be compared with the rendered original. It produces, per
site and CV:

  out/real/<site>-original.png      the reference page at 1440px
  out/real/<site>-<cv>-generated.png the generated portfolio at 1440px
  out/real/<site>-pair.png          side-by-side comparison
  out/real/summary.json             extracted blueprint facts per site

Usage (local app on :3000):
    python3 tests/eval/real_sites.py [label] [url ...]
The label (default "after") is used as a filename prefix so before/after runs
can be kept side by side.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(Path(__file__).parent))

from PIL import Image, ImageDraw  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from server import reference  # noqa: E402
from test_universal import CASES  # noqa: E402
from run_eval import build_portfolio  # noqa: E402

BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
OUT = Path(__file__).parent / "out" / "real"
DEFAULT_SITES = [
    "https://brittanychiang.com",
    "https://paco.me",
    "https://www.joshwcomeau.com",
    "https://rauno.me",
    "https://leerob.com",
]
CV_IDS = [c.strip() for c in os.getenv("REAL_CVS", "experienced-software,designer").split(",") if c.strip()]


def slug(url: str) -> str:
    return url.split("//", 1)[-1].strip("/").replace("www.", "").replace("/", "_").replace(".", "-")


def summarise(bp: dict) -> dict:
    tk = bp.get("tokens") or {}
    lay = tk.get("layout") or {}
    comps = bp.get("components") or {}
    return {
        "method": bp.get("method"),
        "sections": [s["type"] for s in bp.get("sections") or []],
        "nav": (bp.get("navigation") or {}).get("style"),
        "nav_items": (bp.get("navigation") or {}).get("items"),
        "layout_system": (bp.get("layout") or {}).get("system"),
        "columns": (bp.get("layout") or {}).get("columns"),
        "page_layout": lay.get("page") or {},
        "hero": (lay.get("hero_detail") or {}).get("composition"),
        "hero_media": (lay.get("hero_detail") or {}).get("media_side"),
        "heading_font": (bp.get("typography") or {}).get("heading_family"),
        "body_font": (bp.get("typography") or {}).get("body_family"),
        "font_evidence": (tk.get("typography") or {}).get("evidence"),
        "background_type": (tk.get("colors") or {}).get("background_type"),
        "background_css": ((bp.get("backgrounds") or {}).get("global") or {}).get("css", "")[:240],
        "background_validation": ((bp.get("backgrounds") or {}).get("validation") or {}).get("note"),
        "bg": (bp.get("colors") or {}).get("background"),
        "accent": (bp.get("colors") or {}).get("accent"),
        "buttons": (comps.get("buttons") or {}).get("count"),
        "cards": (comps.get("cards") or {}).get("count"),
        "card_style": (comps.get("cards") or {}).get("style"),
        "warnings": bp.get("warnings") or [],
    }


def pair(a_path: Path, b_path: Path, out: Path, title_a: str, title_b: str) -> None:
    width = 560
    def fit(path):
        im = Image.open(path).convert("RGB")
        ratio = width / im.width
        return im.resize((width, min(2200, int(im.height * ratio))), Image.LANCZOS)
    a, b = fit(a_path), fit(b_path)
    h = max(a.height, b.height) + 36
    sheet = Image.new("RGB", (width * 2 + 16, h), "#111111")
    sheet.paste(a, (0, 34))
    sheet.paste(b, (width + 16, 34))
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), title_a, fill="#f4f0e8")
    d.text((width + 24, 10), title_b, fill="#f4f0e8")
    sheet.save(out)


def main() -> int:
    args = sys.argv[1:]
    label = args[0] if args and not args[0].startswith("http") else "after"
    sites = [a for a in args if a.startswith("http")] or DEFAULT_SITES
    OUT.mkdir(parents=True, exist_ok=True)
    cases = [c for c in CASES if c["id"] in CV_IDS] or CASES[:2]
    summary = {}
    analyses = {}
    # Analyse first: reference.analyze() starts its own Playwright instance and
    # the sync API cannot be nested inside another sync_playwright() context.
    for url in sites:
        started = time.time()
        try:
            analyses[url] = reference.analyze(url, allow_browser=True)
        except Exception as exc:  # pragma: no cover - network dependent
            summary[url] = {"error": repr(exc)[:300]}
            print("ERR", url, exc)
            continue
        bp = analyses[url]["blueprint"]
        facts = summarise(bp)
        facts["seconds"] = round(time.time() - started, 1)
        summary[url] = facts
        (OUT / f"{label}-{slug(url)}-blueprint.json").write_text(json.dumps({k: v for k, v in bp.items() if k != "preview"}, indent=1)[:400000])
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None, args=["--no-sandbox"])
        for url in sites:
            if url not in analyses:
                continue
            name = slug(url)
            bp, recipe = analyses[url]["blueprint"], analyses[url]["recipe"]
            facts = summary[url]
            orig = OUT / f"{name}-original.png"
            if not orig.exists():
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                pg = ctx.new_page()
                try:
                    pg.goto(url, wait_until="domcontentloaded", timeout=25000)
                    try:
                        pg.wait_for_load_state("networkidle", timeout=6000)
                    except Exception:
                        pass
                    pg.mouse.move(720, 420)
                    pg.wait_for_timeout(800)
                    pg.screenshot(path=str(orig), full_page=False)
                finally:
                    ctx.close()
            for case in cases:
                fixture = Path(name)
                portfolio, _meta = build_portfolio(fixture, case, bp, recipe)
                workspace = {"version": 1, "portfolios": [portfolio], "activity": [], "settings": {"workspaceName": "Real", "ownerName": "Real"}}
                ctx = browser.new_context(viewport={"width": 1440, "height": 900})
                pg = ctx.new_page()
                pg.add_init_script("localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(workspace)))
                pg.goto(f"{BASE}/#/preview/p/{portfolio['id']}", wait_until="networkidle")
                pg.wait_for_selector(".tp, .rp", timeout=20000)
                pg.wait_for_timeout(700)
                gen = OUT / f"{label}-{name}-{case['id']}-generated.png"
                pg.screenshot(path=str(gen), full_page=False)
                facts.setdefault("generated", {})[case["id"]] = pg.evaluate("""() => {
                  const root = document.querySelector('.rp, .tp');
                  const h1 = document.querySelector('.rp-hero h1, .tp-hero h1, h1');
                  const grid = document.querySelector('.rp-project-grid');
                  return {
                    classes: root ? root.className : '',
                    layout: root ? root.getAttribute('data-reference-layout') : '',
                    shell: root ? root.getAttribute('data-page-layout') : '',
                    bgType: root ? root.getAttribute('data-background-type') : '',
                    bgImage: root ? getComputedStyle(root).backgroundImage.slice(0, 200) : '',
                    font: h1 ? getComputedStyle(h1).fontFamily : '',
                    projectCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
                    overflow: document.documentElement.scrollWidth - window.innerWidth,
                  };
                }""")
                ctx.close()
                if case is cases[0]:
                    pair(orig, gen, OUT / f"{label}-{name}-pair.png", f"original · {url}", f"generated ({label}) · {case['id']}")
            print(json.dumps({"url": url, **{k: v for k, v in facts.items() if k != "generated"}}))
        browser.close()
    (OUT / f"{label}-summary.json").write_text(json.dumps(summary, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
