# Console messages, Permissions-Policy and unseen-site fidelity — 29 Nov 2026

This addendum answers the three console messages you reported and then, separately, tests
reference-analysis fidelity on five websites that were **not** used while tuning the
analyser. The two investigations share no root cause: the console messages come from
third-party analytics injected by the hosting platform and from another document in the
browser tab, while the fidelity problems were in Portfolify's own measurement and
generation code.

Production after this round: `app.js?v=2258b60d0d` (commits `d1d6b56`, `e4478c5`).

---

## 1. The three console messages

### 1.1 What produced them

| Console message | Actual request / source | Valid? | Verdict |
| --- | --- | --- | --- |
| `GET https://plausible.io/js/script.file-downloads…` — `ERR_BLOCKED_BY_CLIENT` | Plausible analytics tag **injected by the Manus hosting proxy** into the served HTML (`x-manus-proxy-mode: transparent`). It is not in `index.html`, not in the app bundle and not requested by any application code. | URL returns `200` JavaScript (5,052 bytes). | The request is blocked **before it leaves the browser** by a client-side blocker (privacy extension, DNS/AdBlock rule). This is the browser/privacy protection working as designed, not an app defect. |
| `GET https://manus-analytics.com/script.js` — `ERR_ADDRESS_INVALID` | Manus platform analytics tag, injected by the same proxy. | DNS resolves (Cloudflare); the URL returns `200` JavaScript (2,618 bytes). | `ERR_ADDRESS_INVALID` is a **local resolution failure**: a DNS sinkhole (e.g. `0.0.0.0`), a VPN/proxy or an extension rewriting the host. With no blocker the same page loads both scripts with zero errors. |
| `Error with Permissions-Policy header: Unrecognized feature: 'attribution-reporting', 'private-aggregation', 'join-ad-interest-group', 'run-ad-auction', 'browsing-topics'` | **Not Portfolify.** | The five tokens appear nowhere in the repository, the git history, the production responses or the Manus app bundles. | The message is emitted per *response header*. Portfolify sends only `camera=(), microphone=(), geolocation=()`. A reproduction with Chromium 156 (`/tmp/refaudit/pp_repro.py`) prints the message **only** when a response lists those features; against Portfolify's header it prints nothing. The header therefore belongs to another document/frame in the tab (an extension panel, a wrapper/preview page, or another site). |

Reproduction evidence (`/tmp/refaudit/blocker_repro.py`, `/tmp/refaudit/pp_repro.py`):

- No blocker: 0 console errors, both scripts load.
- Extension-style abort: `ERR_BLOCKED_BY_CLIENT` on the Plausible script only.
- DNS sinkhole to `0.0.0.0`: `ERR_ADDRESS_INVALID` (desktop Chrome) / `ERR_CONNECTION_REFUSED` (headless Linux).
- Header listing the five Privacy Sandbox features: one "Unrecognized feature" message per token. Portfolify's header: none.

### 1.2 What changed

- **Nothing was removed from the app**, because nothing invalid is in the app. Both analytics
  integrations are valid platform integrations; disabling them would not remove a defect.
- **Permissions-Policy reviewed**: the header is already minimal and every directive is a
  recognised feature. It is kept as is, and a regression test now locks it:
  `test_permissions_policy_lists_only_recognised_features` (asserts exactly
  `camera, microphone, geolocation` and none of the five ad features).
- **Owner option (not applied)**: if you prefer no third-party analytics at all, the platform
  exposes `PUT <config-plane>/config/analytics {"analytics":{"enabled":false}}`, which stops the
  proxy from injecting Umami and Plausible. That is a product decision, not a bug fix.
- **No browser security or privacy protection was disabled** to hide the messages.

### 1.3 Analytics failures cannot interrupt the app

New end-to-end test `test_blocked_platform_analytics_cannot_interrupt_the_app`
(`tests/e2e/test_smoke.py`), parametrised over `blockedbyclient` and `addressunreachable`:

- it injects the exact production analytics tags into the HTML;
- it aborts both analytics hosts at the network layer (simulating the two errors you saw);
- it then walks the dashboard, the settings page (backend status) and the published preview.

Result: **2/2 passed locally and 2/2 passed against production.** The app renders, navigates
and reports backend health with both analytics requests failing. The tags are ordinary
`<script>` elements; a failed load has no handler in the app and cannot block rendering.

---

## 2. Reference-analysis and generation fidelity on unseen sites

### 2.1 Method

Five sites that had **never** been used while tuning the analyser were run through the full
pipeline (browser-measured analysis → blueprint → generation with two CV profiles):

`kentcdodds.com`, `adhamdannaway.com`, `emilkowal.ski`, `taniarascia.com`, `cassie.codes`.

Each pair below is *original → generated* at 1440px, experienced-software CV. Every defect
found was fixed generically (no site names, URLs or CVs in the code) and locked with a new
fixture and test.

### 2.2 Defects found and fixed

| # | Symptom on the unseen sites | Root cause | Fix |
| --- | --- | --- | --- |
| 1 | Kent: the small logo `h1` (25px) set the generated name; the 40px hero `h2` was ignored. The hero then fell into the "minimal" branch. | The probe read only the first `h1` as the display heading. | The probe now picks the **largest above-the-fold `h1`/`h2`** as the display heading, unless the first `h1` is within 80% of it. |
| 2 | Kent/Emil/Tania: the background was classified `particles`. | The particle selector used substring matches: `items-start` matched "star", `col-start` matched "star", `hero-bubble` matched "bubble". | Whole-token matching plus a decorative test (no text, no headings/links/images inside). |
| 3 | Kent: copy and a 734px figure side by side was not a split (12-track utility grid). | Split required exactly 2 measured columns. | Copy beside one large figure (28–75% of the viewport, on one side, in the first screen) is a split; columns rebalanced so the copy keeps a readable width. |
| 4 | Emil: no headings at all, yet a poster-size name. | The "minimal" rule required a measured heading size. | A browser-measured page with **no headings** whose intro is body-size gets the minimal hero; the minimal `h1` is capped at 1.5× body size. |
| 5 | Adham: dark page on a white site. | The six-point preview sample hit the dark nav/photo edges and overrode the measured white `body`. | A solid computed canvas confirmed by the dense screenshot border scan (≥50% share) wins over the preview sample, with contrast-checked ink. |
| 6 | Emil/Cassie: a one-link header rendered as a menu bar. | Navigation with a single link was treated as a menu. | A single-link top nav is a mark: no menu bar, a small name mark instead. |
| 7 | Kent: the brand sat flush against the viewport edge. | The measured padding was `0px` (the inset lives on an inner container). | The generator keeps the measured vertical rhythm and restores the horizontal gutter. |
| 8 | Kent: the editorial hero dropped the figure entirely; Adham duplicated the media panel in a narrow column. | The editorial hero had no media slot; a media-aside shell already draws the artwork column. | The editorial hero renders the measured media beside the copy; the standfirst stacks via a container query in narrow columns; no second panel inside a media-aside shell. |

### 2.3 Before → after

| Site | Before | After |
| --- | --- | --- |
| kentcdodds.com | top nav · editorial · media right (figure not rendered) · particles | top nav · split · media right · solid white |
| adhamdannaway.com | top nav · band · media left · **dark** canvas | top nav · editorial · media left · solid white, media-aside shell |
| emilkowal.ski | menu bar · centered · poster-size name | no menu · minimal · body-sized name |
| taniarascia.com | side rail · sidebar · solid cream | side rail · sidebar · solid cream (unchanged; gutter/figure checked) |
| cassie.codes | menu bar · minimal · particles (canvas) | no menu · minimal · particles (canvas kept — it is real) |

![kentcdodds.com: original → generated](tests/eval/out/real/unseen4-kentcdodds-com-pair.png)

![adhamdannaway.com: original → generated](tests/eval/out/real/unseen5-adhamdannaway-com-pair.png)

![emilkowal.ski: original → generated](tests/eval/out/real/unseen4-emilkowal-ski-pair.png)

![taniarascia.com: original → generated](tests/eval/out/real/unseen4-taniarascia-com-pair.png)

![cassie.codes: original → generated](tests/eval/out/real/unseen4-cassie-codes-pair.png)

### 2.4 New regression fixtures and tests

New fixtures (deliberately obfuscated class names, no site names):
`gt-display.html` (18px logo `h1`, 44px hero `h2`, figure beside the copy), `gt-mark.html`
(one name link, no headings, body-size name), `gt-frame.html` (white canvas framed by fixed
dark bars at every screenshot edge).

Eight new tests in `tests/test_reference_groundtruth.py` check the blueprint facts and that
they reach the generated DOM: display heading size 44, editorial hero with media,
single-link nav → mark, minimal hero with `h1` ≤ 1.55× body, white canvas (not `#101010`),
editorial media panel present, no duplicate panel, no overflow.

### 2.5 Production anomaly found and handled

Analysing `adhamdannaway.com` **from the production server** returned a captcha interstitial
("Robot Challenge Screen", final URL `/.well-known/sgcaptcha/…`): the site's CDN challenges
the server's IP, while the local browser gets the real page. The analyser now detects
challenge titles/URLs/markup, prepends a warning, lowers confidence and marks the analysis
degraded (`bot_challenge()` + unit test) instead of silently generating from a captcha page.

---

## 3. Test results

| Suite | Result |
| --- | --- |
| Backend (`test_api`, `test_seo`, `test_regressions`, `test_universal`, `test_reference_design`, `test_reference_groundtruth`) | **203 passed** |
| `test_reference_groundtruth.py` | **52 passed** (39 → 52) |
| Reference eval | **42/42 portfolios, 1,512/1,512 checks**, mean palette distance 17.4 |
| E2E (local, full) | **66 passed** (64 → 66, incl. the two analytics-blocking cases) |
| E2E analytics resilience vs production | **2 passed** |
| Lint | clean |
| Production unseen-site renders | 4 reachable sites × 2 CVs × 1440/390 = **16 renders**, 0 console errors, 0 failed requests, 0 horizontal overflow (adhamdannaway.com is captcha-blocked from the server IP and now reports the warning) |
| Production regression renders (tuned sites) | 4 sites × 2 CVs × 1440/390 = **16 renders**, 0 console errors, 0 failed requests, 0 overflow |

---

## 4. Limitations

- **Analytics messages**: cannot be removed from application code — the tags are injected by
  the hosting proxy, and `ERR_BLOCKED_BY_CLIENT` / `ERR_ADDRESS_INVALID` are produced by your
  browser's own blocking. The owner-side switch (`analytics.enabled=false`) is the only way to
  stop injection.
- **Permissions-Policy**: Portfolify emits none of the five features; the warnings originate in
  another document in the tab and cannot be fixed from this project.
- **CDN bot protection** can serve a challenge to the server's IP; this is now detected and
  reported, but cannot be bypassed (nor should it be).
- **Illustrations and photos** from the reference are represented by a monogram/panel, not
  copied — the layout, palette, type and composition follow the reference; its artwork does not.
- **Type**: proprietary webfonts (e.g. Proxima Nova) fall back to the closest available family.
- Analysis is a best-effort measurement of one rendered state at 1440px plus a mobile pass; it
  does not model scroll-triggered variants or logged-in states.
