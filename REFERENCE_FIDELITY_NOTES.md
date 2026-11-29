# Reference fidelity — implementation notes (29 Nov 2026)

## Pipeline

URL → `server/reference.py: analyze()` → browser rendering (Playwright) or static fetch → `blueprint_from()` → API `/api/analyze/reference` → Wizard `applyDirection()` → `composeReferenceTheme()` registers a theme with `layout: "reference"` → `Portfolio.jsx` → `ReferencePortfolio.jsx` → editor, preview, export and published page all use the same component.

## Root cause

Reference mode used to collapse the measured page into a small recipe vocabulary (hero/nav/project/skill enums + palette + font) and render it through the generic `TemplatePortfolio`. Per-section backgrounds, column counts, hero composition, navigation surface, component shapes and responsive measurements were stored in the blueprint but never consumed by the renderer. Visually, every reference became a recoloured predefined template.

## Fix

- `server/reference.py` now records, per section, background, background image, gradient, columns, alignment, vertical padding, minimum height, cards, rows, images, gap, border, radius, full-bleed and typography (`tokens.layout.section_design`, also on each blueprint section as `design`/`background`).
- Hero detail (`tokens.layout.hero_detail`): composition (band/split/centered/terminal/sidebar/poster/editorial), alignment, columns, height, background, media side/treatment, header band, uppercase and heading size.
- Navigation surface tokens: style, background, border, height, width, radius, floating state, font size/weight.
- Component tokens: button radius/fill/border/padding, card radius/background/padding/border/shadow, body line-height and h2 tracking/uppercase.
- Classification: header/footer landmarks can never become content sections; a top section with an h1 is treated as the hero before text-keyword fallback; hero composition is derived from the measured layout.
- `frontend/src/components/ReferencePortfolio.jsx` is a new blueprint-driven renderer. It maps tokens to CSS variables and renders measured hero compositions, top/side/no navigation, per-section backgrounds and grids, cards/lists/timelines/chips and a mobile menu.
- `frontend/src/lib/referenceTokens.js` normalises older blueprints (no `tokens`) into the same renderer contract, so saved reference portfolios never fall back to a generic template.
- `frontend/src/lib/referenceDesign.js` registers reference themes with `layout: "reference"`; the explicit “template structure” option remains `layout: "template"`.
- `frontend/src/lib/referenceValidation.js` validates renderer, background type/layers/gradients/images/fixed attachment, section surfaces, transparent nav, card material, CSS/screenshot consistency, typography/type scale, hero, navigation, components and section order before generation. The wizard blocks the theme → generate transition and lists failures.
- Choosing a marketplace template is an explicit exit from reference mode: the template renderer wins and reference validation no longer blocks generation.


## Layered backgrounds
Browser analysis inspects computed styles of `html`, `body`, page containers, header/nav, hero, sections, cards/panels and decorative elements, plus `::before`/`::after`. It records background colour/image/blend/opacity/filter/backdrop-filter/position/z-index/attachment/size, fixed and full-screen layers, videos, canvases and particle/animated evidence. `blueprint.backgrounds` stores `global`, `sections`, `cards`, `decorative`, `animated`, `particles`, `canvases`, `videos` and `validation` (CSS type vs screenshot type). Global layers are resolved from the global canvas only; section gradients never replace a solid global colour. `ReferencePortfolio` renders layered CSS, fixed attachment, blend/size/position, section surfaces, frosted nav, glass cards, particle fields and video layers.

## Evaluation

`tests/eval/run_eval.py` measures 14 structurally different reference fixtures × 3 CVs (42 portfolios) with 36 checks each: renderer, background type/layers/gradients/images/fixed attachment, section backgrounds, transparent nav, card surfaces, CSS/screenshot consistency, fonts/type scale, weight/uppercase, hero composition/alignment, columns, radius, buttons, nav, spacing, overflow at desktop/tablet/mobile, mobile single column/hero stacking/heading scaling/nav collapse.

Final run: **42/42 portfolios, 1,512/1,512 checks**, mean palette distance 18.1. Baseline (before fix) used weaker checks and 10 portfolios; its contact sheet and report are kept in `tests/eval/baseline/`.

Artifacts: `tests/eval/out/comparison-sheet.png`, `tests/eval/out/before-after.png`, per-fixture desktop/tablet/mobile screenshots and `report.json`. Committed background evidence: `docs/reference-fidelity/background-before-after.png` (plain light, plain dark, gradient, multi-layer, image, particles, section bands).
