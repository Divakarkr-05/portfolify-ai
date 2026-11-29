# Reference import fidelity — 29 November 2026

**Commit:** `e1a028a` · **Deployed:** https://portfolify-ai.manus.space · **Production bundle:** `app.js?v=1a2c63ac65`

## The complaint

> "the url i upload in that it is just fetching the colour but i need it to take everything from that like faking it using your data, not 100% at least 80%"

That was accurate. The analyser already measured far more than colours (layout system, hero composition, section heights, navigation, item shapes, typography), but the generator was throwing most of it away, and a validation gate was quietly pushing users back into the template library. Both are fixed below.

## Root causes

### 1. The "card surface" gate blocked every real reference

The design step refused to continue with:

> Reference design validation failed: Card surface material is preserved

The check fired whenever the blueprint contained a `backgrounds.cards` summary, which the analyser emits for almost every page — even pages with zero cards (leerob.com, joshwcomeau.com, brittanychiang.com all report `count: 0`). The user could never generate from the reference and fell back to a template, which only carries colours.

**Fix** (`frontend/src/lib/referenceValidation.js`): a card surface is only required when boxed card items exist with a non-zero count. The validation was also split into *critical* checks that block generation (blueprint attached, renderer, background system, typography, hero composition, navigation, section order) and *advisory* checks that are shown as warnings (card surface, component inventory). A page without cards can now be generated from its reference.

### 2. Only a fraction of the blueprint reached the renderer

`referenceTokens.js` mapped colours, fonts and a generic layout, but ignored the measured section headings, the measured section rhythm, and the measured hero band. `ReferencePortfolio.jsx` then rendered its default hero for every reference.

**Fixes:**

| Measured signal | Before | Now |
| --- | --- | --- |
| Section headings (`"Bio"`, `"Notes"`, `"Selected work"`) | Dropped; generic labels | Used, but only when the heading names that section (a "Browse by category" heading mapped to Experience is rejected) |
| Section heights (median) | Ignored; 90px airy padding | `compact` ≤ 520px, `spacious` ≥ 1000px, applied through the density class |
| Short editorial hero, no media, no kicker, no nav (leerob) | Full 500px hero band | `wordmark` composition: the name alone over a hairline, like the reference |
| Navigation stored under `nav` | Legacy code read `navigation`, so nav style was always lost and the wordmark rule never fired | Both keys read; older saved drafts still work |
| Sampled ink | Used verbatim, even when it was a tint of the background (joshwcomeau's blue page rendered pale text on pale blue) | Ink is corrected to a WCAG ≥ 4.5:1 colour when the sample fails |

Shell gap is now capped at the measured gap (up to 320px), and media asides are capped at `min(78vh, 820px)` so a tall portrait does not push the page to double the reference height.

## Result

leerob.com, generated on production from the reference URL plus a resume:

- Before: 2113px tall, generic hero with name, title and avatar, sans headings, airy 90px rhythm.
- After: ~1450px tall (reference ~1220px), wordmark opening, measured serif stack, hairline dividers, measured "About"/"Experience"/"Selected work" headings, 56/44 split with the portrait panel.

![leerob.com before](/home/ubuntu/fidelity-report/before-leerob.png)
*Before — generic template with reference colours only.*

![leerob.com after](/home/ubuntu/fidelity-report/after-leerob.png)
*After — generated on production from leerob.com: wordmark, serif type, measured rhythm and labels, split media panel.*

joshwcomeau.com: the mismatched "Browse by category" heading no longer replaces "Experience", and the unreadable sampled ink is replaced with a readable dark ink on the sampled blue.

![joshwcomeau before](/home/ubuntu/fidelity-report/before-joshwcomeau.png)
*Before — wrong measured labels and low-contrast ink.*

![joshwcomeau after](/home/ubuntu/fidelity-report/after-joshwcomeau.png)
*After — correct section labels, readable ink, measured nav.*

## Fidelity harness

A harness (`/tmp/fid`, local tooling, not shipped) imports each reference through the real wizard and checks twelve signals: page type, hero composition, nav style, heading size, h2 size, background type, card radius, project columns, section order, palette distance, overflow and page height.

| Reference | Before | After | Remaining gaps |
| --- | --- | --- | --- |
| rauno.me | 100 | 100 | — |
| leerob.com | 92 | 85 | The harness predates the wordmark composition (it scores `band`/`editorial`), and it treats the 56/44 page split as a two-column project grid. Visually closer; see screenshots. |
| joshwcomeau.com | 85 | 85 | Card radius, project columns |
| brittanychiang.com | 77 | 77 | Hero, side-nav placement, project columns |
| maggieappleton.com | 77 | 77 | h1 size, card radius, project columns |

The "project columns" check is the weakest part of the harness: it compares the blueprint's page-level column count with the rendered project grid, so a split-page layout always fails it even when the split itself is rendered correctly. The project grid is a genuine remaining gap — references that use a card grid still get a stacked list — and is the next fidelity item.

## Tests

- New node suite `tests/js/reference_tokens.test.mjs` (7 tests): wordmark rule, media hero preserved, label whitelist, compact/spacious density, light and dark contrast correction, analyser tokens preserved. Wired into CI as `npm run test:js`.
- Backend: 207 passed (`test_api`, `test_seo`, `test_regressions`, `test_universal`, `test_reference_design`, `test_reference_groundtruth`).
- Browser: 67 passed (`PF_E2E_PUBLISH=1`, Chromium).
- Eval: 42/42 scenarios, 1512 checks passed.
- Lint: clean. Build: `app.js` 428 KB.
- Production: the full wizard flow (reference URL + resume → Review → Design → Generate → editor preview) was run on https://portfolify-ai.manus.space after deploy and produced the screenshots above.

## Remaining limitations

1. Project grids: references whose projects are a card grid still render as a stacked list; the measured item shape (`boxed`, `columns`, `media`) is available but not yet applied per section.
2. The fidelity harness's hero and column checks need to learn about wordmark heroes and split-page layouts before they can be used as a regression gate.
3. Fonts that are declared but not available (e.g. "Iowan Old Style Local") fall back to the closest generic family, as before.

The CSP/eval and Manus Analytics work from the previous turn is untouched by this change.
