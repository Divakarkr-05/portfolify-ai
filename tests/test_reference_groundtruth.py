"""Ground-truth regression tests for reference-website analysis.

Unlike tests/eval/run_eval.py (which checks generated output against the
blueprint it was given), these tests compare the *extracted blueprint* with
facts known to be true about the fixture page, and then check that those facts
reach the generated portfolio DOM.

The fixtures in tests/eval/groundtruth/ deliberately use utility or obfuscated
class names (no "card", "project", "nav", "section"...), hashed webfont names,
sr-only headings, positioned hover overlays, pointer-driven spotlights and
Tailwind-style system/emoji font stacks: the patterns that real sites use and
that the previous class-name heuristics missed.
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import shutil
import sys
import threading
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "tests" / "eval"))

from server import reference  # noqa: E402

GT = ROOT / "tests" / "eval" / "groundtruth"
BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")


# ---------------------------------------------------------------------------
# Unit tests: font name decoding and system stacks
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "raw,expected",
    [
        ("__inter_20b187", "Inter"),
        ("__Space_Grotesk_4a1b2c", "Space Grotesk"),
        ("var(--font-geist-sans)", "Geist"),
        ("Inter", ""),
    ],
)
def test_decode_font_name(raw, expected):
    assert reference.decode_font_name(raw) == expected


@pytest.mark.parametrize(
    "stack,expected",
    [
        ('__inter_20b187, __inter_Fallback_20b187, ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji"', "Inter"),
        ('ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"', ""),
        ('-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', ""),
        ('"Apple Color Emoji", "Fixture Serif", Georgia, serif', "Fixture Serif"),
        ('"Newsreader", Georgia, serif', "Newsreader"),
    ],
)
def test_readable_font_family_never_reports_emoji_or_os_fallbacks(stack, expected):
    assert reference.readable_font_family(stack) == expected


def test_system_generic():
    assert reference.system_generic("ui-serif, Georgia, serif") == "serif"
    assert reference.system_generic("ui-monospace, monospace") == "mono"
    assert reference.system_generic("system-ui, sans-serif") == "sans"


def test_decorative_overlays_detects_pointer_spotlight_and_blur_glow():
    computed = {
        "pointer_probe": [864, 360],
        "structure": {
            "viewport": {"width": 1440, "height": 900},
            "page_height": 4000,
            "decorative": [
                {
                    "source": "div.fixed.inset-0", "tag": "div", "position": "fixed",
                    "image": "radial-gradient(600px at 864px 360px, rgba(29, 78, 216, 0.15), rgba(0, 0, 0, 0) 80%)",
                    "color": "rgba(0, 0, 0, 0)", "blur": False, "filter": "none", "opacity": "1", "blend": "normal",
                    "z_index": "30", "pointer_events": "none", "top": 0, "left": 0, "width": 1440, "height": 900, "full_screen": True,
                },
                {
                    "source": "div.blob", "tag": "div", "position": "absolute", "image": "",
                    "color": "rgb(192, 132, 252)", "blur": True, "filter": "blur(90px)", "opacity": "0.45", "blend": "normal",
                    "z_index": "auto", "pointer_events": "none", "top": -120, "left": 1000, "width": 520, "height": 520, "full_screen": False,
                },
            ],
        },
    }
    layers = reference.decorative_overlays(computed)
    effects = {l.get("role_effect") for l in layers}
    assert "pointer-spotlight" in effects
    assert "blur-glow" in effects
    spot = next(l for l in layers if l.get("role_effect") == "pointer-spotlight")
    assert spot["pointer"] is True
    assert "var(--rp-mx" in spot["pointer_css"] and "var(--rp-my" in spot["pointer_css"]


# ---------------------------------------------------------------------------
# Browser ground truth
# ---------------------------------------------------------------------------
def _chromium_available() -> bool:
    return bool(os.getenv("CHROMIUM_PATH") or shutil.which("chromium") or shutil.which("chromium-browser"))


@pytest.fixture(scope="module")
def gt_server():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):  # noqa: D401 - silence test output
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(GT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


@pytest.fixture(scope="module")
def analysed(gt_server):
    if not _chromium_available():
        pytest.skip("Chromium is required for rendered ground-truth analysis")
    previous = os.environ.get("PORTFOLIFY_TEST_ALLOW_LOCAL")
    os.environ["PORTFOLIFY_TEST_ALLOW_LOCAL"] = "1"
    try:
        out = {}
        for name in ("gt-split", "gt-grid", "gt-serif", "gt-aside", "gt-minimal", "gt-display", "gt-mark", "gt-frame"):
            result = reference.analyze(f"{gt_server}/{name}.html", allow_browser=True)
            out[name] = result
        return out
    finally:
        if previous is None:
            os.environ.pop("PORTFOLIFY_TEST_ALLOW_LOCAL", None)
        else:
            os.environ["PORTFOLIFY_TEST_ALLOW_LOCAL"] = previous


def test_split_page_shell_is_measured_from_geometry(analysed):
    bp = analysed["gt-split"]["blueprint"]
    assert bp["method"] == "browser"
    page = bp["layout"]["page"]
    assert page["type"] == "split"
    assert page["intro_column"] == "left" and page["sticky"] == "left"
    assert 40 <= page["ratios"][0] <= 52
    assert bp["layout"]["system"] == "split-page"
    assert bp["layout"]["columns"] == 2
    assert bp["navigation"]["style"] == "side"
    assert bp["navigation"]["placement"] == "column"
    assert bp["tokens"]["layout"]["hero_detail"]["composition"] == "split-page"


def test_hashed_webfont_resolves_to_real_family(analysed):
    bp = analysed["gt-split"]["blueprint"]
    assert bp["typography"]["heading_family"] == "Carlito"
    assert bp["tokens"]["typography"]["evidence"]["heading"]["source"] == "webfont-loaded"


def test_sections_from_anchor_targets_and_sr_only_headings(analysed):
    types = [s["type"] for s in analysed["gt-split"]["blueprint"]["sections"]]
    assert types[:3] == ["about", "experience", "projects"]


def test_hover_surface_cards_meta_column_and_left_media(analysed):
    bp = analysed["gt-split"]["blueprint"]
    cards = bp["components"]["cards"]
    assert cards["count"] >= 7 and cards["style"] == "hover"
    items = bp["tokens"]["layout"]["items"]
    assert items["experience"]["hover_surface"] and items["experience"]["meta_column"]
    assert items["experience"]["tags"] is True
    assert items["projects"]["media"] and items["projects"]["media_side"] == "left"
    headings = bp["tokens"]["layout"]["headings"]
    assert headings["measured"] and not headings["numbered"]
    assert headings["visible"] < headings["total"]


def test_pointer_spotlight_background_is_layered(analysed):
    bg = analysed["gt-split"]["blueprint"]["backgrounds"]["global"]
    assert bg["type"] == "layered"
    assert bg["color"] == "#0f172a"
    spot = [l for l in bg["layers"] if l.get("pointer")]
    assert spot and "var(--rp-mx" in spot[0]["pointer_css"]


def test_system_emoji_stack_is_not_reported_as_emoji_font(analysed):
    bp = analysed["gt-grid"]["blueprint"]
    fam = bp["typography"]["heading_family"]
    assert "emoji" not in fam.lower()
    assert fam == "system sans"
    assert bp["tokens"]["typography"]["system_stack"] is True


def test_div_soup_grid_cards_buttons_nav_and_glow(analysed):
    bp = analysed["gt-grid"]["blueprint"]
    cards = bp["components"]["cards"]
    assert cards["count"] == 6 and cards["style"] == "boxed"
    projects = bp["tokens"]["layout"]["items"]["projects"]
    assert projects["columns"] == 3 and projects["boxed"]
    assert bp["components"]["buttons"]["count"] == 2
    assert bp["navigation"]["style"] == "top" and bp["navigation"]["count"] == 4
    assert {"projects", "about", "contact"} <= {s["type"] for s in bp["sections"]}
    effects = {l.get("role_effect") for l in bp["backgrounds"]["global"]["layers"]}
    assert "blur-glow" in effects


def test_serif_webfont_numbered_ruled_headings_and_rows(analysed):
    bp = analysed["gt-serif"]["blueprint"]
    assert bp["typography"]["heading_family"] == "Fixture Serif"
    assert bp["typography"]["character"] == "serif"
    headings = bp["tokens"]["layout"]["headings"]
    assert headings["numbered"] and headings["ruled"]
    assert (bp["layout"].get("page") or {}) == {}
    exp = bp["tokens"]["layout"]["items"]["experience"]
    assert exp["kind"] == "row" and exp["divider"]
    assert bp["tokens"]["layout"]["measure"] and bp["tokens"]["layout"]["measure"] <= 680


def test_overflowing_wrapper_media_aside_and_prose_measure(analysed):
    bp = analysed["gt-aside"]["blueprint"]
    page = bp["layout"]["page"]
    # the 600px wrapper's grid child overflows; the shell must still be found
    assert page["type"] == "content-aside", page
    assert page["aside_column"] == "right" and page["sticky"] == "right"
    assert page["aside_kind"] == "media"
    # short 180px blurbs in a 3-column grid must not shrink the prose measure
    assert 560 <= bp["tokens"]["layout"]["measure"] <= 620


def test_reference_facts_report_measured_background_kind(analysed):
    from server import main as api
    bp = analysed["gt-split"]["blueprint"]
    facts_src = ((bp.get("backgrounds") or {}).get("global") or {}).get("type", "")
    assert facts_src == "layered"
    import inspect
    assert 'bp.get("backgrounds")' in inspect.getsource(api), "facts must read the blueprint's backgrounds key"


def test_body_sized_name_without_media_gets_minimal_hero(analysed):
    # gt-aside sets its h1 at the default 2em (32px) on a 16px body: not minimal
    assert analysed["gt-aside"]["blueprint"]["tokens"]["layout"]["hero_detail"]["composition"] != "minimal"


def test_body_sized_name_and_link_columns_are_minimal_not_split(analysed):
    bp = analysed["gt-minimal"]["blueprint"]
    hero = bp["tokens"]["layout"]["hero_detail"]
    assert hero["composition"] == "minimal", hero
    assert bp["layout"]["system"] != "split-hero" and not bp["layout"].get("split_screen")
    assert 500 <= bp["tokens"]["layout"]["measure"] <= 580


def test_display_heading_wins_over_small_logo_h1_and_media_sits_beside_it(analysed):
    # gt-display: the nav logo is an 18px h1; the hero is a 44px h2 with a figure.
    bp = analysed["gt-display"]["blueprint"]
    hero = bp["tokens"]["layout"]["hero_detail"]
    assert bp["typography"]["heading_size"] == 44, bp["typography"]
    assert hero["composition"] == "editorial" and hero["media_side"] == "right", hero
    assert hero["has_media"] is True


def test_single_link_nav_is_a_mark_and_body_sized_intro_is_minimal(analysed):
    # gt-mark: one name link in the header, no headings, name at body size.
    bp = analysed["gt-mark"]["blueprint"]
    assert bp["navigation"]["style"] == "none"
    assert bp["navigation"]["count"] == 1
    assert bp["tokens"]["layout"]["hero_detail"]["composition"] == "minimal"


def test_solid_canvas_wins_over_dark_fixed_chrome_sample(analysed):
    # gt-frame: white body canvas framed by fixed dark bars at every screenshot edge.
    bp = analysed["gt-frame"]["blueprint"]
    assert bp["backgrounds"]["global"]["type"] == "solid"
    assert bp["colors"]["background"] == "#ffffff", bp["colors"]
    assert bp["colors"]["dark"] is False
    assert reference.contrast_ratio(bp["colors"]["ink"], bp["colors"]["background"]) >= 3.2


def test_bot_challenge_pages_are_flagged_not_trusted():
    def fetch(url, html):
        return reference.FetchResult(final_url=url, html=html, method="browser")
    assert reference.bot_challenge(fetch("https://x.example/.well-known/sgcaptcha/?r=%2F", "<title>Robot Challenge Screen</title>"))
    assert reference.bot_challenge(fetch("https://x.example/", "<title>Just a moment...</title>"))
    assert reference.bot_challenge(fetch("https://x.example/", "<html><body>challenge-platform</body></html>"))
    assert not reference.bot_challenge(fetch("https://x.example/", "<title>Ada Field — Portfolio</title><body>Work</body>"))


def test_blueprints_contain_no_unroutable_urls(analysed):
    for name, result in analysed.items():
        text = json.dumps(result["blueprint"])
        assert "0.0.0.0" not in text, name
        assert "://localhost" not in text, name


# ---------------------------------------------------------------------------
# Generated portfolio DOM (requires the app on BASE_URL)
# ---------------------------------------------------------------------------
def _app_up() -> bool:
    try:
        with urllib.request.urlopen(f"{BASE}/api/health", timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


@pytest.fixture(scope="module")
def generated(analysed):
    if not _app_up():
        pytest.skip(f"Portfolify app is not running on {BASE}")
    previous = os.environ.get("PORTFOLIFY_TEST_ALLOW_LOCAL")
    from run_eval import build_portfolio  # sets PORTFOLIFY_TEST_ALLOW_LOCAL on import
    from test_universal import CASES
    if previous is None:
        os.environ.pop("PORTFOLIFY_TEST_ALLOW_LOCAL", None)
    else:
        os.environ["PORTFOLIFY_TEST_ALLOW_LOCAL"] = previous
    from playwright.sync_api import sync_playwright

    case = next(c for c in CASES if c["id"] == "experienced-software")
    out = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"), args=["--no-sandbox"])
        try:
            for name, result in analysed.items():
                portfolio, _ = build_portfolio(Path(name), case, result["blueprint"], result["recipe"])
                workspace = {"version": 1, "portfolios": [portfolio], "activity": [], "settings": {"workspaceName": "GT", "ownerName": "GT"}}
                for width in (1440, 390):
                    ctx = browser.new_context(viewport={"width": width, "height": 900})
                    pg = ctx.new_page()
                    errors = []
                    pg.on("console", lambda m, e=errors: e.append(m.text) if m.type == "error" else None)
                    pg.add_init_script("localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(workspace)))
                    pg.goto(f"{BASE}/#/preview/p/{portfolio['id']}", wait_until="networkidle")
                    pg.wait_for_selector(".rp", timeout=20000)
                    pg.wait_for_timeout(400)
                    facts = pg.evaluate(
                        """() => {
                      const root = document.querySelector('.rp');
                      const h1 = root.querySelector('h1');
                      const grid = root.querySelector('#projects .rp-project-grid');
                      const intro = root.querySelector('.rp-split-intro');
                      return {
                        page: root.dataset.pageLayout,
                        composition: root.dataset.referenceLayout,
                        pointer: root.dataset.pointer || '',
                        pointerLayer: !!root.querySelector('.rp-pointer-layer'),
                        h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
                        bodyFont: getComputedStyle(root).fontFamily,
                        splitNav: root.querySelectorAll('.rp-split-nav a').length,
                        introSticky: intro ? getComputedStyle(intro).position : '',
                        index: root.querySelectorAll('.rp-index').length,
                        rules: root.querySelectorAll('.rp-head > i').length,
                        hoverItems: root.querySelectorAll('.rp-items-hover .rp-item').length,
                        boxedItems: root.querySelectorAll('.rp-items-boxed .rp-item').length,
                        metaItems: root.querySelectorAll('.rp-items-meta .rp-item').length,
                        projects: root.querySelectorAll('#projects .rp-project').length,
                        gridCols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
                        heroButtons: root.querySelectorAll('#top .rp-btn, #top .rp-actions').length,
                        heroComposition: (root.querySelector('#top') || {}).className || '',
                        heroStats: root.querySelectorAll('.rp-hero-stats').length,
                        topNav: !!root.querySelector('header.rp-nav'),
                        mediaAside: !!root.querySelector('.rp-aside-media'),
                        mediaAsideVisible: (() => { const a = root.querySelector('.rp-aside-media'); return !!a && getComputedStyle(a).display !== 'none'; })(),
                        sectionsInColumn: root.querySelectorAll('.rp-aside-content section[id]').length,
                        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                        heroHasMedia: !!root.querySelector('#top .rp-hero-panel'),
                        heroEdMedia: !!root.querySelector('#top.rp-ed-with-media'),
                        heroH1: (() => { const h = root.querySelector('#top h1'); return h ? parseFloat(getComputedStyle(h).fontSize) : 0; })(),
                        bodySize: parseFloat(getComputedStyle(root).fontSize),
                        navNone: root.classList.contains('rp-nav-none') && !root.querySelector('header.rp-nav'),
                        rootBg: getComputedStyle(root).backgroundColor,
                      };
                    }"""
                    )
                    facts["errors"] = errors
                    out[(name, width)] = facts
                    ctx.close()
        finally:
            browser.close()
    return out


def test_generated_split_page_follows_reference_shell(generated):
    f = generated[("gt-split", 1440)]
    assert f["page"] == "split" and f["composition"] == "split-page"
    assert f["splitNav"] >= 2
    assert f["introSticky"] == "sticky"
    assert "Carlito" in f["h1Font"]
    assert f["pointer"] == "spotlight" and f["pointerLayer"]
    assert f["hoverItems"] >= 2 and f["metaItems"] >= 2
    assert f["index"] == 0 and f["rules"] == 0, "un-numbered reference must not get numbered/ruled headings"
    assert f["heroStats"] == 0


def test_generated_grid_cards_and_system_font(generated):
    f = generated[("gt-grid", 1440)]
    assert f["page"] == "single" and f["topNav"]
    assert f["projects"] >= 1 and f["boxedItems"] == f["projects"]
    # measured 3-column grid, capped at the number of projects the CV has
    assert f["gridCols"] == min(3, f["projects"])
    assert "emoji" not in f["h1Font"].lower()
    assert "system-ui" in f["h1Font"] or "ui-sans-serif" in f["h1Font"]


def test_generated_serif_numbered_headings(generated):
    f = generated[("gt-serif", 1440)]
    assert "Fixture Serif" in f["h1Font"] and "serif" in f["h1Font"]
    # body uses the same family: its fallback chain must stay serif, not sans
    assert "Fixture Serif" in f["bodyFont"] and "sans-serif" not in f["bodyFont"]
    assert f["index"] >= 2 and f["rules"] >= 2


def test_generated_media_aside_keeps_sections_in_reading_column(generated):
    f = generated[("gt-aside", 1440)]
    assert f["page"] == "content-aside"
    assert f["mediaAside"] and f["mediaAsideVisible"]
    assert f["sectionsInColumn"] >= 3
    assert not generated[("gt-aside", 390)]["mediaAsideVisible"]


def test_generated_editorial_hero_puts_media_beside_copy(generated):
    f = generated[("gt-display", 1440)]
    assert "rp-hero-editorial" in f["heroComposition"]
    assert f["heroEdMedia"] and f["heroHasMedia"]
    # the display heading (44px) drives the generated name, not the 18px logo
    assert 30 <= f["heroH1"] <= 46, f["heroH1"]


def test_generated_mark_nav_and_body_sized_minimal_name(generated):
    f = generated[("gt-mark", 1440)]
    assert f["navNone"], f["heroComposition"]
    assert "rp-hero-minimal" in f["heroComposition"]
    assert f["heroH1"] <= f["bodySize"] * 1.55, (f["heroH1"], f["bodySize"])


def test_generated_solid_frame_page_keeps_the_white_canvas(generated):
    f = generated[("gt-frame", 1440)]
    assert f["rootBg"] in ("rgb(255, 255, 255)", "rgba(255, 255, 255, 1)"), f["rootBg"]


def test_generated_minimal_hero_has_no_ctas(generated):
    f = generated[("gt-minimal", 1440)]
    assert "rp-hero-minimal" in f["heroComposition"]
    assert f["heroButtons"] == 0 and f["heroStats"] == 0
    assert "Carlito" in f["h1Font"] or "sans" in f["h1Font"]


@pytest.mark.parametrize("name", ["gt-split", "gt-grid", "gt-serif", "gt-aside", "gt-minimal", "gt-display", "gt-mark", "gt-frame"])
def test_generated_mobile_has_no_overflow_and_split_stacks(generated, name):
    f = generated[(name, 390)]
    assert not f["overflow"], name
    if name == "gt-split":
        assert f["introSticky"] == "static"


@pytest.mark.parametrize("name", ["gt-split", "gt-grid", "gt-serif", "gt-aside", "gt-minimal", "gt-display", "gt-mark", "gt-frame"])
def test_generated_page_has_no_console_errors(generated, name):
    for width in (1440, 390):
        errs = [e for e in generated[(name, width)]["errors"] if "favicon" not in e]
        assert not errs, (name, width, errs)
