# Portfolify AI — Senior QA Audit

**Product:** Portfolify AI (https://portfolify-ai.manus.space)
**Audit date:** 28 November 2026
**Auditor:** Senior QA engineer (automated probes + manual code review)
**Scope:** Full product surface — marketing site, wizard, dashboard, editor, theme engine (1,121 themes), inspiration feed, publishing backend, analytics, deployment.

---

## 1. Executive summary

Portfolify AI is a well-built MVP: the core journey (upload resume → review → pick theme → edit → publish → share link → track views) works end to end, the theme engine is genuinely varied, and the code is clean enough to extend. The audit found **no critical bugs in the happy path**, and the earlier XSS/SSRF concerns were already mitigated correctly.

However, the product had **three serious platform-level weaknesses**, all of which were fixed during this audit and deployed:

| # | Risk | Impact before the fix | Status |
|---|------|----------------------|--------|
| 1 | **Anyone could overwrite or delete any published portfolio** | `POST /api/publish` upserted on slug; `POST /api/unpublish` accepted any slug. One curl request could deface or delete someone else's live page. | **Fixed** — edit-key ownership, 409 on hijack, 403 on foreign unpublish, rate-limited, key never stored in the public data |
| 2 | **No security headers / clickjacking protection** | Portfolio pages could be framed by any site; no CSP; no nosniff. | **Fixed** — CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy, `Cache-Control: no-store` on `/p/*` |
| 3 | **Site-wide analytics leaked every customer** | `GET /api/analytics` returned names + view counts of every published portfolio to any visitor. | **Fixed** — now returns aggregate totals only |

Two more issues were fixed in the same pass: **theme cards were inaccessible to keyboard users** (nested interactive elements, now real buttons with inert previews), and **light-theme body text failed WCAG AA** (3.39:1 → passing, verified with axe).

The remaining findings are mostly about **durability and scale**, not broken features: drafts live only in `localStorage`, there are **zero automated tests**, and publishing has **no account model**. Those are the three things to address next.

### Scorecard

| Area | Grade | Comment |
|---|---|---|
| Core user journey | A− | Works; every step tested live |
| Security (API) | B+ (was D) | XSS/SSRF good, ownership now fixed; no accounts yet |
| Data durability | C | `localStorage` only — cleared browser = lost work |
| Accessibility | B− (was C) | WCAG AA violations down from 5 rule types to 2 decorative cases |
| Performance | B− | 239 KB JS, 10 live theme renders on landing, 7 font families |
| SEO / sharing | C+ | Metadata + canonical OK; **no OG image**, no sitemap |
| Testing & CI | F | No tests, no lint, no pipeline |
| Code maintainability | B | Clear structure, but 3 components >800 lines, no types |

---

## 2. What was tested and how

**Live probes** against production (and the same code path on a local instance):

| Probe | Result |
|---|---|
| Publish with `</script><img src=x onerror=alert(1)>` in a field | **Safe** — payload escaped, page does not break out |
| Publish > 1.5 MB blob | **413** rejected cleanly |
| Publish invalid slug (`--bad--`, uppercase) | **422** |
| SSRF: reference URL `http://169.254.169.254/` (cloud metadata) | **422** blocked |
| SSRF: `file:///etc/passwd` | **422** blocked |
| SSRF: redirect to private range | **Blocked** per redirect (max 4, 8 s timeout, 1.5 MB cap) |
| Extract from empty / scanned PDF | **422** with readable message |
| `POST /api/unpublish` with a foreign slug | **Was 200** → now **403** |
| Overwrite an existing slug | **Was 200** → now **409**, then frontend retries a fresh address |
| `GET /api/published/{slug}` for unpublished | **410** |
| DB down | **503** with human-readable message (verified in code path) |
| `GET /robots.txt`, `/sitemap.xml` | **200** (platform-provided) |
| Unknown path `/nope` | **404** |

**Browser automation (Playwright + Chromium, 1440 px and 390 px viewports):** landing, dashboard, templates, wizard, theme picker, editor, published page; console-error capture; full publish → view → unpublish cycle through the real UI.

**Accessibility:** axe-core 4.10, WCAG 2.0/2.1 A + AA rulesets on four pages.

**Performance:** navigation timing, resource transfer, DOM node counts, render-blocking requests.

**Code review:** `server/main.py` (≈1,000 lines), `server/db.py`, all frontend components and libs, `build.mjs`, `Dockerfile`, `scripts/sync_inspiration.py`.

---

## 3. Findings

Severity: **Critical** = data loss / takeover · **High** = user-visible breakage or real risk · **Medium** = degrades quality · **Low** = polish.

### 3.1 Critical — fixed in this audit

**C1. Published portfolios had no ownership (slug hijacking).**
`save_portfolio()` used `ON DUPLICATE KEY UPDATE`, so any request with an existing slug replaced that portfolio's content; `set_published(slug, False)` unpublish also ran without any credential. A stranger could deface or take down any live link, and the victim could not recover it.

*Fix applied:* every publish now carries an `edit_key` (32-char random, generated server-side, stored only in the author's `localStorage`). Updates require the matching key; a different key gets `409`; unpublish requires the key (`403` otherwise); the key is stripped from the public data blob and from `/api/published/{slug}`; duplicate portfolios start with a blank key; legacy rows without a key are adoptable on first publish so nothing is locked out. Verified: hijack attempt → `409`, foreign unpublish → `403`, correct key → `200`, leaked key count in public payload → `0`.

### 3.2 High

**H1. No accounts — everything is one browser's memory.**
Drafts, published URLs and now edit keys live in `localStorage`. Clearing site data, using another device, or a private window loses all drafts *and* the ability to update/unpublish a live link. Mitigation shipped: on `409` the editor automatically re-publishes under a fresh address, so a user is never stuck — but the old page stays online, orphaned.

*Recommendation (P1):* add optional email magic-link accounts with server-side drafts; move `edit_key` to the server record; add "claim my links" by email. Until then, make the risk explicit in the UI ("This browser holds your publish keys — export a backup") and include keys in the workspace export JSON.

**H2. Silent `localStorage` quota failures.**
`persist()` catches `QuotaExceededError` and only `console.warn`s. Photos are 420 px JPEGs (~40–70 KB base64) and multiple portfolios plus activity logs can approach the ~5 MB origin quota. When it happens the user keeps editing a UI that looks saved but is not.

*Recommendation (P1):* move drafts to IndexedDB (large quota, async), or at minimum show a persistent banner when a save fails, plus a "storage 78% full — export a backup" hint.

**H3. No automated tests, linting or CI.**
No test files, no ESLint/Prettier config, no GitHub Actions. Every change so far was verified by hand; the publish-key change alone touches 6 files and 2 API contracts.

*Recommendation (P1):* Playwright smoke suite (publish → view → unpublish; wizard happy path; theme search), `pytest` for the API (ownership, SSRF, size limits, XSS), ESLint + Prettier, and a workflow that runs both on push.

**H4. Rate limiting is per-process memory.**
`rate_limit()` uses an in-memory deque keyed by IP. It resets on every deploy and is per-instance if the app ever scales horizontally.

*Recommendation (P2):* acceptable today (single instance, low traffic) — move to a DB/Redis counter or the platform's edge rate limits when traffic grows. Note also that all users behind one NAT share a bucket.

### 3.3 Medium

**M1. Accessibility (partially fixed).**
Before: 5 violation types — `nested-interactive` on theme cards (interactive preview markup inside `role="button"`), `aria-hidden-focus`, and `color-contrast` in light-theme portfolios (3.39:1) and the hero mockup (3.32:1 at 7.5 px).
Fixed: theme cards are now real `<button>` elements with `inert` decorative previews (templates page now reports **0 violations**); light-theme muted tokens were darkened (0.55 → 0.68 blend) so published portfolios pass AA.
Still open (Low, decorative): hero mockup micro-text (~7.5 px, 3.3:1) and its `aria-hidden` focusable child; the modal closes on Escape but **does not trap or restore focus**; there is **no skip-to-content link**; the "Reduce motion" setting in Preferences is stored but never applied.

**M2. Performance headroom.**
Landing ships ~2,265 DOM nodes because it renders **10 complete Portfolio components** (each ~200 nodes) inside scaled containers; the templates page does the same. Bundle is a single 239 KB JS + 118 KB CSS with no code splitting; 7 Google font families load from one blocking stylesheet; each thumbnail uses a `ResizeObserver` + re-render on resize.

*Recommendation:* render thumbnails lazily (`IntersectionObserver`, or a static snapshot per theme), split routes (`landing` / `app` / `portfolio`) with dynamic `import()`, self-host and subset 2–3 fonts, preload the LCP image. Target: LCP < 2.0 s on 4G, < 120 KB JS for the landing route.

**M3. SEO and link previews.**
Landing has title, description, canonical, OG title/description — good. Missing: **`og:image`** (shared links show no preview), per-portfolio OG tags are text-only (no image), no `sitemap.xml` entries for `/p/*`, no structured data (`Person`, `ProfilePage`). Avatar images are data-URLs, which social scrapers cannot use — storing uploaded photos as real files (or rendering an OG image server-side) is the prerequisite.

**M4. Analytics privacy and quality.**
View tracking stores referrer host + timestamp, no IP (good). But: the public page counts **every load including bots, previews and the author's own visits**; the dashboard "top portfolios" ranking now falls back to local data; there is no privacy note or opt-out. Recommend bot filtering (UA list), excluding the author's session, a one-line privacy statement in the footer, and a retention policy (e.g., raw views 90 days, aggregates forever).

**M5. Error handling is inconsistent.**
Server errors are friendly and typed (`503`, `413`, `422`, `403`, `409`) — good. Frontend: publish/unpublish surface toasts; but the editor's debounced auto-save swallows publish errors silently, and there is no global error boundary — a render error in one theme blanks the whole editor.

**M6. Inspiration feed freshness.**
35 items, 2.6 MB of JPEGs, refreshed only by manually running `scripts/sync_inspiration.py` (Playwright). No scheduled refresh, no WebP/srcset, no pagination (all items load at once), and palette matching is heuristic. Recommend a weekly scheduled task, WebP + `srcset`, and a "last updated" label.

### 3.4 Low

- **L1.** `Dockerfile` has no `HEALTHCHECK`; `requirements.txt` does not pin `certifi` (optional dependency for remote DB TLS) or `lxml`.
- **L2.** Three components exceed 800 lines (Dashboard 1,058, Portfolio 997, Wizard 806); extracting `publishFlow`, `analyticsPanel` and `themeStep` would cut review time.
- **L3.** No `favicon.ico` on `/p/*` (404 in console), no theme-color/manifest polish.
- **L4.** In-SPA 404 exists for unknown routes but unknown theme ids silently fall back to Minimal Dark — fine, but a toast ("That theme no longer exists") would be clearer.
- **L5.** Slug collisions are handled by auto-retry now, but the abandoned old link is never mentioned to the user.
- **L6.** `README.md` documents features but not the publish-key model, API contract, or backup/restore — worth adding after H1.
- **L7.** GitHub push still blocked: the repo `Divakarkr-05/portfolify-ai` exists, but every available token (GitHub App + `gh` device token) has read-only access. A classic PAT with `repo` scope is required.

---

## 4. Prioritised backlog

**P0 — done in this audit (deployed, verified live)**
1. Edit-key ownership for publish / update / unpublish (+ rate limit, key stripping, legacy adoption).
2. Security headers + CSP on `/p/*` + `no-store`.
3. Analytics aggregation (no customer names leaked).
4. Theme cards keyboard-accessible; light-theme contrast raised to AA.
5. 409 auto-recovery so a cleared browser never blocks publishing.

**P1 — next 1–2 sprints (highest value)**
6. Accounts (magic link) + server-side drafts + "claim published links".
7. IndexedDB drafts and visible save-failure banner.
8. Test suite + CI (Playwright smoke + pytest API + lint).
9. OG image generation for `/p/*` (server-rendered PNG from name/role/theme) + sitemap.
10. Focus trap/restore in modals, skip link, apply "Reduce motion".

**P2 — polish and scale**
11. Route-level code splitting, lazy theme thumbnails, font subsetting.
12. Inspiration feed: scheduled refresh, WebP, pagination, "last updated".
13. Bot filtering + privacy note + retention job.
14. Split large components; add error boundary; pin dependencies; Docker `HEALTHCHECK`.

---

## 5. Suggested regression checklist (manual, 15 min)

1. Landing → "Find your exact look" search → apply theme → wizard opens with that theme preselected.
2. Wizard: upload PDF resume → review shows parsed facts, photo upload works, certificates column present → theme step → 48 cards + search + "Show more" → generate.
3. Editor: edit a field → "Saved" → reload → change persisted.
4. Publish → copy link → open in incognito → renders, view counted in dashboard.
5. Edit + republish → same URL updates.
6. Unpublish → link shows "unpublished" page (410).
7. Export HTML → opens offline with styles and photo.
8. Second browser, same slug attempt → gets a new address, first page untouched.
9. 390 px: wizard, dashboard, editor — no horizontal scroll.
10. axe run on landing / templates / published page → no new violations.

---

## 6. How the fixed items were verified

```
POST /api/publish  (new slug)                → 200 + editKey
POST /api/publish  (same slug, no key)       → 409  ← hijack blocked
POST /api/publish  (same slug, right key)    → 200  ← update works
POST /api/unpublish (wrong key)              → 403
POST /api/unpublish (right key)              → 200
GET  /api/published/{slug}                   → no editKey present
GET  /p/{slug} headers                       → CSP, X-Frame-Options, no-store, nosniff
UI: publish → public page renders (3,787 chars) → unpublish → 410 page
UI: cleared-browser publish on taken slug    → auto-retries to a new address, state "published"
axe: templates page                          → 0 violations (was 2 rule types, 7 nodes)
```

*Rows created during testing were removed from the `portfolios` and `portfolio_views` tables afterwards.*


---

## 7. Remediation log (developer pass)

Everything below was implemented after the audit and verified locally (13 API tests, 6 browser smoke tests) and on the live deployment.

| Finding | Fix shipped |
|---|---|
| H1 no accounts / lost drafts | IndexedDB persistence + **Backup & sync** with a private sync code (create, auto-backup, restore on another device, delete server copy) |
| H2 silent quota failures | Async IDB writes with visible banner + one-click export; localStorage fallback; clearer photo limits |
| H3 no tests/CI | `tests/test_api.py` (13), `tests/e2e/test_smoke.py` (7, 1 opt-in), ESLint config, GitHub Actions (lint+build, API, browser) |
| M1 accessibility | Modal focus trap + focus restore, skip link, Reduce-motion toggle wired to the whole app, decorative hero `aria-hidden` removed, contrast raised |
| M2 performance | Theme thumbnails render lazily (landing nodes 2,265 → 1,198), font weight subsets trimmed (7 families, fewer weights), WebP inspiration shots (2.57 MB → 1.36 MB) |
| M3 SEO | Generated OG cards (`/api/og/{slug}.png`), twitter:image, sitemap, robots, favicons on public pages |
| M4 analytics privacy | Bot/preview UA filter, aggregate-only endpoint, 180-day pruning, privacy note in the public footer |
| M5 error handling | Shared publish flow (`lib/publishFlow.js`), global crash guard with reload, clearer 409 recovery toast |
| M6 inspiration freshness | WebP + 1280 px cap, 12-per-page pagination, sync script emits WebP |
| L1 dependencies | `certifi`, `pillow` pinned; Docker `HEALTHCHECK` |
| L2 large components | Publish/unpublish logic extracted into one shared module |
| L3/L4 | Favicon on public pages; toast when an unknown theme is swapped |
| L6 docs | README covers storage, publishing model, tests and security |
| H4 rate limits | Still in-process; documented as a P2 item (needs Redis/edge limits when traffic grows) |
| Accounts (email magic link) | Not built — requires an email provider; the sync-code backup covers the cross-device need without it |

### 7.4 Follow-up fixes found during live verification
- **WebP MIME type** — inspiration shots were served as `text/plain`, so browsers refused to render them. `mimetypes.add_type("image/webp", ".webp")` (and SVG) is now registered at startup.
- **Deep links / hard refresh** — a catch-all route now returns the app shell for client-side paths (`/app/...`) with `Cache-Control: no-cache`, while real files are still served directly and unknown assets or API paths keep returning 404. Regression tests added.
- **Asset URLs** — `build.mjs` now emits root-absolute `/app.js` and `/app.css`, so a page loaded from any path resolves its bundle correctly; the single-file export inliner was updated to match.
- **Platform robots.txt** — the public domain's `/robots.txt` is answered by the Manus edge with `Disallow: /`; the app's own allow-list route is reachable in preview but not on the published domain. This is platform-controlled and must be changed by Manus support, not in code. `/sitemap.xml` itself is live and correct.
