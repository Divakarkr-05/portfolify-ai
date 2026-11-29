"""App-wide navigation audit for Portfolify AI.

Clicks every visible in-app link and button on every route and reports the
destination, rendering state and any 404 / blank page / console error.
Destructive or externally network-bound controls are skipped here and covered
by the dedicated publish/export/generation tests instead.

Usage:
  BASE_URL=http://127.0.0.1:3000 python3 tests/nav_audit.py
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "e2e"))
from test_smoke import _regression_workspace  # noqa: E402

BASE = os.getenv("BASE_URL", "http://127.0.0.1:3000").rstrip("/")
CHROME = os.getenv("CHROMIUM_PATH", "/usr/bin/chromium")
ROUTES = [
    "/",
    "/#/app/overview",
    "/#/app/portfolios",
    "/#/app/templates",
    "/#/app/references",
    "/#/app/inspiration",
    "/#/app/quality",
    "/#/app/seo",
    "/#/app/assistant",
    "/#/app/analytics",
    "/#/app/settings",
    "/#/app/create",
    "/#/app/editor/pf_smoke",
    "/#/preview/p/pf_smoke",
    "/#/preview/minimal-dark",
    "/#/preview/minimal-light",
    "/#/preview/creative-dev",
    "/#/preview/corporate",
    "/#/preview/modern-glass",
]
SKIP_BUTTON = (
    "publish", "export", "delete", "remove", "reset", "disconnect", "sign out",
    "log out", "generate", "analyse", "analyze", "improve", "write", "fetch",
    "upload", "download", "clear", "capture", "connect", "start over",
)


def route_of(url: str) -> str:
    parsed = urlparse(url)
    return parsed.fragment or "/"


def main() -> int:
    report = {"routes": {}, "buttons_tested": 0, "links_tested": 0, "issues": []}
    seed = json.dumps(json.dumps(_regression_workspace()))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.add_init_script(f"localStorage.setItem('portfolify.workspace.v1', {seed})")
        errors: list[str] = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        def check(route: str, kind: str, label: str, href: str) -> None:
            page.wait_for_timeout(220)
            text = page.locator("body").inner_text()
            url = page.url
            blank = len(text.strip()) < 5
            moved = "This page moved on" in text
            if blank or moved:
                report["issues"].append(
                    {"route": route, "kind": kind, "label": label, "href": href, "result": url, "blank": blank, "404": moved}
                )

        for route in ROUTES:
            page.goto(BASE + route, wait_until="networkidle")
            page.wait_for_timeout(700)
            errors.clear()
            entry = {"buttons": 0, "links": 0, "skipped_buttons": []}

            # Links
            anchors = page.locator("a[href]")
            hrefs = anchors.evaluate_all("els => els.map(e => e.getAttribute('href'))")
            seen: set[str] = set()
            for href in hrefs:
                if href in seen or not href:
                    continue
                seen.add(href)
                if href.startswith(("http://", "https://", "mailto:", "tel:")):
                    if href.startswith(("http://", "https://")):
                        host = urlparse(href).hostname or ""
                        if not host:
                            report["issues"].append({"route": route, "kind": "link", "label": href, "result": "invalid host"})
                    continue
                if href.startswith("#") and not href.startswith("#/"):
                    target = href[1:]
                    if target and page.locator(f"#{target}").count() == 0:
                        report["issues"].append({"route": route, "kind": "link", "label": href, "result": "missing anchor target"})
                        continue
                    before = page.url
                    page.locator(f"a[href='{href}']").first.evaluate("el => el.click()")
                    check(route, "anchor", href, href)
                    if page.url != before and route.startswith(("/#/preview", "/#/app/editor")):
                        report["issues"].append({"route": route, "kind": "anchor", "label": href, "result": page.url})
                    entry["links"] += 1
                    report["links_tested"] += 1
                    page.goto(BASE + route, wait_until="networkidle")
                    page.wait_for_timeout(200)
                    continue
                # Internal route link: click and verify its destination renders.
                page.goto(BASE + route, wait_until="networkidle")
                page.wait_for_timeout(300)
                link = page.locator(f"a[href='{href}']").first
                if link.count() == 0:
                    continue
                link.evaluate("el => el.click()")
                check(route, "link", href, href)
                entry["links"] += 1
                report["links_tested"] += 1
                page.goto(BASE + route, wait_until="networkidle")
                page.wait_for_timeout(200)

            # Buttons: reset the route before each click so every control is
            # exercised against the same starting state.
            page.goto(BASE + route, wait_until="networkidle")
            page.wait_for_timeout(500)
            labels = page.locator("button:visible").evaluate_all(
                "els => els.map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 60))"
            )
            for i, label in enumerate(labels[:24]):
                low = label.lower()
                if any(word in low for word in SKIP_BUTTON):
                    entry["skipped_buttons"].append(label)
                    continue
                page.goto(BASE + route, wait_until="networkidle")
                page.wait_for_timeout(350)
                buttons = page.locator("button:visible")
                if i >= buttons.count():
                    break
                buttons.nth(i).evaluate("el => el.click()")
                check(route, "button", label, "")
                page.keyboard.press("Escape")
                entry["buttons"] += 1
                report["buttons_tested"] += 1

            if errors:
                report["issues"].append({"route": route, "kind": "console", "result": errors[:5]})
            report["routes"][route] = entry

        browser.close()

    out = HERE.parent / "nav-audit.json"
    out.write_text(json.dumps(report, indent=2), "utf-8")
    print(json.dumps({
        "buttons_tested": report["buttons_tested"],
        "links_tested": report["links_tested"],
        "routes": len(report["routes"]),
        "issues": len(report["issues"]),
    }, indent=2))
    for issue in report["issues"]:
        print("ISSUE", issue)
    return 1 if report["issues"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
