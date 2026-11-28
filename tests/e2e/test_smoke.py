"""Browser smoke tests. Run against a live instance:

    BASE_URL=http://127.0.0.1:3000 python3 -m pytest tests/e2e -q

They are skipped automatically when Playwright or Chromium is unavailable.
"""
import json
import os
import random
import string

import pytest

playwright_api = pytest.importorskip("playwright.sync_api")
sync_playwright = playwright_api.sync_playwright

BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
CHROME = os.getenv("CHROMIUM_PATH") or None

DEMO = {
    "version": 1,
    "portfolios": [
        {
            "id": "pf_smoke",
            "name": "Smoke Test — Demo",
            "theme": "minimal-dark",
            "status": "draft",
            "slug": "",
            "profile": {
                "name": "Smoke Tester",
                "title": "QA Engineer",
                "email": "smoke@example.com",
                "intro": "I test things so other people do not have to.",
                "about": "A short professional summary used by the browser smoke suite.",
            },
            "skills": [{"name": "Testing", "level": 3}],
            "projects": [{"name": "Smoke project", "description": "A project used by the smoke suite."}],
            "experience": [],
            "education": [],
            "certifications": [],
            "achievements": [],
            "sections": [],
            "design": {},
        }
    ],
    "activity": [],
    "settings": {"workspaceName": "Smoke workspace", "ownerName": "Smoke"},
}


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as p:
        kwargs = {"args": ["--no-sandbox"]}
        if CHROME:
            kwargs["executable_path"] = CHROME
        try:
            b = p.chromium.launch(**kwargs)
        except Exception as exc:  # pragma: no cover - environment dependent
            pytest.skip(f"Chromium unavailable: {exc}")
        yield b
        b.close()


@pytest.fixture()
def page(browser):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" and "favicon" not in m.text else None)
    pg.errors = errors
    yield pg
    assert not [e for e in errors if "Failed to load resource" not in e], f"console errors: {errors}"
    ctx.close()


def seed(page):
    page.add_init_script(
        "localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(DEMO))
    )


def test_landing_renders_headline(page):
    page.goto(BASE + "/#/", wait_until="networkidle")
    h1 = page.locator("h1").first.inner_text()
    assert "Your Portfolio." in h1
    assert "Built by AI." in h1
    assert page.locator("a.skip-link").count() == 1
    assert page.locator("button.tpl-thumb-btn").first.get_attribute("aria-label")


def test_landing_theme_cards_are_keyboard_accessible(page):
    page.goto(BASE + "/#/", wait_until="networkidle")
    page.locator("button.tpl-thumb-btn").first.focus()
    page.keyboard.press("Enter")
    page.wait_for_timeout(600)
    assert "/preview/" in page.url


def test_dashboard_uses_saved_workspace(page):
    seed(page)
    page.goto(BASE + "/#/app/overview", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert "Smoke" in page.content() or "Smoke Tester" in page.content()


def test_wizard_opens_with_theme_step(page):
    seed(page)
    page.goto(BASE + "/#/app/create", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator(".wizard, [class*=wizard]").count() > 0
    page.goto(BASE + "/#/app/templates", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator(".tpl-card-lg").count() >= 5


def test_theme_cards_render_live_previews(page):
    # Cards must show the real portfolio render, not the old "Aa" swatch.
    seed(page)
    page.goto(BASE + "/#/app/templates", wait_until="networkidle")
    page.wait_for_timeout(2200)
    assert page.locator(".tg-card").count() >= 5
    assert page.locator(".tg-card .tg-live").count() >= 5, "theme cards are not live previews"
    assert page.locator(".tg-card .tg-title").count() == 0, "old swatch markup still rendered"
    assert page.locator(".tg-card .tg-badge").count() >= 5


def test_editor_profile_panel_does_not_overlap(page):
    # The editor side panel is ~340px wide at every viewport, so the profile
    # photo, fields and certificate panel must stack instead of squeezing each
    # other (regression: the photo overlapped the name field and certificates).
    seed(page)
    page.goto(BASE + "/#/app/editor/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    scroll, client = page.evaluate(
        "() => { const e = document.querySelector('.editor-panel-body'); return [e.scrollWidth, e.clientWidth]; }"
    )
    assert scroll <= client + 2, f"editor panel overflows by {scroll - client}px"
    photo = page.locator(".editor-panel-body .photo-field").first.bounding_box()
    name = page.locator(".editor-panel-body .profile-top input:not([type=file])").first.bounding_box()
    assert photo and name, "profile photo field or name input missing"
    assert photo["y"] + photo["height"] <= name["y"] + 1, "photo row overlaps the name field"
    assert photo["width"] > 200, "photo field should span the panel width"


def test_settings_exposes_backup_section(page):
    seed(page)
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator("#set-3").inner_text().startswith("Backup")
    assert page.locator("text=Restore from a sync code").count() == 1


def test_mobile_has_no_horizontal_scroll(page):
    ctx = page.context
    pg = ctx.new_page()
    pg.set_viewport_size({"width": 390, "height": 844})
    for path in ("/#/", "/#/app/overview"):
        pg.goto(BASE + path, wait_until="networkidle")
        pg.wait_for_timeout(700)
        overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 2, f"{path} overflows by {overflow}px"
    pg.close()


@pytest.mark.skipif(os.getenv("PF_E2E_PUBLISH") != "1", reason="set PF_E2E_PUBLISH=1 with a writable database")
def test_publish_roundtrip(page):
    seed(page)
    page.goto(BASE + "/#/app/editor/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Publish", exact=True).first.click()
    page.wait_for_timeout(800)
    page.get_by_role("button", name="Publish now").click()
    page.wait_for_timeout(3500)
    slug = page.evaluate(
        "() => { const raw = JSON.parse(localStorage.getItem('portfolify.workspace.v1'));"
        " return (raw.portfolios.find(p => p.id === 'pf_smoke') || {}).slug; }"
    )
    assert slug
    page.goto(f"{BASE}/p/{slug}", wait_until="networkidle")
    assert "Smoke Tester" in page.content()


def test_portfolio_score_page_grades_the_workspace(page):
    seed(page)
    page.goto(BASE + "/#/app/quality", wait_until="networkidle")
    page.wait_for_timeout(1200)
    assert page.locator(".score-ring").count() >= 1
    score = int(page.locator(".score-center strong").first.inner_text())
    assert 0 <= score <= 100
    assert page.locator(".fix-list li").count() >= 1
    # share kit is locked until the page is published
    assert page.locator("text=Open editor to publish").count() == 1


def test_job_match_explains_the_gap(page):
    seed(page)
    page.goto(BASE + "/#/app/quality", wait_until="networkidle")
    page.wait_for_timeout(1200)
    page.locator("textarea").first.fill(
        "Frontend engineer required. React, TypeScript and Figma. GraphQL and Kubernetes a plus."
    )
    page.locator("button:has-text('Analyse posting')").click()
    page.wait_for_selector(".match-result", timeout=8000)
    assert page.locator(".match-result .score-ring").count() == 1
    assert page.locator(".suggestion-list li").count() >= 1
    assert page.locator(".chip-action").count() >= 1
