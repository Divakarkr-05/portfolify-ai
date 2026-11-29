/* Reference blueprint → renderer tokens.
 *
 * These pin the behaviour that makes an imported reference feel like the
 * reference: measured section headings, short wordmark heroes, density taken
 * from measured section heights and readable ink on any sampled background.
 * Run: node tests/js/reference_tokens.test.mjs
 */
import assert from "node:assert/strict";
import { referenceBackgroundColor, tokensForBlueprint } from "../../frontend/src/lib/referenceTokens.js";
import { backgroundLayerCarried } from "../../frontend/src/lib/referenceValidation.js";

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

const base = () => ({
  colors: { background: "#ffffff", ink: "#111111", accent: "#0a5" },
  typography: { heading_family: "Inter", character: "sans" },
  layout: {
    columns: 1,
    hero_detail: { composition: "editorial", has_media: false, height: 204, kicker: false },
  },
  nav: { style: "none" },
  sections: [
    { type: "about", label: "Bio", height: 240 },
    { type: "experience", label: "Browse by category", height: 260 },
    { type: "projects", label: "Projects", height: 280 },
  ],
});

function luminance(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("short editorial hero without media or nav becomes a wordmark", () => {
  const t = tokensForBlueprint(base());
  assert.equal(t.layout.hero_detail.composition, "wordmark");
});

test("a hero with media keeps its measured composition", () => {
  const bp = base();
  bp.layout.hero_detail.has_media = true;
  assert.equal(tokensForBlueprint(bp).layout.hero_detail.composition, "editorial");
});

test("measured section headings are carried only when they name the section", () => {
  const labels = tokensForBlueprint(base()).layout.section_labels;
  assert.equal(labels.about, "Bio");
  assert.equal(labels.projects, "Projects");
  assert.equal(labels.experience, undefined, "a mismatched measured heading must not replace ours");
});

test("median measured section height sets compact rhythm", () => {
  assert.equal(tokensForBlueprint(base()).spacing.density, "compact");
  const tall = base();
  tall.sections = tall.sections.map((s) => ({ ...s, height: 1200 }));
  assert.equal(tokensForBlueprint(tall).spacing.density, "spacious");
});

test("sampled ink that matches the background is replaced with readable ink", () => {
  const bp = base();
  bp.colors = { background: "#ffffff", ink: "#fefefe" };
  const t = tokensForBlueprint(bp);
  assert.ok(ratio(t.colors.ink, "#ffffff") >= 4.5, `contrast ${ratio(t.colors.ink, "#ffffff")}`);
});

test("dark backgrounds keep light ink when the sample is unreadable", () => {
  const bp = base();
  bp.colors = { background: "#101014", ink: "#151519" };
  const t = tokensForBlueprint(bp);
  assert.ok(ratio(t.colors.ink, "#101014") >= 4.5);
});

test("page background wins over a different global layer sample", () => {
  const tokens = {
    colors: { bg: "#0f172a" },
    backgrounds: { global: { color: "#788080" } },
  };
  assert.equal(referenceBackgroundColor(tokens), "#0f172a");
});

test("global layer colour remains a fallback for legacy tokens", () => {
  assert.equal(
    referenceBackgroundColor({ backgrounds: { global: { color: "#101014" } } }),
    "#101014",
  );
});

test("semantic particle backgrounds do not require copied CSS text", () => {
  assert.equal(backgroundLayerCarried({ type: "particles", particles: true, css: "" }, { background_type: "particles" }), true);
  assert.equal(backgroundLayerCarried({ type: "layered", particles: false, animated: false, css: "" }, { background_type: "layered", background_css: "" }), false);
});

test("top-level measured typography fills empty token family fields", () => {
  const bp = base();
  bp.typography = { heading_family: "system sans", body_family: "system sans", character: "sans" };
  bp.tokens = {
    colors: { bg: "#f8f8f8", ink: "#1f2937" },
    typography: { heading_family: "", body_family: "", character: "sans", evidence: { heading: { stack: "ui-sans-serif, system-ui, sans-serif" } } },
  };
  const t = tokensForBlueprint(bp);
  assert.equal(t.typography.heading_family, "system sans");
  assert.equal(t.typography.body_family, "system sans");
});

test("tokens carried by the analyser keep their measured typography and layout", () => {
  const bp = base();
  bp.tokens = {
    colors: { bg: "#fffdf5", ink: "#fffdf5", accent: "#b44" },
    typography: { heading_family: "Iowan Old Style", character: "serif" },
    layout: { columns: 2, hero_detail: { composition: "wordmark", has_media: false, height: 220 } },
    nav: { style: "none" },
    spacing: { density: "regular" },
  };
  const t = tokensForBlueprint(bp);
  assert.equal(t.typography.heading_family, "Iowan Old Style");
  assert.equal(t.colors.background_type, "solid");
  assert.ok(ratio(t.colors.ink, "#fffdf5") >= 4.5);
});

console.log(`\n${passed} passed`);
