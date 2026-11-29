"""Browser smoke tests. Run against a live instance:

    BASE_URL=http://127.0.0.1:3000 python3 -m pytest tests/e2e -q

They are skipped automatically when Playwright or Chromium is unavailable.
"""
import json
import os
import time
import random
import string
from pathlib import Path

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


def saved_draft(page, portfolio_id):
    """Read the real persisted workspace from IndexedDB (localStorage is only
    a fallback mirror, so it goes stale once IndexedDB works)."""
    return page.evaluate(
        """(pid) => new Promise((resolve, reject) => {
          const req = indexedDB.open('portfolify', 1);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const get = db.transaction('workspace', 'readonly').objectStore('workspace').get('state');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => {
              const rows = (get.result && get.result.portfolios) || [];
              resolve(rows.find(p => p.id === pid) || null);
            };
          };
        })""",
        portfolio_id,
    )


def seed_with_activity(page):
    data = json.loads(json.dumps(DEMO))
    data["activity"] = [{"id": "act_seed", "type": "edit", "text": "Seeded workspace activity", "portfolioId": "pf_smoke", "ts": 1700000000000}]
    page.add_init_script(
        "localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(data))
    )
def saved_workspace(page):
    return page.evaluate(
        """() => new Promise((resolve, reject) => {
          const req = indexedDB.open('portfolify', 1);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const get = db.transaction('workspace', 'readonly').objectStore('workspace').get('state');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => resolve(get.result || null);
          };
        })"""
    )
def wait_for_published_draft(page, portfolio_id, timeout=20000):
    deadline = time.time() + timeout / 1000
    while time.time() < deadline:
        row = saved_draft(page, portfolio_id)
        if row and row.get("status") == "published" and row.get("slug") and row.get("editKey"):
            return row
        page.wait_for_timeout(300)
    return saved_draft(page, portfolio_id)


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


def open_template_step(page):
    seed(page)
    page.goto(BASE + "/#/app/create", wait_until="networkidle")
    page.get_by_text("Enter it manually").first.click()
    page.locator("input:not([type=file])").first.fill("Ada Lovelace")
    page.locator(".wizard-foot .btn-primary").click()
    page.wait_for_timeout(700)
    page.get_by_role("button", name="Choose a template").last.click()
    page.wait_for_timeout(1500)
    assert page.get_by_text("Pick a template.").count() > 0, "template step did not open"


def test_template_marketplace_browses_and_filters(page):
    open_template_step(page)
    assert page.locator(".tm-card").count() >= 20, "marketplace should offer 20+ templates"
    assert page.locator(".tm-featured .tm-card").count() >= 4, "featured rail missing"
    assert page.locator(".tm-cat-chip").count() >= 10, "category filters missing"
    assert page.locator(".tm-live").count() >= 20, "template thumbnails are not live renders"
    page.locator(".tm-cat-chip", has_text="Photography Portfolio").click()
    page.wait_for_timeout(400)
    assert page.locator(".tm-card").count() == 3
    page.locator(".tm-cat-chip", has_text="All").first.click()
    page.locator('input[aria-label="Search templates"]').fill("terminal")
    page.wait_for_timeout(400)
    assert 1 <= page.locator(".tm-card").count() <= 3


def test_template_preview_and_apply(page):
    open_template_step(page)
    page.locator(".tm-thumb").first.click()
    page.wait_for_timeout(600)
    assert page.locator(".tm-preview").count() == 1, "preview modal did not open"
    page.locator(".tm-preview").get_by_role("button", name="Mobile").click()
    page.wait_for_timeout(300)
    assert page.locator(".tm-phone").count() == 1, "mobile preview frame missing"
    assert page.locator(".tm-specs").count() == 1, "design characteristics missing"
    page.locator(".tm-preview").get_by_role("button", name="Use this template").click()
    page.wait_for_timeout(600)
    assert page.get_by_text("every section keeps your content").count() > 0
    assert page.locator(".tm-current").count() >= 1, "selected badge not shown"
    page.locator(".tm-card").first.locator(".tm-fav").click()
    page.wait_for_timeout(300)
    favs = page.evaluate("localStorage.getItem('portfolify.favourites.v1')")
    assert favs and favs != "[]", "favourite not persisted"
    page.get_by_role("button", name="Favourites").first.click()
    page.wait_for_timeout(300)
    assert page.locator(".tm-card").count() == 1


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


def test_settings_health_and_live_ai_check(page):
    seed(page)
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(1200)
    panel = page.locator("#set-1").inner_text()
    assert "Backend online" in panel, panel
    assert "isn't reachable" not in panel, panel
    health = page.evaluate("() => fetch('/api/health').then(r => r.json())")
    assert health["ok"] is True
    if not health["ai"]["configured"]:
        pytest.skip("AI provider is not configured in this environment")
    with page.expect_response("**/api/ai/check", timeout=30000) as checked:
        page.get_by_role("button", name="Test connection").click()
    assert checked.value.status == 200
    page.wait_for_timeout(500)
    panel = page.locator("#set-1").inner_text()
    assert "Verified" in panel, panel
    assert health["ai"]["model"] in panel


def test_workspace_export_and_import_roundtrip(page, browser, tmp_path):
    seed_with_activity(page)
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(900)
    with page.expect_download(timeout=20000) as dl:
        page.get_by_role("button", name="Export JSON").click()
    target = tmp_path / "workspace-export.json"
    dl.value.save_as(str(target))
    exported = json.loads(target.read_text())
    assert exported["portfolios"][0]["id"] == "pf_smoke"
    assert exported["activity"] and exported["settings"]["workspaceName"]

    fresh = browser.new_context(viewport={"width": 1280, "height": 900})
    other = fresh.new_page()
    other.goto(BASE + "/#/app/settings", wait_until="networkidle")
    other.wait_for_timeout(800)
    other.locator('input[type=file][accept="application/json"]').set_input_files(str(target))
    other.wait_for_timeout(1200)
    restored = saved_workspace(other)
    assert restored and restored["portfolios"][0]["id"] == "pf_smoke"
    assert restored["portfolios"][0]["profile"]["name"] == "Smoke Tester"
    assert restored["activity"], "activity was not restored"
    fresh.close()


def test_workspace_backup_restores_on_a_second_device_without_a_loop(page, browser):
    seed_with_activity(page)
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(800)
    posts = []
    page.on("request", lambda r: posts.append(r.url) if r.method == "POST" and r.url.endswith("/api/backup") else None)
    with page.expect_response("**/api/backup", timeout=20000) as created:
        page.get_by_role("button", name="Create code").click()
    assert created.value.status == 200
    code = created.value.json()["code"]
    assert len(code) >= 12
    page.wait_for_timeout(6500)
    # The backup timestamp update must not schedule another upload.
    assert len(posts) == 1, posts
    # A real workspace change is backed up automatically, once.
    page.locator("#set-0 input").first.fill("Backup Test Workspace")
    page.wait_for_timeout(6500)
    assert len(posts) == 2, posts
    assert code in page.locator("#set-3").inner_text()
    backup = page.evaluate("(c) => fetch('/api/backup/' + encodeURIComponent(c)).then(r => r.json())", code)
    assert backup["data"]["portfolios"][0]["id"] == "pf_smoke"
    assert backup["data"]["activity"]
    assert backup["data"]["settings"]["syncCode"] == ""
    assert backup["data"]["settings"]["workspaceName"] == "Backup Test Workspace"

    fresh = browser.new_context(viewport={"width": 1280, "height": 900})
    other = fresh.new_page()
    other.goto(BASE + "/#/app/settings", wait_until="networkidle")
    other.wait_for_timeout(700)
    other.get_by_placeholder("Paste sync code").fill(code)
    with other.expect_response(lambda r: "/api/backup/" in r.url and r.request.method == "GET", timeout=20000) as restored_res:
        other.get_by_role("button", name="Restore", exact=True).click()
    assert restored_res.value.status == 200
    other.wait_for_timeout(1200)
    restored = saved_workspace(other)
    assert restored and restored["portfolios"][0]["id"] == "pf_smoke"
    assert restored["portfolios"][0]["profile"]["name"] == "Smoke Tester"
    assert restored["activity"], "activity was not restored from the backup"
    assert restored["settings"]["syncCode"] == code
    fresh.close()
    page.evaluate("(c) => fetch('/api/backup/' + encodeURIComponent(c), {method: 'DELETE'})", code)


def test_rotating_a_sync_code_revokes_the_old_code(page):
    seed(page)
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(800)
    with page.expect_response("**/api/backup", timeout=20000) as created:
        page.get_by_role("button", name="Create code").click()
    old_code = created.value.json()["code"]
    with page.expect_response("**/api/backup/rotate", timeout=20000) as rotated:
        page.get_by_role("button", name="Rotate", exact=True).click()
    new_code = rotated.value.json()["code"]
    assert new_code != old_code
    page.wait_for_timeout(800)
    assert new_code in page.locator("#set-3").inner_text()
    assert page.evaluate("(c) => fetch('/api/backup/' + encodeURIComponent(c)).then(r => r.status)", old_code) == 404
    assert page.evaluate("(c) => fetch('/api/backup/' + encodeURIComponent(c)).then(r => r.status)", new_code) == 200
    page.evaluate("(c) => fetch('/api/backup/' + encodeURIComponent(c), {method: 'DELETE'})", new_code)


@pytest.mark.skipif(os.getenv("PF_E2E_PUBLISH") != "1", reason="set PF_E2E_PUBLISH=1 with a writable database")
def test_reset_workspace_keeps_published_portfolios_live(page, browser):
    seed(page)
    page.goto(BASE + "/#/app/editor/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Publish", exact=True).first.click()
    page.wait_for_timeout(700)
    with page.expect_response("**/api/publish", timeout=30000) as published:
        page.get_by_role("button", name="Publish now").click()
    assert published.value.status == 200
    row = wait_for_published_draft(page, "pf_smoke")
    assert row["slug"] and row["editKey"]
    page.goto(BASE + "/#/app/settings", wait_until="networkidle")
    page.wait_for_timeout(700)
    page.get_by_role("button", name="Reset", exact=True).click()
    page.get_by_role("button", name="Reset workspace", exact=True).click()
    page.wait_for_timeout(1000)
    reset = saved_workspace(page)
    assert reset and reset["portfolios"] == []
    visitor = browser.new_context(viewport={"width": 1280, "height": 900})
    public = visitor.new_page()
    response = public.goto(BASE + f"/p/{row['slug']}", wait_until="networkidle")
    assert response.status == 200
    assert "Smoke Tester" in public.content()
    assert row["editKey"] not in public.content()
    visitor.close()
    page.evaluate(
        """({ slug, key }) => fetch('/api/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, editKey: key }),
        })""",
        {"slug": row["slug"], "key": row["editKey"]},
    )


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
    with page.expect_response("**/api/publish", timeout=30000) as published:
        page.get_by_role("button", name="Publish now").click()
    assert published.value.status == 200
    row = wait_for_published_draft(page, "pf_smoke")
    slug = saved_draft(page, "pf_smoke")["slug"]
    assert slug
    page.goto(f"{BASE}/p/{slug}", wait_until="networkidle")
    assert "Smoke Tester" in page.content()
    page.evaluate(
        """({ slug, key }) => fetch('/api/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, editKey: key }),
        })""",
        {"slug": slug, "key": row["editKey"]},
    )


def test_published_page_is_cross_device(page, browser):
    seed(page)
    page.goto(BASE + "/#/app/editor/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    page.locator('input[type=file][accept*="image"]').set_input_files(
        str(Path(__file__).resolve().parent / "assets" / "style-sample.png")
    )
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Publish", exact=True).first.click()
    page.wait_for_timeout(700)
    with page.expect_response("**/api/publish", timeout=30000) as published:
        page.get_by_role("button", name="Publish now").click()
    assert published.value.status == 200
    row = wait_for_published_draft(page, "pf_smoke")
    assert "editKey" in row, {"keys": sorted(row.keys()), "row": {k: row.get(k) for k in ("status", "slug", "publishedUrl")}}
    saved = {"slug": row["slug"], "key": row["editKey"], "status": row["status"], "url": row["publishedUrl"]}
    assert saved["slug"] and saved["key"] and saved["status"] == "published", saved
    # Publishing must not destroy the local draft.
    assert saved["url"].endswith(f"/p/{saved['slug']}")

    # A second, completely empty browser context: no localStorage, no IndexedDB.
    fresh = browser.new_context(viewport={"width": 1280, "height": 900})
    visitor = fresh.new_page()
    response = visitor.goto(BASE + f"/p/{saved['slug']}", wait_until="networkidle")
    visitor.wait_for_timeout(900)
    assert response.status == 200
    assert "Smoke Tester" in visitor.content()
    assert saved["key"] not in visitor.content(), "edit key leaked into the public page"
    avatar = visitor.locator(".pf-scroll img").first
    assert avatar.count() == 1
    assert avatar.evaluate("el => el.naturalWidth") > 0, "published avatar did not load"
    assert visitor.locator("text=Back to editor").count() == 0
    visitor.set_viewport_size({"width": 390, "height": 844})
    visitor.reload(wait_until="networkidle")
    visitor.wait_for_timeout(400)
    overflow = visitor.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"public page overflows by {overflow}px at 390px"
    fresh.close()

    # Clean up the test publication; the draft stays in the first browser.
    page.evaluate(
        """({ slug, key }) => fetch('/api/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, editKey: key }),
        })""",
        {"slug": saved["slug"], "key": saved["key"]},
    )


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
PALETTE_KEY = "portfolify.palettes.v1"
def _custom_palettes(page):
    raw = page.evaluate(f"localStorage.getItem('{PALETTE_KEY}')")
    return json.loads(raw) if raw else []
def test_palette_studio_creates_custom_rooms(page):
    page.goto(BASE + "/#/app/templates", wait_until="networkidle")
    page.wait_for_timeout(1200)
    before = page.locator(".tg-count span").first.inner_text()
    page.locator(".tg-studio-btn").first.click()
    page.wait_for_timeout(500)
    assert page.locator(".ps-preview").count() == 1
    page.locator(".ps-form input.input").first.fill("Smoke Copper")
    hexes = page.locator(".ps-hex")
    hexes.nth(0).fill("#0e1013")
    hexes.nth(1).fill("#f4efe6")
    hexes.nth(2).fill("#c98342")
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Add palette").click()
    page.wait_for_timeout(600)
    stored = _custom_palettes(page)
    assert stored and stored[0]["name"] == "Smoke Copper", stored
    assert stored[0]["bg"] == "#0e1013" and stored[0]["accent"] == "#c98342"
    page.get_by_role("button", name="Done").first.click()
    page.wait_for_timeout(700)
    chip = page.locator(".tg-chip", has_text="My palettes").inner_text()
    assert "96" in chip, chip
    after = page.locator(".tg-count span").first.inner_text()
    assert after != before, f"room count did not grow: {before} -> {after}"
    page.locator(".tg-chip", has_text="My palettes").click()
    page.wait_for_timeout(700)
    assert page.locator(".tg-badge-custom").count() > 0, "custom rooms are not badged"
    page.locator(".tg-chip", has_text="My palettes").click()
def test_style_capture_from_image_updates_gallery(page):
    page.goto(BASE + "/#/app/templates", wait_until="networkidle")
    page.wait_for_timeout(1200)
    page.locator(".tg-browser input[type=file]").first.set_input_files(
        os.path.join(os.path.dirname(__file__), "assets", "style-sample.png")
    )
    page.wait_for_timeout(1200)
    stored = _custom_palettes(page)
    assert stored, "image palette was not stored"
    pal = stored[0]
    assert pal["source"] == "Image upload", pal
    assert pal["bg"] == "#121a26", pal
    assert pal["accent"] == "#ff5c35", pal
    assert "My palettes" in page.locator(".tg-chip", has_text="My palettes").inner_text()
def test_inspiration_captures_palette(page):
    page.goto(BASE + "/#/app/inspiration", wait_until="networkidle")
    page.wait_for_timeout(2200)
    button = page.locator(".insp-actions button", has_text="Save palette").first
    assert button.count() == 1, "inspiration cards need a save-palette action"
    name = page.locator(".insp-name").first.inner_text()
    button.click()
    page.wait_for_timeout(1200)
    stored = _custom_palettes(page)
    assert stored, "inspiration palette was not stored"
    assert stored[0]["name"] == f"{name} palette", stored[0]
    assert stored[0]["source"] == "Inspiration"
    assert stored[0]["bg"].startswith("#") and len(stored[0]["bg"]) == 7


def open_editor(page):
    seed(page)
    page.goto(BASE + "/#/app/editor/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(1200)
    assert page.locator(".canvas-frame").count() == 1


def test_editor_tablet_preview_background_and_history(page):
    open_editor(page)
    page.get_by_role("button", name="Tablet").click()
    page.wait_for_timeout(300)
    assert page.locator(".canvas-frame.tablet").count() == 1
    page.get_by_role("tab", name="Design").click()
    page.get_by_role("button", name="Background Paper").click()
    page.wait_for_timeout(400)
    bg = page.locator(".canvas-frame .pf-scroll").first.evaluate("el => el.style.getPropertyValue('--pf-bg')")
    assert bg.strip().lower() == "#f7f1e6"
    page.get_by_role("button", name="Undo").click()
    page.wait_for_timeout(400)
    bg = page.locator(".canvas-frame .pf-scroll").first.evaluate("el => el.style.getPropertyValue('--pf-bg')")
    assert bg.strip().lower() != "#f7f1e6"
    page.get_by_role("button", name="Redo").click()
    page.wait_for_timeout(400)
    bg = page.locator(".canvas-frame .pf-scroll").first.evaluate("el => el.style.getPropertyValue('--pf-bg')")
    assert bg.strip().lower() == "#f7f1e6"


def test_editor_removes_and_readds_sections(page):
    open_editor(page)
    page.get_by_role("tab", name="Sections").click()
    page.wait_for_timeout(300)
    before = page.locator(".section-list-item").count()
    page.locator('button[aria-label^="Remove "]').first.click()
    page.wait_for_timeout(300)
    assert page.locator(".section-list-item").count() == before - 1
    page.get_by_role("button", name="Undo").click()
    page.wait_for_timeout(300)
    assert page.locator(".section-list-item").count() == before


def test_editor_exports_a_pdf(page):
    open_editor(page)
    with page.expect_download(timeout=20000) as dl:
        page.get_by_role("button", name="Export PDF").click()
    download = dl.value
    assert download.suggested_filename.endswith(".pdf")


def test_reference_mode_builds_blueprint_and_offers_design_options(page):
    fixture = json.loads((Path(__file__).parent / "fixtures" / "reference_result.json").read_text())
    page.route("**/api/analyze/reference", lambda route: route.fulfill(
        status=200, content_type="application/json", body=json.dumps(fixture)
    ))
    seed(page)
    page.goto(BASE + "/#/app/create", wait_until="networkidle")
    page.get_by_text("Import a reference").first.click()
    page.locator("input:not([type=file])").first.fill("Ada Lovelace")
    page.locator(".wizard-foot .btn-primary").click()
    page.wait_for_timeout(600)
    page.locator('input[placeholder="https://example.com"]').fill("https://brittanychiang.com")
    page.get_by_role("button", name="Analyse reference").click()
    page.wait_for_timeout(1200)

    assert page.locator(".bp").count() >= 1, "blueprint panel missing"
    panel = page.locator(".bp").first.inner_text()
    for word in ("About", "Experience", "Projects"):
        assert word.lower() in panel.lower(), f"{word} section missing from blueprint"
    assert page.get_by_text("Reference design applied — continue").count() == 1, "reference design was not auto-applied"

    page.locator(".wizard-foot .btn-primary").click()  # reference → review
    page.get_by_text("Check every").first.wait_for()
    page.wait_for_timeout(400)
    page.locator(".review-layout input:visible").first.fill("Ada Lovelace")
    page.locator(".wizard-foot .btn-primary").click()  # review → theme
    page.wait_for_timeout(700)
    h1 = page.locator(".wizard-title h1").inner_text()
    assert "reference" in h1.lower(), "theme step did not switch to reference mode"
    assert page.locator(".ref-option").count() == 4, "four design combinations expected"
    assert page.locator(".tm-card").count() == 0, "marketplace must not be forced in reference mode"
    assert page.get_by_text("Reference design validation").count() == 1, "generation validation missing"
    assert page.locator(".ref-check").count() >= 8, "validation checklist is incomplete"
    assert page.locator(".ref-check.fail").count() == 0, "reference design failed its own generation validation"

    preview = page.locator(".preview-stage .pf-scroll").first
    base_bg = preview.evaluate("el => getComputedStyle(el).getPropertyValue('--pf-bg').trim()")
    page.locator(".ref-palette", has_text="Navy").first.click()
    page.wait_for_timeout(600)
    new_bg = preview.evaluate("el => getComputedStyle(el).getPropertyValue('--pf-bg').trim()")
    assert new_bg and new_bg != base_bg, "palette switch did not change the generated design"

    page.get_by_role("button", name="Browse templates instead").click()
    page.wait_for_timeout(800)
    assert page.locator(".tm-card").count() >= 20, "marketplace (mode B) should still work"

    # Choosing a template is an explicit exit from reference mode: the template
    # renderer must win over the retained blueprint, and reference validation
    # must not block generation.
    page.locator(".tm-thumb").first.click()
    page.wait_for_timeout(500)
    page.locator(".tm-preview").get_by_role("button", name="Use this template").click()
    page.wait_for_timeout(800)
    assert page.locator(".preview-stage .rp").count() == 0, "reference renderer overrode the chosen template"
    assert page.locator(".preview-stage .pf-theme-template").count() == 1, "chosen template was not rendered"
    assert page.locator("text=Reference design validation").count() == 0
    page.locator(".wizard-foot .btn-primary").click()
    page.wait_for_timeout(700)
    assert page.locator(".gen-stage").count() == 1, "template workflow was blocked at the theme step"


# ---------------------------------------------------------------------------
# Post-QA sprint regressions (B1 section management, B2 responsive, B5 fonts)
# ---------------------------------------------------------------------------
SECTION_TYPES = ["about", "projects", "skills", "experience", "education", "certifications", "achievements", "publications", "research", "leadership", "extracurricular", "contact"]


def _regression_workspace():
    data = json.loads(json.dumps(DEMO))
    p = data["portfolios"][0]
    p["profile"]["email"] = "smoke@example.com"
    p["skills"] = [{"name": "Testing", "category": "QA"}, {"name": "Playwright", "category": "QA"}]
    p["projects"] = [{"name": "Smoke project", "description": "A project used by the regression suite.", "tech": ["Python"]}]
    p["certifications"] = [{"name": "ISTQB", "issuer": "ISTQB", "year": "2024"}]
    p["sections"] = [
        {"id": f"sec-{t}", "type": t, "label": t.title(), "visible": True} for t in SECTION_TYPES
    ]
    universal = {
        "id": "pf_universal",
        "name": "Universal Sections",
        "theme": "minimal-dark",
        "status": "draft",
        "slug": "",
        "profile": {"name": "Dr. Vikram Rao", "title": "PhD Researcher in Computational Biology", "email": "vikram@example.com", "intro": "Computational biologist studying protein folding.", "about": "Computational biologist studying protein folding with machine learning and molecular simulation.", "location": "Hyderabad, India", "links": [{"label": "Google Scholar", "url": "https://scholar.google.com/"}]},
        "skills": [{"name": "Python", "category": "Programming"}, {"name": "Bayesian Inference", "category": "Methods"}],
        "projects": [{"name": "Folding atlas", "description": "A project entry."}],
        "experience": [], "education": [{"degree": "PhD Computational Biology", "school": "University of Hyderabad", "start": "2019", "end": "2024", "details": ""}],
        "certifications": [], "achievements": [],
        "publications": [{"title": "Bayesian inference of folding intermediates", "authors": "Rao, V.", "venue": "Nature Computational Science", "year": "2023", "link": "", "description": ""}],
        "research": [{"title": "Protein folding pathways", "area": "Computational biology", "description": "Bayesian model of folding intermediates.", "year": "2022", "link": ""}],
        "leadership": [{"role": "Lead", "organization": "Computational Biology Society", "start": "2022", "end": "Present", "description": "Mentored five students."}],
        "extracurricular": [{"title": "Science outreach volunteer", "detail": "Ran weekend workshops.", "year": "2023"}],
        "sections": [{"id": f"uni-{t}", "type": t, "label": t.title(), "visible": True} for t in ("about", "skills", "projects", "publications", "research", "leadership", "extracurricular", "contact")],
        "design": {},
    }
    data["portfolios"].append(universal)
    template = json.loads(json.dumps(universal))
    template["id"] = "pf_universal_template"
    template["name"] = "Universal Sections — Template"
    template["theme"] = "tpl-atlas"
    data["portfolios"].append(template)
    data["portfolios"].append({
        "id": "pf_font",
        "name": "Font Regression",
        "theme": "tpl-ref-fonttest",
        "status": "draft",
        "slug": "",
        "profile": {"name": "Font Tester", "title": "Designer", "email": "font@example.com", "intro": "Measured font regression portfolio.", "about": "About text.", "links": []},
        "skills": [{"name": "Typography", "category": "Design"}],
        "projects": [{"name": "Type specimen", "description": "A project."}],
        "experience": [], "education": [], "certifications": [], "achievements": [],
        "sections": [{"id": f"font-{t}", "type": t, "label": t.title(), "visible": True} for t in ("about", "projects", "contact")],
        "design": {},
        "blueprint": {
            "source_url": "https://font.example.com/",
            "themeId": "tpl-ref-fonttest",
            "typography": {"heading_family": "Roboto", "body_family": "Roboto", "character": "sans"},
            "colors": {"background": "#0b0b0c", "ink": "#f4f0e8", "accent": "#d9a441", "surface": "#151517", "dark": True},
            "layout": {"system": "editorial", "columns": 1, "container": 1180, "alignment": "left"},
            "navigation": {"style": "top", "count": 3},
            "components": {"buttons": {"count": 2, "radius": "soft", "filled": True}, "cards": {"count": 2, "radius": "soft", "shadow": False, "border": True}, "timeline": False},
            "spacing": {"density": "regular"},
            "section_order": ["about", "projects", "contact"],
            "recipe": {
                "id": "reference", "name": "Reference design", "hero": "editorial", "nav": "top",
                "projectStyle": "grid", "skillStyle": "chips", "heading": "plain", "density": "regular",
                "sections": ["about", "projects", "contact"], "font": "sans", "fontFamily": "Roboto",
                "radius": "soft",
                "palette": {"id": "reference", "name": "Reference palette", "mode": "dark", "bg": "#0b0b0c", "ink": "#f4f0e8", "accent": "#d9a441", "strong": "#151517"},
            },
        },
    })
    layered_css = "radial-gradient(circle at 18% 8%, rgba(125, 86, 255, 0.65), rgba(0, 0, 0, 0) 38%), radial-gradient(circle at 82% 18%, rgba(0, 220, 255, 0.42), rgba(0, 0, 0, 0) 42%), linear-gradient(rgb(8, 11, 24) 0%, rgb(17, 26, 51) 55%, rgb(5, 7, 15) 100%)"
    data["portfolios"].append({
        "id": "pf_bg",
        "name": "Layered Background Regression",
        "theme": "tpl-ref-bgtest",
        "status": "draft",
        "slug": "",
        "profile": {"name": "Mira Chen", "title": "Product Designer", "email": "mira@example.com", "intro": "Designing calm interfaces for complex systems.", "about": "Product designer focused on systems, motion and accessible interfaces.", "location": "Singapore", "links": []},
        "skills": [{"name": "Design systems", "category": "Design"}, {"name": "Prototyping", "category": "Design"}],
        "projects": [{"name": "Aurora console", "description": "A layered, accessible product surface.", "tech": ["Figma", "React"]}],
        "experience": [], "education": [], "certifications": [], "achievements": [],
        "sections": [{"id": f"bg-{t}", "type": t, "label": t.title(), "visible": True} for t in ("about", "projects", "contact")],
        "design": {},
        "blueprint": {
            "source_url": "https://layered.example.com/",
            "themeId": "tpl-ref-bgtest",
            "section_order": ["about", "projects", "contact"],
            "recipe": {
                "id": "reference", "name": "Reference design", "hero": "centered", "nav": "top",
                "projectStyle": "grid", "skillStyle": "chips", "heading": "plain", "density": "regular",
                "sections": ["about", "projects", "contact"], "font": "sans", "fontFamily": "Manrope",
                "radius": "soft",
                "palette": {"id": "reference", "name": "Reference palette", "mode": "dark", "bg": "#080b18", "ink": "#eef1ff", "accent": "#7d56ff", "strong": "#111a33"},
            },
            "backgrounds": {
                "global": {
                    "type": "layered", "color": "#080b18", "css": layered_css, "fixed": True,
                    "layers": [
                        {"source": "body::before", "pseudo": "::before", "kind": "gradient", "color": "", "image": "radial-gradient(circle at 18% 8%, rgba(125, 86, 255, 0.65), rgba(0, 0, 0, 0) 38%)", "size": "auto", "position": "0% 0%", "attachment": "fixed", "blend": "normal", "fixed": True},
                        {"source": "body::after", "pseudo": "::after", "kind": "gradient", "color": "", "image": "radial-gradient(circle at 82% 18%, rgba(0, 220, 255, 0.42), rgba(0, 0, 0, 0) 42%)", "size": "auto", "position": "0% 0%", "attachment": "fixed", "blend": "normal", "fixed": True},
                        {"source": "body", "pseudo": "", "kind": "gradient", "color": "#080b18", "image": "linear-gradient(rgb(8, 11, 24) 0%, rgb(17, 26, 51) 55%, rgb(5, 7, 15) 100%)", "size": "auto", "position": "0% 0%", "attachment": "fixed", "blend": "normal", "fixed": True},
                    ],
                    "gradients": [{"css": "radial-gradient(circle at 18% 8%, rgba(125, 86, 255, 0.65), rgba(0, 0, 0, 0) 38%)"}, {"css": "radial-gradient(circle at 82% 18%, rgba(0, 220, 255, 0.42), rgba(0, 0, 0, 0) 42%)"}, {"css": "linear-gradient(rgb(8, 11, 24), rgb(5, 7, 15))"}],
                    "images": [], "effects": ["glow", "fixed"], "decorative": 2, "animated": [], "particles": False,
                },
                "sections": {
                    "about": {"type": "solid", "color": "#0a1026", "css": "linear-gradient(rgb(10, 16, 38), rgb(10, 16, 38))", "layers": [{"kind": "solid", "color": "#0a1026", "size": "auto", "position": "0% 0%", "attachment": "scroll", "blend": "normal", "fixed": False}], "fixed": False, "effects": [], "inherits_global": False},
                    "projects": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True},
                    "contact": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True},
                },
                "cards": {"css": "rgba(160, 180, 255, 0.09)", "color": "#a0b4ff", "type": "glass", "backdrop": "blur(12px)", "blend": "normal", "radius": "20px"},
                "validation": {"method": "browser", "css_type": "complex", "screenshot_type": "gradient-or-image", "consistent": True, "note": "Layered gradients confirmed against the screenshot."},
            },
            "tokens": {
                "colors": {"bg": "#080b18", "ink": "#eef1ff", "accent": "#7d56ff", "surface": "#111a33", "muted": "#9aa0b5", "mode": "dark", "background_css": layered_css, "background_type": "layered", "gradient": {"enabled": True, "from": "#080b18", "to": "#05070f", "css": "linear-gradient(rgb(8, 11, 24), rgb(5, 7, 15))"}},
                "typography": {"heading_family": "Manrope", "body_family": "Manrope", "character": "sans", "heading_size": 72, "h2_size": 34, "body_size": 16, "weight": "700", "line_height": "1.05"},
                "shape": {"radius_px": 20, "radius": "soft", "shadow": True, "border": True},
                "layout": {
                    "container": 1120, "columns": 2, "hero": "centered",
                    "hero_detail": {"composition": "centered", "align": "center", "columns": 1, "backgrounds": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True}},
                    "section_design": {
                        "about": {"background": "#0a1026", "background_css": "linear-gradient(rgb(10, 16, 38), rgb(10, 16, 38))", "backgrounds": {"type": "solid", "color": "#0a1026", "css": "linear-gradient(rgb(10, 16, 38), rgb(10, 16, 38))", "layers": [{"kind": "solid", "color": "#0a1026", "size": "auto", "position": "0% 0%", "attachment": "scroll", "blend": "normal", "fixed": False}], "fixed": False, "effects": [], "inherits_global": False}, "padding_y": 76, "columns": 2},
                        "projects": {"background": "", "background_css": "", "backgrounds": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True}, "padding_y": 76, "columns": 2},
                        "contact": {"background": "", "background_css": "", "backgrounds": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True}, "padding_y": 76, "columns": 2},
                    },
                },
                "spacing": {"density": "regular", "section_padding": 76, "gap": 24},
                "nav": {"style": "top", "sticky": True, "floating": True, "radius": "999px", "background_css": "rgba(8, 12, 30, 0.52)", "backdrop": "blur(16px)", "items": 3},
                "components": {"card_radius_px": 20, "card_radius": "soft", "button_radius": 999, "card_background_css": "rgba(160, 180, 255, 0.09)", "card_backdrop": "blur(12px)", "card_border": True},
                "backgrounds": {
                    "global": {"type": "layered", "color": "#080b18", "css": layered_css, "fixed": True, "layers": [{"source": "body", "pseudo": "", "kind": "gradient", "color": "#080b18", "image": "linear-gradient(rgb(8, 11, 24), rgb(5, 7, 15))", "size": "auto", "position": "0% 0%", "attachment": "fixed", "blend": "normal", "fixed": True}], "gradients": [{"css": "radial-gradient(circle at 18% 8%, rgba(125, 86, 255, 0.65), rgba(0, 0, 0, 0) 38%)"}, {"css": "radial-gradient(circle at 82% 18%, rgba(0, 220, 255, 0.42), rgba(0, 0, 0, 0) 42%)"}], "images": [], "effects": ["glow"], "particles": False},
                    "sections": {
                        "about": {"type": "solid", "color": "#0a1026", "css": "linear-gradient(rgb(10, 16, 38), rgb(10, 16, 38))", "layers": [{"kind": "solid", "color": "#0a1026", "size": "auto", "position": "0% 0%", "attachment": "scroll", "blend": "normal", "fixed": False}], "fixed": False, "effects": [], "inherits_global": False},
                        "projects": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True},
                        "contact": {"type": "transparent", "color": "", "css": "", "layers": [], "fixed": False, "effects": [], "inherits_global": True},
                    },
                    "cards": {"css": "rgba(160, 180, 255, 0.09)", "color": "#a0b4ff", "type": "glass", "backdrop": "blur(12px)", "blend": "normal", "radius": "20px"},
                    "validation": {"method": "browser", "css_type": "complex", "screenshot_type": "gradient-or-image", "consistent": True, "note": "Layered gradients confirmed against the screenshot."},
                },
            },
        },
    })
    return data


def seed_regressions(page):
    page.add_init_script(
        "localStorage.setItem('portfolify.workspace.v1', %s)" % json.dumps(json.dumps(_regression_workspace()))
    )


def open_regression_editor(page, portfolio="pf_smoke"):
    seed_regressions(page)
    page.goto(BASE + f"/#/app/editor/{portfolio}", wait_until="networkidle")
    page.wait_for_timeout(1200)
    assert page.locator(".canvas-frame").count() == 1


def section_ids(page):
    return page.locator(".canvas-frame section[id]").evaluate_all("els => els.map(e => e.id)")


def test_regression_hide_remove_reorder_and_readd_sections(page):
    open_regression_editor(page)
    page.get_by_role("tab", name="Sections").click()
    page.wait_for_timeout(300)
    canvas = page.locator(".canvas-frame")

    # 1. Hide Projects -> absent from the rendered portfolio and navigation.
    projects_row = page.locator(".section-list-item").filter(has_text="Projects")
    projects_row.get_by_role("button", name="Hide section").click()
    page.wait_for_timeout(400)
    assert canvas.locator("#projects").count() == 0
    assert canvas.locator('.pd-nav a[href="#projects"]').count() == 0
    projects_row.get_by_role("button", name="Show section").click()
    page.wait_for_timeout(400)
    assert canvas.locator("#projects").count() == 1

    # 2. Remove Certifications -> absent; 4. re-add -> present again.
    certs_row = page.locator(".section-list-item").filter(has_text="Certifications")
    certs_row.get_by_role("button", name="Remove Certifications section").click()
    page.wait_for_timeout(400)
    assert canvas.locator("#certifications").count() == 0
    page.locator(".chip").filter(has_text="Certifications").last.click()
    page.wait_for_timeout(400)
    assert canvas.locator("#certifications").count() == 1

    # 3. Reorder -> actual DOM order changes.
    before = section_ids(page)
    about_row = page.locator(".section-list-item").filter(has_text="About").first
    about_row.get_by_role("button", name="Move down").click()
    page.wait_for_timeout(400)
    after = section_ids(page)
    assert after != before, f"section order did not change: {before}"
    assert after.index("about") == before.index("about") + 1


def test_regression_mobile_preview_is_a_real_viewport(page):
    open_regression_editor(page)
    page.get_by_role("button", name="Mobile").click()
    page.wait_for_timeout(700)
    frame_el = page.locator("iframe.mobile-preview-frame")
    assert frame_el.count() == 1
    assert frame_el.evaluate("el => el.clientWidth") == 390
    frame = page.frame_locator("iframe.mobile-preview-frame")
    frame.locator(".pf-scroll").first.wait_for(state="visible")
    overflow = frame.locator("html").evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"mobile preview overflows by {overflow}px"
    assert frame.locator(".pf-menu").first.is_visible()
    assert frame.locator(".pd-nav").first.is_hidden()


def test_regression_preview_route_at_390px_has_no_overflow(page):
    seed_regressions(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + "/#/preview/p/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"preview route overflows by {overflow}px"
    assert page.locator(".pf-menu").first.is_visible()
    assert page.locator(".pd-nav").first.is_hidden()


def test_regression_reference_font_applies_to_generated_heading(page):
    open_regression_editor(page, "pf_font")
    font = page.locator(".canvas-frame h1").first.evaluate("el => getComputedStyle(el).fontFamily")
    assert "Roboto" in font, f"measured font missing from heading: {font}"


def test_regression_template_renderer_obeys_section_state(page):
    open_regression_editor(page, "pf_font")
    page.get_by_role("tab", name="Sections").click()
    page.wait_for_timeout(300)
    canvas = page.locator(".canvas-frame")
    assert canvas.locator("#projects").count() == 1
    before = section_ids(page)
    page.locator(".section-list-item").filter(has_text="About").first.get_by_role("button", name="Move down").click()
    page.wait_for_timeout(400)
    after = section_ids(page)
    assert after != before and after.index("about") == before.index("about") + 1
    page.locator(".section-list-item").filter(has_text="Projects").get_by_role("button", name="Hide section").click()
    page.wait_for_timeout(400)
    assert canvas.locator("#projects").count() == 0


def test_regression_exported_page_at_390px_has_no_overflow(page, tmp_path):
    """The exported standalone page uses the same HTML/CSS as a published page."""
    open_regression_editor(page)
    with page.expect_download(timeout=20000) as dl:
        page.get_by_role("button", name="Export HTML").click()
    target = tmp_path / "portfolio.html"
    dl.value.save_as(str(target))
    pg = page.context.new_page()
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.goto(target.as_uri(), wait_until="networkidle")
    pg.wait_for_timeout(700)
    overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"exported page overflows by {overflow}px"
    assert pg.locator(".pf-menu").first.is_visible()
    assert pg.locator(".pd-nav").first.is_hidden()
    pg.close()


# ---------------------------------------------------------------------------
# Universal generation architecture (content vs design)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("portfolio", ["pf_universal", "pf_universal_template"])
def test_universal_sections_render_real_resume_content(page, portfolio):
    seed_regressions(page)
    page.goto(BASE + f"/#/preview/p/{portfolio}", wait_until="networkidle")
    page.wait_for_timeout(1200)
    for section in ("publications", "research", "leadership", "extracurricular"):
        assert page.locator(f"#{section}").count() == 1, f"{portfolio}: missing #{section}"
    assert "Bayesian inference of folding intermediates" in page.locator("#publications").inner_text()
    assert "Protein folding pathways" in page.locator("#research").inner_text()
    assert "Computational Biology Society" in page.locator("#leadership").inner_text()
    assert "Science outreach volunteer" in page.locator("#extracurricular").inner_text()
    # Order follows the content plan, not the theme's stock template order.
    order = page.evaluate("Array.from(document.querySelectorAll('main section[id]')).map(s => s.id).filter(id => id !== 'top')")
    expected = ["about", "skills", "projects", "publications", "research", "leadership", "extracurricular", "contact"]
    assert [s for s in order if s in expected] == expected


@pytest.mark.parametrize("portfolio", ["pf_universal", "pf_universal_template"])
def test_universal_sections_have_no_mobile_overflow(page, portfolio):
    seed_regressions(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + f"/#/preview/p/{portfolio}", wait_until="networkidle")
    page.wait_for_timeout(1200)
    overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert overflow <= 1, f"{portfolio}: {overflow}px horizontal overflow at 390px"


def test_manual_wizard_generation_applies_content_plan(page):
    seed(page)
    page.goto(BASE + "/#/app/create", wait_until="networkidle")
    page.get_by_text("Enter it manually").first.click()
    page.locator("input:not([type=file])").first.fill("Manual Planner")
    page.locator(".wizard-foot .btn-primary").click()
    page.wait_for_timeout(600)
    page.locator(".review-layout textarea").nth(1).fill("A manual profile summary used to verify content-driven section planning.")
    page.locator(".wizard-foot .btn-primary").click()  # review → theme
    page.wait_for_timeout(600)
    page.locator(".wizard-foot .btn-primary").click()  # theme → generate
    page.wait_for_url("**/#/app/editor/**", timeout=15000)
    page.wait_for_timeout(800)
    saved = page.evaluate("""() => new Promise((resolve, reject) => {
      const req = indexedDB.open('portfolify', 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('workspace', 'readonly');
        const get = tx.objectStore('workspace').get('state');
        get.onerror = () => reject(get.error);
        get.onsuccess = () => {
          const rows = (get.result && get.result.portfolios) || [];
          resolve(rows.find(p => p.profile && p.profile.name === 'Manual Planner') || rows[0]);
        };
      };
    })""")
    assert saved and saved.get("contentPlan"), "generated portfolio has no content plan"
    plan = saved["contentPlan"]
    assert plan["fabricates_content"] is False
    assert plan["order"]
    rows = {row["type"]: row for row in saved["sections"]}
    assert set(plan["order"]) == {t for t, row in rows.items() if row.get("visible")}
    for section in ("publications", "research", "leadership", "extracurricular"):
        assert section in rows, f"new section {section} missing from generated portfolio"


# ---------------------------------------------------------------------------
# Navigation regressions: in-page anchors must never hijack the hash router
# ---------------------------------------------------------------------------
SECTION_LINKS = "a[href^='#']:not([href^='#/'])"


def _assert_section_links_scroll_without_leaving(page, scope):
    links = page.locator(f"{scope} {SECTION_LINKS}")
    count = min(links.count(), 10)
    assert count > 0, f"no in-page section links found in {scope}"
    before = page.url
    for i in range(count):
        href = links.nth(i).get_attribute("href")
        target = href[1:]
        if not target:
            continue
        assert page.locator(f"#{target}").count() >= 1, f"{href} has no matching element"
        links.nth(i).evaluate("el => el.click()")
        page.wait_for_timeout(150)
        assert page.url == before, f"clicking {href} changed the route to {page.url}"
        assert "This page moved on" not in page.content()


def test_regression_surprise_me_theme_nav_stays_inside_editor(page):
    open_regression_editor(page)
    page.get_by_role("tab", name="Design").click()
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Surprise me").first.click()
    page.wait_for_timeout(700)
    assert page.url.endswith("/#/app/editor/pf_smoke"), page.url
    _assert_section_links_scroll_without_leaving(page, ".canvas-frame")


def test_regression_surprise_me_keeps_working_across_theme_switches(page):
    open_regression_editor(page)
    page.get_by_role("tab", name="Design").click()
    page.wait_for_timeout(300)
    for _ in range(6):
        page.get_by_role("button", name="Surprise me").first.click()
        page.wait_for_timeout(350)
        assert "This page moved on" not in page.content()
        assert page.locator(".canvas-frame").count() == 1
    assert page.url.endswith("/#/app/editor/pf_smoke"), page.url


def test_regression_preview_route_section_nav_does_not_404(page):
    seed_regressions(page)
    page.goto(BASE + "/#/app/overview", wait_until="networkidle")
    page.wait_for_timeout(400)
    page.goto(BASE + "/#/preview/p/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(900)
    _assert_section_links_scroll_without_leaving(page, ".pf-scroll")
    page.go_back()
    page.wait_for_timeout(500)
    assert page.url.endswith("/#/app/overview"), page.url
    page.go_forward()
    page.wait_for_timeout(500)
    assert page.url.endswith("/#/preview/p/pf_smoke"), page.url


def test_regression_skip_link_does_not_change_route(page):
    seed_regressions(page)
    page.goto(BASE + "/#/preview/p/pf_smoke", wait_until="networkidle")
    page.wait_for_timeout(600)
    before = page.url
    page.locator("a.skip-link").focus()
    page.keyboard.press("Enter")
    page.wait_for_timeout(250)
    assert page.url == before
    assert "This page moved on" not in page.content()


@pytest.mark.parametrize("theme", ["minimal-dark", "minimal-light", "creative-dev", "corporate", "modern-glass"])
def test_regression_every_theme_nav_anchor_has_a_target(page, theme):
    page.goto(BASE + f"/#/preview/{theme}", wait_until="networkidle")
    page.wait_for_timeout(700)
    missing = page.evaluate(
        """() => [...document.querySelectorAll('a[href^="#"]')]
          .map(a => a.getAttribute('href'))
          .filter(h => h.length > 1 && !h.startsWith('#/') && !document.getElementById(h.slice(1)))"""
    )
    assert not missing, f"{theme} links to missing anchors: {sorted(set(missing))}"


def test_regression_unknown_app_sections_show_404(page):
    seed(page)
    for route in ("/#/app/not-a-section", "/#/preview/nope", "/#/nope", "/#/app/editor"):
        page.goto(BASE + route, wait_until="networkidle")
        page.wait_for_timeout(350)
        assert "This page moved on" in page.content(), f"{route} did not show the 404 page"
        assert page.locator(".nav-item").count() == 0, f"{route} rendered the dashboard shell"


def test_regression_direct_path_redirects_to_hash_route(page):
    seed(page)
    page.goto(BASE + "/app/create", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.url.endswith("/#/app/create"), page.url
    assert page.locator(".wizard, [class*=wizard]").count() > 0


@pytest.mark.parametrize("section,heading", [
    ("overview", "Overview"),
    ("portfolios", "My portfolios"),
    ("templates", "Templates"),
    ("references", "Reference designs"),
    ("inspiration", "Inspiration"),
    ("quality", "Portfolio score"),
    ("seo", "Search & visibility"),
    ("assistant", "AI assistant"),
    ("analytics", "Analytics"),
    ("settings", "Settings"),
])
def test_regression_every_dashboard_section_renders(page, section, heading):
    seed(page)
    page.goto(BASE + f"/#/app/{section}", wait_until="networkidle")
    page.wait_for_timeout(600)
    assert "This page moved on" not in page.content()
    assert heading in page.locator("#main").inner_text()
    assert page.locator(".nav-item.active").count() == 1


def _reference_design(page, scope=".rp"):
    return page.locator(scope).first.evaluate(
        """el => {
          const heading = el.querySelector('h1');
          return {
            design: el.getAttribute('data-design'),
            composition: el.getAttribute('data-reference-layout'),
            background: getComputedStyle(el).backgroundColor,
            headingFont: heading ? getComputedStyle(heading).fontFamily : '',
            hero: !!el.querySelector('.rp-hero'),
          };
        }"""
    )


def test_reference_portfolio_preview_uses_blueprint_renderer(page):
    seed_regressions(page)
    page.goto(BASE + "/#/preview/p/pf_font", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator(".canvas-frame .rp, .rp").count() >= 1
    design = _reference_design(page)
    assert design["design"] == "reference"
    assert design["hero"] is True
    assert design["background"] == "rgb(11, 11, 12)", design
    assert "Roboto" in design["headingFont"], design
    assert design["composition"], design


def _background_design(page, scope=".rp"):
    return page.locator(scope).first.evaluate(
        """el => {
          const cs = getComputedStyle(el);
          const nav = el.querySelector('.rp-nav');
          const about = el.querySelector('#about');
          const card = el.querySelector('.rp-project, .rp-card, .rp-project-card');
          return {
            type: el.getAttribute('data-background-type'),
            image: cs.backgroundImage,
            attachment: cs.backgroundAttachment,
            navBg: nav ? getComputedStyle(nav).backgroundColor : '',
            navBackdrop: nav ? getComputedStyle(nav).backdropFilter : '',
            aboutBg: about ? getComputedStyle(about).backgroundColor : '',
            aboutImage: about ? getComputedStyle(about).backgroundImage : '',
            cardBg: card ? getComputedStyle(card).backgroundColor : '',
            cardBackdrop: card ? getComputedStyle(card).backdropFilter : '',
          };
        }"""
    )
def _assert_layered_background(design):
    assert design["type"] == "layered", design
    assert design["image"].count("gradient") >= 2, design
    assert "fixed" in design["attachment"], design
    assert "blur" in design["navBackdrop"], design
    assert design["navBg"].startswith("rgba"), design
    assert design["aboutBg"] == "rgb(10, 16, 38)", design
    assert "gradient" in design["aboutImage"], design
    assert "blur" in design["cardBackdrop"], design
def test_reference_layered_background_preview_and_export(page, tmp_path):
    seed_regressions(page)
    page.goto(BASE + "/#/preview/p/pf_bg", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator(".rp").count() == 1
    _assert_layered_background(_background_design(page))
    page.goto(BASE + "/#/app/editor/pf_bg", wait_until="networkidle")
    page.wait_for_timeout(900)
    assert page.locator(".canvas-frame .rp").count() == 1
    _assert_layered_background(_background_design(page, ".canvas-frame .rp"))
    with page.expect_download(timeout=25000) as dl:
        page.get_by_role("button", name="Export HTML").click()
    target = tmp_path / "layered-background.html"
    dl.value.save_as(str(target))
    pg = page.context.new_page()
    pg.goto(target.as_uri(), wait_until="networkidle")
    pg.wait_for_timeout(700)
    _assert_layered_background(_background_design(pg))
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.reload(wait_until="networkidle")
    pg.wait_for_timeout(500)
    overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"exported layered background overflows by {overflow}px"
    pg.close()
def test_reference_portfolio_preview_is_responsive_at_390px(page):
    seed_regressions(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(BASE + "/#/preview/p/pf_font", wait_until="networkidle")
    page.wait_for_timeout(800)
    assert page.locator(".rp").count() == 1
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"reference preview overflows by {overflow}px"
    assert page.locator(".rp-mobile-menu").first.is_visible()


def test_reference_export_preserves_blueprint_tokens(page, tmp_path):
    seed_regressions(page)
    page.goto(BASE + "/#/app/editor/pf_font", wait_until="networkidle")
    page.wait_for_timeout(900)
    assert page.locator(".canvas-frame .rp").count() == 1
    with page.expect_download(timeout=25000) as dl:
        page.get_by_role("button", name="Export HTML").click()
    target = tmp_path / "reference-portfolio.html"
    dl.value.save_as(str(target))
    pg = page.context.new_page()
    pg.goto(target.as_uri(), wait_until="networkidle")
    pg.wait_for_timeout(700)
    assert pg.locator(".rp").count() == 1
    design = _reference_design(pg)
    assert design["design"] == "reference"
    assert design["background"] == "rgb(11, 11, 12)", design
    assert "Roboto" in design["headingFont"], design
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.reload(wait_until="networkidle")
    pg.wait_for_timeout(500)
    overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"exported reference page overflows by {overflow}px"
    pg.close()


@pytest.mark.skipif(os.getenv("PF_E2E_PUBLISH") != "1", reason="set PF_E2E_PUBLISH=1 with a writable database")
def test_published_reference_portfolio_keeps_blueprint_design(page):
    seed_regressions(page)
    page.goto(BASE + "/#/app/editor/pf_font", wait_until="networkidle")
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Publish", exact=True).first.click()
    page.wait_for_timeout(700)
    with page.expect_response("**/api/publish", timeout=30000) as published:
        page.get_by_role("button", name="Publish now").click()
    assert published.value.status == 200
    row = wait_for_published_draft(page, "pf_font")
    assert row["slug"] and row["editKey"]
    page.goto(f"{BASE}/p/{row['slug']}", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator(".rp").count() == 1
    design = _reference_design(page)
    assert design["background"] == "rgb(11, 11, 12)", design
    assert "Roboto" in design["headingFont"], design
    assert row["editKey"] not in page.content()
    page.set_viewport_size({"width": 390, "height": 844})
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(500)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"published reference page overflows by {overflow}px"
    page.evaluate(
        """({ slug, key }) => fetch('/api/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, editKey: key }),
        })""",
        {"slug": row["slug"], "key": row["editKey"]},
    )

@pytest.mark.skipif(os.getenv("PF_E2E_PUBLISH") != "1", reason="set PF_E2E_PUBLISH=1 with a writable database")
def test_published_reference_layered_background_is_preserved(page):
    seed_regressions(page)
    page.goto(BASE + "/#/app/editor/pf_bg", wait_until="networkidle")
    page.wait_for_timeout(900)
    page.get_by_role("button", name="Publish", exact=True).first.click()
    page.wait_for_timeout(700)
    with page.expect_response("**/api/publish", timeout=30000) as published:
        page.get_by_role("button", name="Publish now").click()
    assert published.value.status == 200
    row = wait_for_published_draft(page, "pf_bg")
    assert row["slug"] and row["editKey"]
    page.goto(f"{BASE}/p/{row['slug']}", wait_until="networkidle")
    page.wait_for_timeout(700)
    assert page.locator(".rp").count() == 1
    _assert_layered_background(_background_design(page))
    page.set_viewport_size({"width": 390, "height": 844})
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(500)
    overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 2, f"published layered background overflows by {overflow}px"
    page.evaluate(
        """({ slug, key }) => fetch('/api/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, editKey: key }),
        })""",
        {"slug": row["slug"], "key": row["editKey"]},
    )


# ---------------------------------------------------------------------------
# Hosting analytics failures must never interrupt the application.
# The platform injects Umami (manus-analytics.com) and Plausible into every
# HTML response. Extensions block them (ERR_BLOCKED_BY_CLIENT) and DNS
# sinkholes resolve them to 0.0.0.0 (ERR_ADDRESS_INVALID). Locally the tags
# are not injected, so the test adds the exact production tags itself.
# ---------------------------------------------------------------------------
PLATFORM_TAGS = (
    '<script>window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };</script>'
    '<script defer src="https://plausible.io/js/script.file-downloads.hash.outbound-links.pageview-props.revenue.tagged-events.js"></script>'
    '<script defer src="https://manus-analytics.com/script.js" data-website-id="00000000-0000-0000-0000-000000000000"></script>'
)


@pytest.mark.parametrize("failure", ["blockedbyclient", "addressunreachable"])
def test_blocked_platform_analytics_cannot_interrupt_the_app(browser, failure):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    page_errors, failed = [], []
    pg.on("pageerror", lambda e: page_errors.append(str(e)))
    pg.on("requestfailed", lambda r: failed.append(r.url))

    def analytics(route):
        route.abort(failure)

    def html(route):
        resp = route.fetch()
        body = resp.text()
        if "manus-analytics.com/script.js" not in body:
            body = body.replace("</head>", PLATFORM_TAGS + "</head>", 1)
        route.fulfill(response=resp, body=body)

    pg.route("**://manus-analytics.com/**", analytics)
    pg.route("**://plausible.io/**", analytics)
    pg.route(lambda url: url.rstrip("/") == BASE or url.startswith(BASE + "/p/") or url.startswith(BASE + "/#"), html)
    seed(pg)
    try:
        pg.goto(BASE + "/", wait_until="networkidle")
        assert pg.locator("h1").first.is_visible()
        pg.goto(BASE + "/#/app/overview", wait_until="networkidle")
        pg.wait_for_timeout(800)
        assert "Smoke" in pg.content()
        pg.goto(BASE + "/#/app/settings", wait_until="networkidle")
        pg.wait_for_timeout(800)
        assert "Backend online" in pg.content() or "online" in pg.content().lower()
        pg.goto(BASE + "/#/preview/p/pf_smoke", wait_until="networkidle")
        pg.wait_for_timeout(600)
        assert pg.get_by_text("Smoke Tester").first.is_visible()
        health = pg.evaluate("() => fetch('/api/health').then(r => r.status)")
        assert health == 200
        assert any("manus-analytics.com" in u for u in failed) and any("plausible.io" in u for u in failed), failed
        assert not page_errors, page_errors
    finally:
        ctx.close()


def test_no_content_security_policy_violations(page):
    """The app must run under its CSP: no blocked scripts, no eval, no inline
    handler refusals on any core route (the DevTools 'Issues' complaint)."""
    seed(page)
    page.add_init_script(
        """window.__cspViolations = [];
        window.__evalCalls = 0;
        document.addEventListener('securitypolicyviolation', (e) => {
          window.__cspViolations.push({
            directive: e.violatedDirective,
            blocked: e.blockedURI,
            source: e.sourceFile,
            line: e.lineNumber,
          });
        });
        // Playwright's own injected utility script uses eval to run page
        // functions; ignore those frames so only page code is counted.
        const wrap = (fn, name) => function (...args) {
          const stack = new Error().stack || '';
          if (!/UtilityScript|playwright/i.test(stack)) {
            window.__evalCalls += 1;
            window.__evalNames = (window.__evalNames || []).concat(name);
          }
          return fn.apply(this, args);
        };
        window.eval = wrap(window.eval, 'eval');
        window.Function = wrap(window.Function, 'Function');"""
    )
    routes = ["/", "/#/templates", "/#/app/overview", "/#/app/settings", "/#/app/create", "/#/app/editor/pf_smoke", "/#/preview/p/pf_smoke"]
    for route in routes:
        page.goto(BASE + route, wait_until="networkidle")
        page.wait_for_timeout(600)
        page.mouse.wheel(0, 4000)
        page.wait_for_timeout(400)
    violations = page.evaluate("window.__cspViolations")
    assert violations == [], violations
    assert page.evaluate("window.__evalCalls") == 0, page.evaluate("window.__evalNames")
