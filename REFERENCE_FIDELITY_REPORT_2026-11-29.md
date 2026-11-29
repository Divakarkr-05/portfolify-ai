# Portfolify AI — Reference Design Fidelity Fix

**Date:** 29 November 2026  
**Scope:** Reference-based generation, editor, preview, export and publishing  
**Status:** Implemented, tested, committed and deployed

---

## 1. Executive summary

Reference mode previously reduced every imported website to a small design vocabulary — a hero style, navigation style, card style, font and palette — and rendered it through the generic `TemplatePortfolio`. The measured blueprint contained far more detail, but the renderer never consumed it. The result was a recoloured predefined template rather than the reference website’s design language.

That path has been replaced. Reference portfolios are now rendered by a dedicated, blueprint-driven `ReferencePortfolio` component. The reference controls layout, hero composition, section order, per-section backgrounds, typography hierarchy, navigation surface, component shapes, spacing, media placement and responsive behaviour; the CV supplies only the content.

The fix is universal. It was evaluated against **14 structurally different reference fixtures × 3 real CVs = 42 generated portfolios**, with **1,512/1,512 structural, background and responsive checks passing**. Before/after screenshots are included below.

A second pass specifically closed the background/visual-styling gap: backgrounds are now measured as a layered system (global canvas, section bands, card surfaces, overlays, decorative layers) from rendered computed styles, pseudo-elements and screenshot evidence, then carried through generation, preview, export and publishing.

---

## 2. Root cause

Tracing the pipeline showed the design was lost at the generation step, not at analysis:

| Stage | What happened |
|---|---|
| Reference URL → browser rendering | Working; DOM sections, computed styles, mobile layout and screenshots were captured. |
| Design extraction | Partly working. Detailed tokens were stored, but section backgrounds, columns, hero composition, nav surface and component measurements were not exposed in a form the renderer used. |
| Blueprint → recipe | Loss point. The rich blueprint was collapsed into `hero`, `nav`, `projectStyle`, `skillStyle`, `font`, `radius` and a palette. |
| Content-to-design mapping | Working for content, but design mapping only used the reduced recipe. |
| Generation | Loss point. `composeReferenceTheme()` registered a runtime template with `layout: "template"`. |
| Editor / preview / export / publish | Consistent with each other, but all rendered the same generic template. |

The generic fallback was therefore architectural, not a display bug in the analysis panel.

---

## 3. What was implemented

### 3.1 Measured design tokens

`server/reference.py` now records, and the renderer consumes:

- **Per-section design** (`tokens.layout.section_design`): background, background image, gradient, columns, alignment, vertical padding, minimum height, card/row/image counts, gap, border, radius, full-bleed status, layout pattern and typography.
- **Hero detail** (`tokens.layout.hero_detail`): composition (`band`, `split`, `centered`, `terminal`, `sidebar`, `poster`, `editorial`), alignment, columns, height, background, media side/treatment, header band, uppercase and heading size.
- **Navigation surface**: style (top/side/none), background, border, height, width, radius, floating state, font size and weight.
- **Components**: button radius/fill/border/padding; card radius/background/padding/border/shadow; body line-height; h2 tracking and uppercase.
- **Section classification fixes**: header/footer landmarks can never become content sections; a top section with an h1 is treated as the hero before text-keyword fallback; hero composition is derived from measured layout.

### 3.2 Blueprint-driven renderer

New `frontend/src/components/ReferencePortfolio.jsx`:

- Maps blueprint tokens to CSS variables (background, gradient, fonts, type scale, container, grid columns, spacing, card/button/nav surfaces).
- Renders measured hero compositions, top/side/no navigation, per-section backgrounds and grids, cards, lists, timelines, chips and media.
- Uses the same component in the editor canvas, desktop/tablet/mobile preview, exported HTML and published page.
- Has responsive rules for tablet and mobile, including a collapsed mobile menu and single-column stacking.

`frontend/src/lib/referenceTokens.js` normalises older saved blueprints that predate the full token set, so existing reference portfolios also render through the reference renderer rather than falling back to a template.

### 3.3 No silent template fallback

- `composeReferenceTheme()` registers reference themes with `layout: "reference"`.
- `Portfolio.jsx` dispatches to `ReferencePortfolio` for reference layouts.
- An explicitly chosen marketplace template still uses `layout: "template"` and wins over a retained blueprint. This was verified in E2E: choosing a template removes the reference renderer and unblocks generation.
- The template marketplace remains a separate workflow.

### 3.4 Generation validation before output

New `frontend/src/lib/referenceValidation.js` checks:

1. Blueprint attached.
2. Blueprint-driven renderer active.
3. Background system preserved.
4. Gradient retained when measured.
5. Heading and body families applied.
6. Type hierarchy applied.
7. Hero composition follows the reference.
8. Navigation style follows the reference.
9. Component shapes applied.
10. Section hierarchy follows the reference order.

The wizard shows a validation card with pass/fail details on the theme step and blocks the theme → generate transition when a reference design fails. Failures are named instead of silently presenting a generic portfolio.


### 3.5 Layered background and visual-styling detection
Background handling is no longer inferred from one body colour or class names. Browser analysis records `background-color`, `background-image`, `background-blend-mode`, opacity, filter, backdrop-filter, position, z-index, attachment, size, clip and repeat for `html`, `body`, page containers, header/nav, hero, every section, cards/panels and decorative elements — including `::before` and `::after` pseudo-elements. It also records background videos, canvases, particle/decorative elements and animation evidence.

The blueprint carries a structured `backgrounds` model:
- `global`: type (`solid`, `gradient`, `layered`, `image`, `video`, `particles`, `animated`, `transparent`), dominant colour, sanitised layered CSS, gradient definitions, image URLs, fixed/full-screen flags, effects and validation evidence.
- `sections`: per-section background type, colour, layered CSS, inheritance and visual sample.
- `cards`: surface material, backdrop-filter, blend mode, radius and colour.
- `decorative`, `animated`, `particles`, `canvases`, `videos`: evidence for overlays and motion layers.
- `validation`: CSS type vs screenshot type, consistency flag and explanation when they disagree.

Global backgrounds are resolved from the real global canvas (`html`, `body`, `#root`/`#__next`, `main`, body children), not from cards. A complex background is never collapsed to plain white/black because `body` is transparent. A gradient found only in a hero does not overwrite a solid global canvas. Section rhythm uses the median of regular sections rather than hero padding. Multi-value `fixed` attachments and fully transparent navigation surfaces are preserved.

`ReferencePortfolio` consumes the model directly: root layered CSS, fixed attachment, blend mode, background size/position, per-section surfaces, transparent/frosted nav, card glass/backdrop, particle fields and video layers. `data-background-type` exposes the measured type for validation. Generation validation checks background type, layers, gradient count, images, fixed attachment, section surfaces, nav material, card material and CSS/screenshot agreement.

---
## 4. Before and after

Each row compares the same reference website, the old generic-template output, and the new blueprint-driven output generated from a different CV.

![Reference vs before vs after](docs/reference-fidelity/before-after.png)

The full 14-reference comparison sheet (reference left, generated right for each fixture):

![Full comparison sheet](docs/reference-fidelity/comparison-sheet.png)

The old evaluator contact sheet is retained for comparison:

![Baseline contact sheet](docs/reference-fidelity/baseline-contact-sheet.png)

Visible changes include the asymmetric sidebar layout, the terminal-style hero and navigation, the brutalist type scale and section bands, editorial spacing, and gradient backgrounds — all of which previously collapsed into the same generic structure with different colours.


### 4.1 Background before/after
The background matrix covers plain light, plain dark, a gradient, a multi-layer gradient, a background image, particles/animated decoration and section-specific bands with a transparent nav over the hero.

![Background reference vs generated](docs/reference-fidelity/background-before-after.png)

---
## 5. Automated evaluation

`tests/eval/run_eval.py` now:

- Serves 14 structurally different local reference fixtures, including the seven background categories above.
- Analyses each through the real backend.
- Generates a portfolio from each of 3 CVs (42 portfolios).
- Captures the reference and generated pages at desktop, tablet (820px) and mobile (390px).
- Compares background type, layer count, gradient count, image preservation, fixed attachment, section-level backgrounds, transparent nav, card surfaces, CSS/screenshot consistency, fonts, type scale, weight, uppercase, hero composition/alignment, columns, radius, button radius, navigation, spacing, section order, and overflow at all three viewports.
- Produces per-fixture comparison images, a comparison sheet and `report.json`.

**Final result:**

| Metric | Result |
|---|---|
| Reference fixtures | 14 |
| CVs per fixture | 3 |
| Generated portfolios | 42 |
| Portfolios passing all checks | 42 / 42 |
| Individual checks | 1,512 / 1,512 |
| Mean palette distance | 18.1 |
| Browser-measured portfolios | 42 / 42 |

The baseline report used the older, weaker evaluator (10 portfolios, 140 checks), so its mean palette distance (17.7) is not directly comparable to the new 1,512-check suite. The before/after screenshots show the structural change that the old checks did not measure.

---

## 6. Regression and consistency tests

### Backend

```
python3 -m pytest tests/test_api.py tests/test_seo.py tests/test_regressions.py \
  tests/test_universal.py tests/test_reference_design.py -q
```

**146 passed.**

New backend coverage:

- Every static fixture exposes section-level design tokens, hero composition, nav and component tokens.
- Header landmarks are never classified as content sections.
- A top hero section with an h1 is classified as `intro`, not merged into projects/content.
- Section design records columns and card counts.
- The saved visual report covers at least 42 portfolios and at least 3 CVs.
- Radial, linear and conic gradients parse with stops, angles and positions.
- Layered background metadata keeps transparency, shadow and backdrop-filter evidence.
- Static image backgrounds resolve relative URLs against the reference page.
- A section/hero gradient does not replace a solid global background colour.

### End-to-end (Playwright)

```
PF_E2E_PUBLISH=1 BASE_URL=http://127.0.0.1:3000 python3 -m pytest tests/e2e -q
```

**59 passed.**

New E2E coverage:

- Reference preview uses `.rp` with `data-design="reference"`, the measured background (`rgb(11, 11, 12)`), measured font (Roboto), hero and composition.
- Reference preview at 390px has no horizontal overflow and shows the mobile menu.
- Editor canvas uses the reference renderer.
- Exported standalone HTML keeps the reference renderer, background and font, and has no overflow at 390px.
- Published `/p/{slug}` keeps the reference renderer, background and font, does not leak the edit key, and has no overflow at 390px.
- Reference wizard shows the validation checklist with no failures.
- Choosing a marketplace template explicitly exits reference mode: template renderer wins, reference validation disappears, and generation proceeds.
- A layered-background reference keeps `data-background-type="layered"`, at least two gradients, fixed attachment, a translucent blurred nav, a distinct section surface and glass cards in preview, editor and exported HTML.
- The same layered background survives publishing, remains correct at 390px and does not leak the edit key.

### Build and lint

- `node build.mjs` — success.
- `npx eslint frontend/src --max-warnings=0` — no warnings or errors.

### Production

- `https://portfolify-ai.manus.space/api/health` → `200`, storage `mysql`, database ready.
- Deployed bundle `app.js?v=cc81243edc` contains `data-background-type`, `rp-particle-field` and the layered-background validation strings.
- Landing page → `200`.

---

## 7. Files changed

**Backend**

- `server/reference.py` — section design, hero detail, nav/component tokens, classification and hero composition fixes.

**Frontend**

- `frontend/src/components/ReferencePortfolio.jsx` — new blueprint-driven renderer.
- `frontend/src/lib/referenceTokens.js` — legacy blueprint normalisation.
- `frontend/src/lib/referenceValidation.js` — generation validation.
- `frontend/src/lib/referenceDesign.js` — reference layout registration.
- `frontend/src/components/Portfolio.jsx` — renderer dispatch and template precedence.
- `frontend/src/components/Wizard.jsx` — validation gate and checklist.
- `frontend/src/portfolio.css` — reference layout, component and responsive styles.
- `frontend/src/styles.css` — validation checklist styles.

**Tests and documentation**

- `tests/test_reference_design.py`
- `tests/e2e/test_smoke.py`
- `tests/eval/run_eval.py`
- `tests/eval/references/bg-*.html` and `assets/bg.svg` (background fixtures)
- `tests/eval/baseline/` (before state)
- `tests/eval/out/` (after screenshots and report)
- `docs/reference-fidelity/` (committed evidence)
- `REFERENCE_FIDELITY_NOTES.md`

**Commits**

- `5d5d1ed` — Render reference portfolios from measured blueprints, not generic templates.
- `14b2691` — Assert the reference generation validation checklist in E2E.
- `77c0806` — Detect and render layered reference backgrounds universally.

Both remotes were updated: Manus origin and `github.com/Divakarkr-05/portfolify-ai`.

---

## 8. Remaining limitations

These are honest boundaries, not silent fallbacks:

1. **Static/degraded analysis** cannot measure rendered hero composition, media placement or responsive behaviour. Such blueprints are labelled “Degraded static analysis” and use inferred composition rules. Browser analysis is required for full fidelity.
2. **Canvas/WebGL, login-walled or anti-bot sites** may expose no DOM sections. They are reported as unsupported/degraded instead of pretending to reproduce them.
3. **Exact pixel parity is not guaranteed.** Content length, user images and font loading differ from the reference. The goal is design-language fidelity — layout, hierarchy, surfaces, type and components — not cloning the reference’s content.
4. **Remote background images** are referenced by URL. A reference site that blocks hotlinking may cause that background to fail to load; user-uploaded images are unaffected.
5. **Background videos** are only carried through when the measured element exposes a direct video URL. Canvas/WebGL backgrounds are detected and represented by their nearest CSS/particle approximation rather than re-running arbitrary third-party scripts.
6. **Screenshot validation** samples page and section border regions rather than performing full semantic segmentation. It reliably distinguishes flat, subtle-gradient and gradient/image pages and flags CSS/screenshot disagreement; it is not a pixel-perfect reconstruction.
7. **Fixed backgrounds in full-page screenshots** can look different from live scrolling because browser screenshot engines may paint a fixed layer only within the viewport. The generated page keeps the measured `background-attachment: fixed` behaviour; this is a capture limitation, not a fallback to a flat background.
8. **Motion** is detected and exposed as a token/class, but complex bespoke animations are not recreated.

None of these reintroduces a generic-template fallback. Reference portfolios either render through the blueprint renderer or are explicitly switched to a template by the user.
