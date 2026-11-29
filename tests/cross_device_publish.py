"""Cross-device publishing check against a running server.

Publishes a portfolio through the public API, then opens the public URL in a
fresh browser context with no localStorage / IndexedDB, verifies content and
images, updates it, checks owner-only writes and unpublish, and cleans up.

Usage:
  BASE_URL=http://127.0.0.1:3000 python3 tests/cross_device_publish.py
"""
from __future__ import annotations

import json
import os
import secrets
import sys
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
CHROME = os.getenv("CHROMIUM_PATH", "/usr/bin/chromium")
SLUG = f"crosstest-{secrets.token_hex(3)}"
PNG = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def call(path, payload=None, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method=method or ("POST" if data else "GET"),
        headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode()


def portfolio(title="Cross Device", name="Cross Device Tester"):
    return {
        "id": "pf_local_only",
        "slug": SLUG,
        "name": name,
        "status": "draft",
        "theme": "minimal-dark",
        "editKey": "LOCAL-SECRET-KEY",
        "sourceNote": "private note that should not be published",
        "profile": {
            "name": name,
            "title": title,
            "intro": "Published from browser one and read from browser two.",
            "about": "This paragraph exists only in the backend database.",
            "location": "Bengaluru",
            "email": "cross@example.com",
            "phone": "",
            "avatar": PNG,
            "links": [{"label": "GitHub", "url": "https://github.com/example"}],
        },
        "skills": [{"name": "Python", "category": "Languages"}],
        "projects": [{"name": "Database project", "description": "Stored server-side.", "tech": ["Python"], "link": ""}],
        "experience": [],
        "education": [],
        "certifications": [],
        "achievements": [],
        "publications": [],
        "research": [],
        "leadership": [],
        "extracurricular": [],
        "custom": [],
        "sections": [{"type": t, "label": t.title(), "visible": True} for t in ("about", "skills", "projects", "contact")],
        "design": {"accent": "#e9a93f", "headingFont": "default", "radius": "default", "density": "default", "scale": 1},
        "seo": {"title": "", "description": "", "index": True},
    }


def main() -> int:
    failures = []
    status, body = call("/api/publish", {"slug": SLUG, "data": portfolio(), "editKey": ""})
    print("publish", status)
    assert status == 200, body
    published = json.loads(body)
    key = published["editKey"]
    assert published["url"].endswith(f"/p/{SLUG}"), published["url"]

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        # A completely fresh context: no localStorage, no IndexedDB, no cookies.
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE + f"/p/{SLUG}", wait_until="networkidle")
        page.wait_for_timeout(900)
        text = page.locator("body").inner_text()
        if "Cross Device Tester" not in text:
            failures.append("name missing in fresh browser")
        if "Published from browser one" not in text:
            failures.append("intro missing in fresh browser")
        if "Database project" not in text:
            failures.append("project missing in fresh browser")
        if key in page.content() or "LOCAL-SECRET-KEY" in page.content():
            failures.append("editing credential leaked into public page")
        if "private note" in page.content():
            failures.append("private source note leaked into public page")
        avatar = page.locator(".pf-scroll img").first
        if avatar.count() == 0:
            failures.append("avatar image not rendered")
        else:
            natural = avatar.evaluate("el => el.naturalWidth")
            if not natural:
                failures.append("avatar image did not load")
        if page.locator("text=Edit portfolio").count() or page.locator("text=Sign out").count():
            failures.append("owner-only UI shown to anonymous visitor")
        print("fresh browser errors:", errors)
        if errors:
            failures.append(f"page errors: {errors}")
        # Mobile viewport, still no local storage.
        page.set_viewport_size({"width": 390, "height": 844})
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(500)
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if overflow > 2:
            failures.append(f"mobile overflow {overflow}px")

        # Owner updates the same URL.
        updated = portfolio(title="Cross Device Updated")
        status, body = call("/api/publish", {"slug": SLUG, "data": updated, "editKey": key})
        print("update", status)
        if status != 200:
            failures.append(f"owner update failed: {status} {body}")
        page.set_viewport_size({"width": 1280, "height": 900})
        page.goto(BASE + f"/p/{SLUG}", wait_until="networkidle")
        page.wait_for_timeout(600)
        if "Cross Device Updated" not in page.locator("body").inner_text():
            failures.append("updated content not served at the same URL")

        # Wrong key cannot overwrite or unpublish.
        status, _ = call("/api/publish", {"slug": SLUG, "data": portfolio(name="Hijacker"), "editKey": "wrong-key"})
        if status != 409:
            failures.append(f"wrong key publish returned {status}, expected 409")
        status, _ = call("/api/unpublish", {"slug": SLUG, "editKey": "wrong-key"})
        if status != 403:
            failures.append(f"wrong key unpublish returned {status}, expected 403")

        # Unpublish hides the page everywhere.
        status, _ = call("/api/unpublish", {"slug": SLUG, "editKey": key})
        print("unpublish", status)
        if status != 200:
            failures.append(f"owner unpublish failed: {status}")
        status, _ = call(f"/api/published/{SLUG}")
        if status != 410:
            failures.append(f"unpublished API returned {status}, expected 410")
        response = page.goto(BASE + f"/p/{SLUG}", wait_until="networkidle")
        if response.status != 410:
            failures.append(f"unpublished page returned {response.status}, expected 410")

        # Republish at the same address, then clean up.
        status, body = call("/api/publish", {"slug": SLUG, "data": portfolio(), "editKey": key})
        if status != 200:
            failures.append(f"republish failed: {status} {body}")
        status, _ = call("/api/delete", {"slug": SLUG, "editKey": key})
        if status != 200:
            failures.append(f"cleanup delete failed: {status}")
        response = page.goto(BASE + f"/p/{SLUG}", wait_until="networkidle")
        if response.status != 404:
            failures.append(f"deleted page returned {response.status}, expected 404")
        browser.close()

    print("RESULT", "PASS" if not failures else "FAIL")
    for failure in failures:
        print(" -", failure)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
