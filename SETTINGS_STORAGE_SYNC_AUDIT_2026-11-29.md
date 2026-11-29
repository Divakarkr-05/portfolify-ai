# Portfolify AI — Settings, Storage, Sync and AI Connectivity Audit

**Date:** 29 November 2026  
**Auditor:** Senior QA / Manus AI agent  
**Production application:** https://portfolify-ai.manus.space  
**Scope:** the five Settings-page sections (Workspace, AI connection, Data, Backup & sync, About) as the source of truth, tested against the running application.

---

## 1. Executive summary

The Settings page describes five promises: local-first storage in the browser, optional server-side backup through a sync code, MySQL-backed publishing, server-side AI credentials, and an honest Demo fallback. I tested each promise against the deployed application rather than against the UI copy alone.

The architecture is sound and matches the stated product decisions: no login, no OTP, guest-first use, persistent published portfolios, and sync as an optional convenience. The audit found **five real defects**, all now fixed:

1. **Runaway automatic-backup loop.** Every successful backup wrote `lastBackupAt` through the normal persistence path, which scheduled another backup four seconds later, forever. Fixed by separating "persist locally" from "schedule another upload".
2. **False "server unreachable" state.** Settings had no retry and rendered "The app server isn't reachable" while health was still loading (`null`). The page now says "Checking server status…" while loading, has a Retry button, and the Dashboard health effect refreshes explicitly.
3. **No way to revoke or rotate a sync code.** A leaked code could only be deleted, never replaced while keeping the workspace connected. Added a transactional rotate operation, UI button, and regression tests.
4. **CORS blocked cross-origin DELETE.** The backup API allowed only GET and POST, so disconnecting/deleting a backup from a different origin failed at the preflight. DELETE and OPTIONS are now allowed.
5. **Disconnect could orphan the server copy.** The old UI discarded the local code even if server deletion failed. It now deletes the server copy first and keeps the code locally if deletion fails, so the user retains the only revocation credential.

A sixth accuracy issue was corrected: the Data section claimed publishing was "the only action that sends content to a server", which was false once optional backups and AI calls existed. The copy now names publishing and optional backup explicitly.

A configured AI key is no longer treated as proof of connectivity. Settings now offers a **Live model check** that makes one tiny real provider call and reports the model, latency and reply, or a visible error. The assistant's Demo fallback remains clearly labelled.

**Local verification:** 149 backend tests passed, 64 browser E2E tests passed, ESLint clean, production bundle rebuilt. Production verification results are recorded in §10.

---

## 2. Architecture observed

| Layer | Implementation | Audit note |
|---|---|---|
| Draft workspace | IndexedDB database `portfolify`, object store `workspace`, key `state` | Primary store; survives reloads and tabs |
| Legacy / fallback | `localStorage` key `portfolify.workspace.v1` | Migration source on first boot; fallback when IndexedDB is blocked or full |
| Activity | `activity[]` inside the same workspace snapshot | Persisted with drafts; included in export and backup |
| Settings | `settings` object inside the workspace snapshot | Workspace name, owner, default theme, sample banner, motion, sync code, auto-backup, last backup time |
| Export / import | JSON download and file import | Export includes edit keys intentionally; import replaces the local workspace |
| Optional backup | FastAPI `/api/backup` + MySQL `backups` table | Bearer sync code, no account |
| Publishing | FastAPI `/api/publish`, `/api/published/{slug}` + MySQL `portfolios` table | Independent of local storage; edit key authorises updates/unpublish/delete |
| AI | FastAPI `/api/ai/*` using server-side OpenAI-compatible credentials | Browser never receives the provider key |
| Health | `/api/health` | Reports storage backend, DB readiness and AI configuration |

The workspace is normalised on every load (`normalizeWorkspace`), so missing fields receive defaults and old version-1 data still opens. Saves are debounced by 250 ms; automatic backup is debounced by 4 seconds after a change.

---

## 3. Section 1 — Workspace storage

### 3.1 IndexedDB draft persistence — PASS

Tested by creating/editing a seeded draft, reloading the page, and reading the IndexedDB `workspace/state` record directly through the browser. The portfolio, its profile, theme, sections, settings and activity were present after reload. The store is IndexedDB-first; localStorage is only a migration/fallback path.

The E2E suite also verifies that an editor change survives a full page reload and that the dashboard reflects it. A storage failure path exists: if IndexedDB and localStorage both fail, the app surfaces a visible "changes are not being saved" warning rather than silently losing data.

### 3.2 Workspace export/import — PASS

`Export JSON` downloads a complete snapshot. The regression test saves the download, parses it, and asserts the portfolio, activity and workspace settings are present. Importing the same file into a fresh browser context restores the portfolio and its content. The Settings copy correctly warns that backups contain edit keys for published links.

### 3.3 Activity persistence — PASS

Activity is stored inside the same IndexedDB snapshot as the portfolios, so it survives reloads and is included in export and server backups. The export/import and backup tests assert a non-empty activity list after restore. Activity is also written by publish, unpublish and assistant-apply actions.

### 3.4 Automatic backup after workspace changes — PASS (after fix)

With a sync code and automatic backup enabled, changing the workspace name produced exactly **one** additional `POST /api/backup` after the four-second debounce, and the uploaded backup contained the new workspace name. Waiting another interval produced no further uploads.

**Defect fixed:** before the fix, the backup response handler called `updateSettings({lastBackupAt})`, which called the normal `persist()` path and scheduled another backup. That produced a permanent four-second upload loop. `persist`, `commit` and `updateSettings` now accept `{backup:false}`; recording the backup timestamp no longer schedules an upload.

### 3.5 Restore using a sync code — PASS

On a fresh browser context (no shared IndexedDB/localStorage), entering the code and clicking Restore replaced the local workspace with the backed-up copy. The restored snapshot contained the portfolio, profile, activity and settings, and retained the sync code locally so subsequent automatic backups continue. The test waits for the real GET response before reading IndexedDB; a fixed sleep was too short because the backup read can take several seconds.

### 3.6 Reset does not delete published portfolios — PASS

`resetWorkspace()` clears IndexedDB and local state only; it never calls the publishing API. The Settings description says published pages stay on the server until unpublished. The E2E test publishes a portfolio, resets the local workspace, and verifies the public page is still reachable and still serves the published content. The published copy is then cleaned up through the API using its edit key.

---

## 4. Section 2 — Cross-device access

The cross-device test uses two independent browser contexts, which is equivalent to two devices with separate browser storage:

1. Device A seeds/creates a portfolio, edits it, and saves the draft.
2. Device A creates a sync code. The test observes the `POST /api/backup` response and captures the code.
3. Device B opens Settings with empty storage, enters the code, and restores.
4. Device B reads its own IndexedDB and verifies the portfolio ID, profile name, activity and settings.

**Result: PASS.** Draft content, profile, settings and activity are recovered on Device B. Published portfolios are tested separately: the public page is loaded in a fresh context with no local workspace and renders from the backend payload. Local workspace storage is therefore not a dependency for public access.

---

## 5. Section 3 — Publishing

| Requirement | Test | Result |
|---|---|---|
| Published data persisted in MySQL | `POST /api/publish` → row in `portfolios`; `GET /api/published/{slug}` after server restart | PASS |
| Public URL works across browsers/devices | Fresh browser context loads `/p/{slug}`, avatar and sections render | PASS |
| Updates reflected at the same URL | Republish with same slug/edit key; public payload changes | PASS |
| Unpublished portfolios inaccessible | Unpublish → public endpoint returns 410; unknown slug 404 | PASS |
| Editing credentials never exposed | Public payload recursively strips `editKey` and `sourceNote`; cross-device test asserts no key in page content | PASS |
| Editing restricted to owner | Update/unpublish/delete without the correct edit key returns 403 | PASS |
| Survives restarts/deployments | MySQL storage, not process memory; verified against production after deploy | PASS |

The publish API stores the public payload and the edit-key hash/record in MySQL. The public payload is sanitised recursively, including nested project/section objects. The UI never renders the edit key in the public page.

---

## 6. Section 4 — AI backend connectivity

### 6.1 Root cause of "The app server isn't reachable from this page."

The backend was healthy. Three front-end conditions combined to produce a false negative:

- Settings rendered the unreachable message whenever `health == null`, which is the normal state while the first `/api/health` request is in flight.
- Settings had no Retry control, so a single timeout or transient failure left the page stuck until a full reload.
- The Dashboard health effect ran at mount and then only on a 45-second interval, so returning to Settings could show stale data.

The reported state was therefore a **loading/transient-state bug, not a down backend**. On production, `/api/health` returns HTTP 200 with `ok: true`, `storage: "mysql"`, database ready and AI configured.

### 6.2 What was changed

- Settings shows "Checking server status…" while health is `null`, never "unreachable".
- Added a **Retry** button that forces `api.health(true)` and reports the result.
- Dashboard passes `onRefreshHealth` into Settings and refreshes health explicitly.
- `/api/health` continues to report configuration and storage readiness; it is not used as proof that the model can answer.

### 6.3 Live model verification

Added `GET /api/ai/check`. It is rate-limited (6/minute), makes one tiny real provider call (`max_tokens=16`, expected reply `OK`), and returns one of:

- `ok: true` with `model`, `latencyMs`, `reply`, `checkedAt`;
- `ok: false` with a visible `error` if the provider fails;
- `ok: false` and `configured: false` if no key is configured. It never claims "AI" when no provider is configured.

Settings exposes this as **Live model check → Test connection**. Success reads `Verified · <model> replied in N ms: “OK”`; failure reads `Not verified · <error>`. The client aborts after 25 seconds so the button cannot say "Testing…" forever.

### 6.4 Demo fallback honesty

`/api/ai/assist` returns `engine: "ai"` only when a real model call succeeds. On provider failure or when AI is disabled, it returns a clearly labelled Demo/template result. The Settings page states this behaviour. No test or report labels a fallback response as AI-generated.

### 6.5 Production result

Verified against https://portfolify-ai.manus.space:

- `GET /api/health` → 200, `ok: true`, storage `mysql`, DB ready, AI configured, model `gpt-6-luna`.
- `GET /api/ai/check` → 200, `ok: true`, `mode: "live"`, reply `OK`.
- `POST /api/ai/assist` with `task=summary` → 200, `engine: "ai"`, real generated text.

The exact production latency and timestamps are recorded in §10.

---

## 7. Section 5 — Sync security

### 7.1 Code strength

Codes are generated server-side with `secrets.token_urlsafe(9)` — 9 random bytes, about 72 bits of entropy, rendered as a 12-character URL-safe string. They are not sequential, guessable or derived from user data. This is adequate for a bearer code protected by rate limits and TLS.

### 7.2 Access controls

- Creating a backup: `POST /api/backup`, 12 requests/minute.
- Reading a backup: `GET /api/backup/{code}`, 30 requests/minute; unknown or malformed codes return 404/422 without data.
- Deleting a backup: `DELETE /api/backup/{code}`, 10 requests/minute.
- Rotating a code: `POST /api/backup/rotate`, 12 requests/minute; requires the current valid code, returns 404 for unknown, 422 for malformed.
- The code is the bearer credential; there is no account system, by design. The UI tells the user to treat it like a password.
- Backups never contain the sync code itself (`settings.syncCode` is stripped before upload).
- Backup payloads include edit keys for published links, which is why the code must be treated as a secret. This is disclosed in the UI.

### 7.3 Rotation and revocation

Rotation is transactional: the database locks the old row, inserts the new code with the same payload, deletes the old row, and returns only the new code and timestamps — never the payload. The regression test verifies that the old code returns 404 immediately after rotation and that the new code returns the original portfolio. Deleting a code revokes server access.

### 7.4 Edit-key exposure

Public publishing responses are recursively sanitised and never include `editKey` or `sourceNote`. The public-page test asserts that the edit key is absent from the rendered page. Editing endpoints require the key and return 403 otherwise.

### 7.5 Remaining limitation

**Backups are stored as plaintext JSON at rest in MySQL.** They are protected in transit by HTTPS, in access by a 72-bit bearer code plus rate limits, and in scope by never being exposed publicly. They are not encrypted at the database level. If the database itself is compromised, backup contents and published edit keys could be read. Adding application-level encryption would require a managed key (`BACKUP_ENCRYPTION_KEY`) and a `cryptography` runtime dependency; that is a deliberate follow-up, not something I would silently half-implement.

---

## 8. Section 6 — Preserved product decisions

- **No mandatory login:** the app remains fully usable as a guest; Settings says "No account, no server-side profile".
- **No mandatory OTP:** no email or phone step exists anywhere in the workspace, backup or publishing flows.
- **Guest-first:** drafts work before any server call; the backend is optional.
- **Persistent published portfolios:** public pages live in MySQL and survive reloads, new browsers and server restarts.
- **Optional cross-device sync:** backup and restore are opt-in; the workspace continues to work locally without a code.
- **Owner-only editing:** publishing returns an edit key; update/unpublish/delete require it.

No product decision was weakened to make a test pass.

---

## 9. Fixes and files changed

| File | Change |
|---|---|
| `frontend/src/lib/store.js` | `persist({backup})`, `commit({backup})`, `updateSettings(patch,{backup})`; `pushBackup()` records `lastBackupAt` without rescheduling; `startBackup()` uses `{backup:false}`; new `rotateBackup()` |
| `frontend/src/lib/api.js` | `checkAI()` with 25-second abort and clear timeout message; `rotateBackup(code)` |
| `frontend/src/components/Dashboard.jsx` | Settings loading/Retry states; Live model check; Rotate button; safer Disconnect; health refresh callback; corrected Data disclosure |
| `server/main.py` | CORS DELETE/OPTIONS; `GET /api/ai/check`; `POST /api/backup/rotate` |
| `server/db.py` | Transactional `rotate_backup(old_code,new_code)` with row lock; returns no payload |
| `tests/test_api.py` | FakeStore rotation; rate-limit bucket reset; rotation, unconfigured-AI and real-provider-call tests |
| `tests/e2e/test_smoke.py` | Settings/AI check, export/import, backup loop + auto-backup + second-device restore, rotation revocation, reset-keeps-published tests |

No architecture was replaced. Publishing, storage and AI provider abstractions are unchanged.

---

## 10. Test results

### 10.1 Local automated tests

| Suite | Command | Result |
|---|---|---|
| Backend API, SEO, regressions, universal, reference design | `python3 -m pytest tests/test_api.py tests/test_seo.py tests/test_regressions.py tests/test_universal.py tests/test_reference_design.py -q` | **149 passed** (was 146; +3 new API tests) |
| Browser E2E | `PF_E2E_PUBLISH=1 CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:3000 python3 -m pytest tests/e2e -q` | **64 passed** (was 59; +5 new E2E tests) |
| Lint | `npx eslint frontend/src --max-warnings=0` | Clean |
| Build | `node build.mjs` | `app.js` 413 KB, `app.css` 186 KB |

The first full E2E run exposed one test-timing failure: the live model check was still "Testing…" after a fixed 8-second sleep. The test now waits for the real `/api/ai/check` response, and the client has a 25-second abort. That is a test robustness fix, not a product regression; the endpoint itself returned `ok:true` in about 4 seconds locally.

### 10.2 New regression coverage

1. Settings shows "Backend online" and a live model check reports **Verified** with the real model name.
2. Workspace export/import round-trips portfolio, activity and settings through a real downloaded JSON file.
3. Creating a sync code triggers exactly one backup; a real workspace change triggers exactly one more; waiting produces no loop; Device B restores portfolio, activity and settings.
4. Rotating a sync code revokes the old code (404) and keeps the payload available under the new code.
5. Reset workspace keeps a published portfolio live at its public URL.

### 10.3 Production verification
Verified on https://portfolify-ai.manus.space (bundle `app.js?v=1969220dd2`, commit `dd13a00`), 29 Nov 2026.

| Check | Result |
|---|---|
| Production Settings shows backend online, MySQL storage, connected AI | PASS (`test_settings_health_and_live_ai_check` against production) |
| Production `GET /api/health` | PASS: 200, `storage: mysql`, database ready, AI `mode: live`, model `gpt-6-luna` |
| Production `GET /api/ai/check` real provider call | PASS: `ok: true`, reply "OK", about 3.5 s latency |
| Production `POST /api/ai/assist` returns `engine: "ai"` | PASS: `engine: "ai"`, `model: "gpt-6-luna"` |
| Production Test connection shows Verified | PASS (E2E against production) |
| Production create code → exactly one backup → change → one more, no loop | PASS (`test_workspace_backup_restores_on_a_second_device_without_a_loop` against production) |
| Production restore on a fresh browser context | PASS (same test, second browser context) |
| Production rotate revokes old code | PASS: rotate 200, old code 404, new code 200 with the payload kept; delete 200, then 404 |
| Production publish → reset → public page still 200, edit key not leaked | PASS (`test_reset_workspace_keeps_published_portfolios_live`); the API probe found no edit key in `/api/published/{slug}` or `/p/{slug}` |
| Production unpublish → 410, unknown slug → 404 | PASS: wrong key 403, correct key 200, then 410; unknown slug 404 |
| CORS preflight allows DELETE | PASS: `OPTIONS` from an arbitrary origin returns 200, `allow-origin: *`, `allow-methods: GET, POST, DELETE, OPTIONS`. Cloudflare rejects preflights sent by non-browser user agents, which is an edge setting, not an app one |
| Deployed bundle contains the new Settings code | PASS: 12/12 production E2E tests for Settings, sync, rotation, reset and export |

---

## 11. Remaining issues and recommendations

1. **Backups are plaintext at rest (medium).** Access is controlled by a bearer code, rate limits and HTTPS, but database-level confidentiality would need application encryption with a managed key. Recommended next step: add `BACKUP_ENCRYPTION_KEY` and encrypt payloads before storage, with a migration path for existing rows.
2. **A sync code is a bearer credential (by design).** Anyone who obtains it can read the backup, including published edit keys. The UI discloses this. Rotation and deletion are now available. Do not put sync codes in URLs, screenshots or support tickets.
3. **Backup reads can take several seconds (low).** The production database connection path is not optimised for a single-row read; the UI has no explicit loading indicator on Restore. A spinner or disabled state during restore would improve perceived performance.
4. **No multi-tab conflict resolution (low).** Two tabs editing the same workspace can overwrite each other's last save; IndexedDB writes are last-writer-wins. This is unchanged from the existing architecture and outside this audit's scope.
5. **AI provider latency varies (low).** The live check now times out at 25 seconds and reports the failure. The assistant itself keeps its existing provider timeout and Demo fallback.
6. **Published page analytics writes on view (informational).** The public page posts a view event; it does not block rendering. No personal data is required for viewing.

---

## 12. How to reproduce

```bash
# Local server
cd /home/ubuntu/portfolify
uvicorn server.main:app --host 127.0.0.1 --port 3000

# Backend tests
python3 -m pytest tests/test_api.py tests/test_seo.py tests/test_regressions.py \
  tests/test_universal.py tests/test_reference_design.py -q

# Browser tests (requires Chromium and a running server)
PF_E2E_PUBLISH=1 CHROMIUM_PATH=/usr/bin/chromium \
  BASE_URL=http://127.0.0.1:3000 python3 -m pytest tests/e2e -q

# Production smoke
curl -s https://portfolify-ai.manus.space/api/health
curl -s https://portfolify-ai.manus.space/api/ai/check
```

**Bottom line:** the Settings page's promises are now backed by working code and regression tests. The false "server unreachable" report was a loading/retry defect, not a dead backend; the AI provider is genuinely reachable; the backup loop is fixed; sync codes can be rotated and revoked; published portfolios remain independent of local storage; and the product remains guest-first with no mandatory login or OTP.
