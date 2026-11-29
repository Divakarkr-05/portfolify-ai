# Portfolify AI — CSP "blocks the use of eval" and Manus Analytics URL investigation

Date: 29 November 2026
Production: https://portfolify-ai.manus.space (bundle `app.js?v=bbc597ee12` after this change)
Commit: `7b65bee` — Remove CSP-incompatible pdf.js CDN fallback and add eval/CSP guards

This report covers two independent issues, both separate from the reference-design
fidelity work: (1) the Chrome DevTools Issues entry "Content Security Policy of your
site blocks the use of 'eval' in JavaScript", and (2) the `ERR_ADDRESS_INVALID` error
for the Manus Analytics script URL.

---

## 1. Content-Security-Policy and `eval`

### 1.1 What the deployed page actually loads

The production HTML contains exactly four `<script>` elements, and none of them
contains `eval(`, `new Function(` or a string-based `setTimeout`/`setInterval`:

| # | Script | Inline size | Dynamic evaluation |
|---|--------|-------------|--------------------|
| 0 | `/app.js?v=…` (Portfolify bundle) | – | none |
| 1 | `https://plausible.io/js/script.file-downloads.hash.outbound-links.pageview-props.revenue.tagged-events.js` | – | none (verified in the 5,052-byte build) |
| 2 | inline Plausible queue stub | 241 B | none |
| 3 | `https://manus-analytics.com/script.js` (Umami build, `nonce=…`, `data-website-id=86edf230-…`) | – | none (verified in the 2,618-byte build) |

The bundle itself is clean. `grep` over `frontend/src` and `dist/app.js` finds no
`eval(`, no `new Function`, no `Function(` and no string-argument timers; the only
"eval" substring in `dist/app.js` is the word "retrieval" inside text content. The
only `eval`/`Function` hits anywhere in `node_modules` are inside unused `ajv` dist
bundles that esbuild never pulls into the bundle.

### 1.2 Root cause

The only eval-capable code that Portfolify itself could load was **pdf.js 3.11.174
from cdnjs**:

- `frontend/src/lib/api.js` (`loadPdfJs()` / `extractPdfTextLocal()`) injected
  `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js` and pointed
  `workerSrc` at the same CDN.
- It was only called from `Wizard.jsx` when `/api/health` reported the backend as
  offline — a browser-side PDF text fallback.
- The pdf.js build contains `new Function` twice (its `isEvalSupported` feature
  probe and its glyph compiler) and `eval(` once. Under a CSP without
  `'unsafe-eval'`, pdf.js's probe is exactly what produces the DevTools entry
  "Content Security Policy of your site blocks the use of 'eval' in JavaScript".
- In practice the script never even ran on the deployed site: `script-src` does not
  allow `cdnjs.cloudflare.com`, so the request would first be refused as a blocked
  script (`script-src-elem`). The offline PDF fallback has therefore been dead code
  on production — PDF import only ever worked through the server (PyMuPDF), which
  is the normal path.

Because the probe only executes when that CDN script is both loaded and executed,
the entry in Chrome's Issues panel is most plausibly triggered by a **browser
extension injecting page-world code** (the screenshot shows a heavily extended
profile; extension content scripts run outside the page CSP, but extensions that
inject `<script>` tags or use `eval` in the page world do report against the page's
CSP). Two independent automated sweeps of production found **zero**
`securitypolicyviolation` events and zero page-level `eval`/`Function` calls across
the landing page, templates, create wizard, editor, preview, overview and settings
(`/tmp/refaudit/csp_scan.py`, `/tmp/refaudit/eval_sweep.py`). The application does
not evaluate strings; the only remaining eval-capable path was the CDN fallback,
and it has now been removed.

### 1.3 Changes

| File | Change |
|------|--------|
| `frontend/src/lib/api.js` | Removed `loadPdfJs()` and `extractPdfTextLocal()` (the cdnjs loader and the pdf.js usage). |
| `frontend/src/components/Wizard.jsx` | Removed the import; when the backend is unreachable, resume import now fails fast with "Resume import needs the Portfolify server. Reconnect and try again." instead of silently trying to load a CDN script that the CSP blocks. |
| `tests/test_regressions.py` | Three new tests: `test_frontend_never_uses_dynamic_code_evaluation` (no `eval(`, `new Function`, `Function(`, string timers or CDN script loaders in any frontend source), `test_csp_blocks_eval_without_unsafe_eval` (the `/p/` CSP has no `'unsafe-eval'`, no cdnjs, and still carries `default-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`), `test_published_export_escapes_script_terminators` (exported HTML still escapes `<` inside the embedded data block). |
| `tests/e2e/test_smoke.py` | `test_no_content_security_policy_violations`: records `securitypolicyviolation` events and wraps `window.eval`/`window.Function` (ignoring Playwright's own utility frames), then walks landing, templates, overview, settings, create, editor and preview with scrolling. Requires zero violations and zero page eval calls. |

No `'unsafe-eval'` was added anywhere. The CSP is unchanged and keeps
`frame-ancestors 'none'`, `base-uri 'none'`, `default-src 'self'` and the
script/connect allow-lists for the two platform analytics origins.

### 1.4 Functional impact

- **AI generation, reference analysis, visual editor, preview, publishing**: none of
  these ever used the removed code; they are unaffected and were re-tested (see
  section 3).
- **Offline resume import**: previously broken anyway (CSP blocked the CDN script).
  It now produces a clear error message instead of a silent failure. Server-side
  PyMuPDF extraction, the only working path, is unchanged.

### 1.5 Test results

| Suite | Result |
|-------|--------|
| Backend (`test_api`, `test_seo`, `test_regressions`, `test_universal`, `test_reference_design`, `test_reference_groundtruth`) | 206 passed |
| E2E (local, CI-equivalent venv + MariaDB, `PF_E2E_PUBLISH=1`) | 67 passed (66 + new CSP test) |
| Design eval (`tests/eval/run_eval.py`) | 42/42 scenarios, 1,512/1,512 checks |
| ESLint (`frontend/src --max-warnings=0`) | clean |
| GitHub Actions | see section 4 |

---

## 2. Manus Analytics `ERR_ADDRESS_INVALID` (separate issue)

The URL is valid and served correctly:

- DNS: `manus-analytics.com` resolves to `172.67.195.48` and `104.21.92.142`
  (Cloudflare) from Cloudflare `1.1.1.1`, Google `8.8.8.8` and Quad9 `9.9.9.9`.
- HTTPS: `GET https://manus-analytics.com/script.js` returns `200` with a valid
  certificate (`CN=manus-analytics.com`, Google Trust Services WE1, valid
  2026-11-27 → 2027-02-25). The script is a 2,618-byte Umami build with no eval.
- The page injects it with a `nonce` and `data-website-id="86edf230-461f-42b9-9a26-bf3cbd319ad4"`,
  and both `script-src` and `connect-src` allow the origin.

`ERR_ADDRESS_INVALID` therefore comes from the user's browser failing to resolve or
reach the host — a DNS sinkhole/blocklist, VPN or proxy, or an extension's network
blocking — not from Portfolify. Nothing to fix in the app; the integration is
already failure-isolated (analytics scripts are `defer`, errors are caught, and an
E2E test asserts that blocked analytics cannot interrupt the app). If the owner
wants no analytics at all, the platform injection can be switched off server-side
with `analytics.enabled=false`; that is a product decision, not a bug fix.

---

## 3. Post-change verification on the deployed application

Performed against https://portfolify-ai.manus.space after the deployment of
`app.js?v=bbc597ee12` (and the server build from commit `1b6c4f0`):

| Check | Result |
|-------|--------|
| Page scripts | 4 scripts: `/app.js?v=bbc597ee12`, Plausible, inline Plausible stub, Manus Analytics (nonce); none contains eval |
| `securitypolicyviolation` sweep (landing, templates, create, editor, preview, overview, settings, a published page) | 0 violations |
| Page-level `eval`/`Function` calls | 0 (Playwright's own utility frames excluded) |
| `/api/health` | `ai: live (gpt-6-luna)`, `storage: mysql` |
| Resume upload (generated PDF, `/api/extract/resume`) | 200, `engine: ai`, 1 page, profile returned |
| Content plan (`/api/structure/plan`) | 200 |
| Reference analysis (`https://brittanychiang.com`, browser-measured) | 200: split-page, 2 columns, 4 sections, heading font Inter |
| AI writing assistant (`/api/ai/assist`) | 200 ("React is part of the professional skill set.") after the fix below |
| Publishing (`/api/publish` → `GET /p/<slug>`) | 200; public page renders the name; `editKey` absent from the public HTML; CSP header present |
| Unpublish | 200, and the public URL then returns 410 |
| E2E against production (dashboard, template preview/apply, editor panel, mobile overflow, CSP test) | 5 passed |

**Additional defect found and fixed while testing AI generation:** `/api/ai/assist`
returned `500 Internal Server Error` for any workspace whose `skills` were plain
strings (`AttributeError: 'str' object has no attribute 'get'` in
`compact_context`, which assumed `{name}` objects and `name/tagline/description`
project keys). `compact_context` now reads the first non-empty of several aliases
(`name/title`, `title/headline`, `desc/description/details`, `tech/tags/stack`),
accepts bare strings, and drops empty entries. A regression test
(`test_ai_context_accepts_string_skills_and_editor_shapes`) covers string skills,
editor-shaped projects/experience and stray strings. Verified 500 → 200 on the
deployed app.

---

## 4. GitHub Actions

| Commit | Run | Result |
|--------|-----|--------|
| `7b65bee` (CSP/pdf.js + tests) | 46275183827 | completed success — Lint and build, API tests, Browser smoke tests all passed |
| `ee45ce8` (report) | same tree, docs only | – |
| `1b6c4f0` (assistant fix + test) | 46276189484 | completed success |

Final local totals: backend 207 passed, E2E 67 passed, design eval 42/42 with
1,512/1,512 checks, ESLint clean.

---

## 5. What this is not

This change does not touch theme generation, blueprint extraction, layout
classification, typography propagation or any reference-design fidelity logic.
The fidelity work from the previous round (unseen-site display headings, particle
tokens, media split, mark navigation, editorial media) is unchanged.
