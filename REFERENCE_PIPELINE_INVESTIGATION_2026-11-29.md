# Reference Website Analysis — Pipeline Investigation

**Date:** 29 November 2026. **Application:** Portfolify AI, production https://portfolify-ai.manus.space. **Commits:** `d6ce005`, `6a16598`, `dd13a00` (pushed to production and to GitHub `Divakarkr-05/portfolify-ai`).

## 1. Summary

The reported analysis was: 5 sections, "Editorial, 1-column", "Apple Color Emoji" typography, a flat bordered surface, 4 buttons and 0 cards. This was not one bug. Each stage of the pipeline had a generic weakness:

- The analysis browser refused to load webfonts.
- The font reader picked the first name in the CSS stack, which was often an emoji font.
- Columns were read only from a section's own CSS grid, not from the page's actual geometry.
- Cards and buttons were found only through class names such as `.card` or `.btn`.
- Pointer-driven and decorative background layers were never measured.
- The generator ignored or replaced most of what had been measured: no font loading, no two-column page shells, invented hero statistics, always-numbered headings, and a Dashboard that always showed "Surface Light".

The test harness hid all of this. It only checked that the generated output matched the blueprint, using fixtures built with the same semantic class names the heuristics look for.

The console errors **ERR_BLOCKED_BY_CLIENT** and **ERR_ADDRESS_INVALID** do not come from Portfolify code. Both are the browser refusing two analytics scripts that the hosting platform injects into every page. The first is caused by an ad-block or privacy extension, the second by a DNS-level blocker. With no blocker active, production shows zero console errors. The investigation did find one related console error that Portfolify *does* cause: published `/p/` pages had their own CSP, which blocked one of the platform scripts. That is fixed.

All fixes are generic. They rely on rendered geometry, computed style, the fonts actually loaded and pointer behaviour. No site name, URL, class name or CV is special-cased.

## 2. Console error investigation

### 2.1 Exact requests

| Console error | Request | Origin | Cause | Portfolify defect? |
|---|---|---|---|---|
| `net::ERR_BLOCKED_BY_CLIENT` | `GET https://manus-analytics.com/script.js` (Umami; it then POSTs `https://manus-analytics.com/api/send`) | Injected by the hosting platform into every HTML response; not in `frontend/index.html` | A browser extension (uBlock Origin, AdGuard, Privacy Badger, Brave Shields) blocks the analytics host | No |
| `net::ERR_BLOCKED_BY_CLIENT` | `GET https://plausible.io/js/script.file-downloads.hash.outbound-links.pageview-props.revenue.tagged-events.js`, plus an inline `window.plausible` stub | Injected by the hosting platform | Same extension behaviour | No |
| `net::ERR_ADDRESS_INVALID` | The same two analytics hosts | Injected by the hosting platform | A DNS sinkhole (Pi-hole, NextDNS, AdGuard DNS, Brave, some routers) resolves tracker hosts to `0.0.0.0`; desktop Chrome refuses to connect to `0.0.0.0` and reports ERR_ADDRESS_INVALID (headless Linux Chromium reports ERR_CONNECTION_REFUSED) | No |
| CSP violation: `Loading the script 'https://plausible.io/…' violates … script-src` | The same plausible script, on published `/p/<slug>` pages only | Our `/p/` response CSP did not allow the platform analytics host | **Portfolify CSP** | **Yes, fixed:** the `/p/` CSP now allows exactly `https://manus-analytics.com` and `https://plausible.io` in `script-src`/`connect-src`; everything else is unchanged |

### 2.2 How this was established

`/tmp/refaudit/blocker_repro.py` loads production in Chromium under three conditions:

- **No blocker:** 0 failed requests and 0 console errors across 10 application routes plus a generated preview.
- **Extension-style request blocking:** reproduces `ERR_BLOCKED_BY_CLIENT` for exactly the two analytics URLs above and nothing else.
- **DNS sinkhole** (both hosts mapped to `0.0.0.0`): reproduces the `0.0.0.0` connection failure for exactly those two URLs.

In every condition the application kept working: analysis, generation and publishing all succeeded.

I also searched every generated blueprint and the frontend source for `0.0.0.0`, `localhost` and empty-host URLs. None appear, so invalid URL construction in Portfolify is ruled out. A regression test (`test_blueprints_contain_no_unroutable_urls`) now enforces this.

### 2.3 Production result after the fixes

16 generated previews (4 reference sites × 2 CV profiles × 1440 px and 390 px) on the deployed bundle had **0 console errors, 0 failed requests and 0 horizontal overflow**. The `test_published_reference_layered_background_is_preserved` E2E test had failed against production on the CSP error. It now passes on production.

## 3. Root causes in the analysis stage

Each cause was confirmed by inspecting computed CSS, DOM geometry, pseudo-element and decorative layers, and rendered screenshots of the real sites.

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 1 | Wrong typography ("Roboto" for an Inter site) | `_route_filter` aborted **every font request**, so screenshots and metrics used fallback faces | Fonts are allowed but still pass the SSRF check on every request; the analyser waits for `document.fonts.ready` |
| 2 | "Apple Color Emoji" | `readable_family` took the first plausible name in the stack. It skipped Next.js hashed names (`__inter_20b187`) and did not skip emoji or OS fallback faces | New `decode_font_name`, `readable_font_family` and `system_generic`. The probe measures which face actually renders (canvas width comparison against the loaded faces). Platform stacks are reported as "system sans/serif/mono" |
| 3 | "Editorial, 1-column" for two-column sites | Columns were read only from the section's own `grid-template-columns`. Flex shells and sticky side columns were invisible | `structure_probe.js` finds side-by-side top-level columns from geometry. It uses each wrapper's visual extent, so a 600 px wrapper whose grid overflows to the full page is still found. It records ratios, the sticky column, the h1/nav column and media-only columns. Output: `layout.page` = split, content-aside or single |
| 4 | 0 cards, wrong button count | Cards matched only `.card`, `article` or `[class*=project]`; buttons only `.btn` or `[class*=button]` | Repeated item groups are found by structure (siblings with the same shape). Each group records card vs row, boxed, hover surface, column count, media side, meta column, divider and tags. Buttons are detected by style: padding plus a fill or outline |
| 5 | Sections missed | Only `section`/`header`/`footer` tags were considered | Blocks come from nav anchor targets and h2-led blocks, including visually hidden headings |
| 6 | Complex background reported as flat | Fixed and absolute decorative layers were ignored. Pointer-driven spotlights only paint after a mouse move, which never happened | The probe collects decorative layers (gradients, blur blobs, overlays) and moves the pointer to a known point. `decorative_overlays` classifies pointer spotlights (emitting `pointer_css` with `var(--rp-mx/--rp-my)`) and blur glows. The global background becomes `layered` |
| 7 | Navigation missing or wrong | "Side" nav required width < 260 px. Navigation without a `<nav>` element was not found | Nav placement now comes from the page shell (side/column/rail). A fallback detects ≥3 short links in a row near the top, with a warning |
| 8 | Hero mislabelled | A three-column grid of short link blurbs inside the first block was classed as a "split hero" | A split hero now needs exactly two columns, or columns plus media. A body-sized name with no media gives a new `minimal` composition |
| 9 | Reading width wrong | The measure was the median width of all paragraphs, so short blurbs in column grids pulled it down | The measure is now the widest prose paragraph (≥80 characters, ≤90% of the viewport) |
| 10 | Heavy sites fell back to static analysis | Navigation timeout was 8 s | 20 s |
| 11 | Tests passed while real sites failed | The eval harness checked only generator self-consistency, on semantic-class fixtures | New **ground-truth** fixtures built from utility classes and div soup, with known answers (Section 6) |

## 4. Root causes in blueprint propagation and generation

| Generator behaviour | Root cause | Fix |
|---|---|---|
| Measured fonts replaced | `ReferencePortfolio` never loaded the reference's fonts; the Google allowlist was small and case-sensitive | `ensureMeasuredFontLoaded` for heading and body. The allowlist has 89 families, each URL verified to return 200, with case-insensitive matching and per-family weights. If a font is unavailable (licensed or local-only), the generator falls back through the reference's own stack, without hashed names, metric-shim faces or emoji. A same-family body inherits the heading's serif/mono fallback |
| Generic layout | No split or aside page shells existed | Split shell: sticky intro column with name, title, intro, a vertical nav with an active-section indicator, and socials, at the measured ratios. Content-aside shell with skills and contact in the aside. **Media aside:** when the reference's aside is artwork, all sections stay in the reading column and the aside shows the user's photo or an accent panel. These shells stack below 1024 px |
| Background effects dropped | Pointer layers were neither separated nor animated | `.rp-pointer-layer` follows the cursor through `--rp-mx/--rp-my`. The base background excludes pointer layers, and layered global backgrounds are kept |
| Fake hero composition | Non-centred compositions fell into a split layout with invented "Projects/Roles/Skills" statistics | Statistics only appear when hero media was measured; there is a copy-only hero when none was. New `minimal` hero (name at the measured size, role, intro, inline links, no CTAs). The title clamp no longer shrinks small measured names below their real size |
| Default flourishes | Headings always got a numbered index and rule | Index and rule appear only when measured. Visually hidden reference headings produce hidden heads |
| Wrong grid/list choice | One project layout for every reference | `itemsFor`/`itemClasses`/`itemStyle` apply the measured item design to Projects and Experience (hover, boxed, meta column, media left, grid columns capped at the number of projects) |
| Reading width ignored | Container was always wide | A narrow measured measure caps `--rp-container` |
| "Surface Light" on dark references | `facts.dark` was never returned; `facts.background_kind` read a non-existent key | `/api/analyze/reference` now returns dark, layout, page layout, heading font, font evidence, background kind, cards and buttons. The Dashboard shows Colour mode, Page layout, Typeface and Components. The Blueprint panel shows page layout, font source, card surface and background |

## 5. Original → blueprint → generated (real sites, two CV profiles)

The harness is `tests/eval/real_sites.py`, which analyses each site, saves the blueprint and renders the "experienced-software" and "designer" CVs. Each pair image shows the original on the left and the generated portfolio on the right. "Before" is the code at the start of this task.

| Site | Before (blueprint) | After (blueprint, production) | Remaining discrepancy |
|---|---|---|---|
| brittanychiang.com | editorial, Roboto, solid, top nav, 0 cards | split-page 48/52 sticky left, side nav, Inter (webfont loaded), layered background with pointer spotlight, 14 hover cards | None significant |
| leerob.com | editorial, solid, 1 card | content-aside 56/44, sticky right media aside, Iowan Old Style (local-only font, so serif fallback) | The artwork is the reference's own and is not copied; the user's photo or an accent panel replaces it |
| paco.me | "split-hero" 3 columns | single narrow column (640 px measure), minimal hero, Inter/Söhne | Söhne is licensed and not served; falls back through the reference stack |
| joshwcomeau.com | editorial, animated | content-aside 67/33, top nav, Wotfard, particles background | Wotfard is licensed; the illustrated hero cannot be reproduced |
| rauno.me | editorial, Roboto | editorial, system sans (the face is an unnamed custom webfont "X") | The interactive canvas hero is not reproducible |

**brittanychiang.com** — before, then after:

![brittanychiang before](/home/ubuntu/portfolify/tests/eval/out/real/before-brittanychiang-com-pair.png)
![brittanychiang after](/home/ubuntu/portfolify/tests/eval/out/real/after-brittanychiang-com-pair.png)

**leerob.com** — before, then after:

![leerob before](/home/ubuntu/portfolify/tests/eval/out/real/before-leerob-com-pair.png)
![leerob after](/home/ubuntu/portfolify/tests/eval/out/real/after-leerob-com-pair.png)

**paco.me** — before, then after:

![paco before](/home/ubuntu/portfolify/tests/eval/out/real/before-paco-me-pair.png)
![paco after](/home/ubuntu/portfolify/tests/eval/out/real/after-paco-me-pair.png)

**joshwcomeau.com** — before, then after:

![josh before](/home/ubuntu/portfolify/tests/eval/out/real/before-joshwcomeau-com-pair.png)
![josh after](/home/ubuntu/portfolify/tests/eval/out/real/after-joshwcomeau-com-pair.png)

**rauno.me** — before, then after:

![rauno before](/home/ubuntu/portfolify/tests/eval/out/real/before-rauno-me-pair.png)
![rauno after](/home/ubuntu/portfolify/tests/eval/out/real/after-rauno-me-pair.png)

The production render facts (page shell, composition, fonts, pointer layer, media aside, overflow and console) for all 16 renders are in `tests/eval/out/prod/prod-generated.json`. The screenshots are in `tests/eval/out/prod/`.

## 6. Tests

### 6.1 New regression suite: `tests/test_reference_groundtruth.py` (39 tests)

There are five ground-truth fixtures in `tests/eval/groundtruth/`. They deliberately avoid the semantic class names the old heuristics relied on, and each has a known correct answer:

| Fixture | Ground truth it encodes |
|---|---|
| `gt-split.html` | Utility classes, hashed `__carlito_9f2c1a` webfont, sticky 2-column split with vertical nav, visually hidden h2s, hover-surface rows with a meta column, left media, pointer spotlight |
| `gt-grid.html` | Div soup, system/emoji font stack, 3-column grid of 6 bordered cards, 2 style-only buttons, blur blob, link bar without `<nav>` |
| `gt-serif.html` | Serif webfont, numbered and ruled headings, divided rows, narrow measure |
| `gt-aside.html` | 600 px wrapper whose grid overflows to 1332 px, sticky artwork-only aside, 3-column short blurbs that must not shrink the measure |
| `gt-minimal.html` | Body-sized name, no media, 3-column link list (a list, not a split hero) |

The suite runs three kinds of checks:

- **Unit tests:** font decoding, emoji/OS-fallback rejection, system generics and decorative overlay classification.
- **Rendered analysis:** each fixture is analysed in Chromium and compared with its ground truth.
- **Generated DOM:** each fixture's portfolio is rendered at 1440 px and 390 px. The checks cover:
  - split shell, sticky intro and active vertical nav;
  - measured font applied;
  - no invented index, rule or stats;
  - grid columns, media aside and minimal hero;
  - no mobile overflow;
  - no console errors.

### 6.2 Results (final code)

| Suite | Result |
|---|---|
| Backend (`test_api`, `test_seo`, `test_regressions`, `test_universal`, `test_reference_design`, `test_reference_groundtruth`) | **186 passed** (149 before this task) |
| Eval harness `tests/eval/run_eval.py` | **42/42 portfolios, 1512/1512 checks** |
| E2E `tests/e2e` (local, publishing enabled) | **64 passed** |
| E2E subset against **production** (Settings, sync, rotate, reset, reference export and published layered page) | **12 passed**; the one CSP failure was fixed and re-verified (3/3) |
| ESLint `frontend/src --max-warnings=0` | Clean |
| Production analysis (4 sites) | All browser-measured, 7–17 s each, no unroutable URLs |
| Production generated previews (16 renders) | 0 console errors, 0 failed requests, 0 overflow |

## 7. Files modified

| File | Change |
|---|---|
| `server/structure_probe.js` (new) | Geometry/style probe covering page shell (visual extent, sticky, media columns), nav geometry and fallback, section blocks, repeated item groups, style-based buttons, rendered-font resolution, decorative layers, heading treatment, prose measure |
| `server/reference.py` | Fonts allowed (SSRF-checked), font wait, pointer move, 20 s timeout, font helpers, decorative overlays, layered background, page layouts including the media aside, nav from shell and fallback, items/cards/buttons from structure, split-hero and minimal-hero rules, new tokens |
| `server/main.py` | Reference facts (dark, layout, page layout, fonts, background kind, cards, buttons); `/p/` CSP allows the two platform analytics origins |
| `frontend/src/components/ReferencePortfolio.jsx` | Split, content-aside and media-aside shells, pointer layer, measured font loading and stack fallback, heading mode, item design, minimal and copy-only heroes, measure cap |
| `frontend/src/lib/referenceDesign.js` | 89-family Google allowlist, `googleFontHref`, `ensureMeasuredFontLoaded` |
| `frontend/src/portfolio.css` | Styles for the shells, items, hidden heads, pointer layer and heroes, with container and media breakpoints |
| `frontend/src/components/BlueprintPanel.jsx`, `Dashboard.jsx` | Truthful page layout, font source, card surface, background and colour-mode facts |
| `tests/test_reference_groundtruth.py` (new), `tests/eval/groundtruth/*` (new), `tests/eval/real_sites.py` (new), `tests/test_api.py`, `tests/test_reference_design.py` | Regression and ground-truth coverage |

Security is unchanged or stronger. Every browser request, including the newly allowed font requests, still goes through the SSRF filter. Redirect and subresource validation are untouched. The CSP change adds exactly two named origins and no wildcard, and a test enforces that.

## 8. Remaining limitations

1. **Licensed or self-hosted webfonts are not copied.** Examples are Söhne and Wotfard. The measured name is kept, and the generator falls back through the reference's own stack. Copying a licensed font file would be a licensing problem.
2. **Local-only fonts** (such as "Iowan Old Style Local") render only on devices that have them; otherwise a serif fallback is used.
3. **Unnamed or obfuscated fonts** (such as rauno.me's family "X") are reported as a system stack.
4. **WebGL, canvas and illustrated heroes** are not reproduced. They are bespoke artwork, not layout. The reference's background colour and structure are kept.
5. **Pointer effects are approximated.** The spotlight gradient is reproduced; complex scripted cursor effects are not.
6. **Reference-specific content sections** such as "Writing", "Notes" or "Blogs" have no equivalent in a CV, so they are not created. Only sections the CV can fill are rendered.
7. **Analysis time is 7–25 s per site** in a real browser. Sites that block headless browsers still fall back to static analysis, clearly labelled as degraded.
8. **Console errors from blockers remain on the user's machine**, by design. They come from the user's own extension or DNS blocker acting on hosting analytics, and they do not affect the application.
