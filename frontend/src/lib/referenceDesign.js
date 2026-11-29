/* Reference designs — turn an analysed website blueprint into a runtime
 * template theme that the existing template renderer can draw.
 *
 * A blueprint is stored on the portfolio, so published pages and the editor
 * can rebuild the same theme after a reload without calling the analyser.
 */
import { registerTheme, VARIANT_FONTS, VARIANT_RADII } from "./themeEngine.js";
import { registerRuntimeTemplate, templateById } from "./templateCatalog.js";
import { SECTION_DEFS } from "./profile.js";
import { sectionsFromContentAndDesign } from "./structure.js";

export const REF_PALETTES = [
  { id: "reference", label: "Reference palette" },
  { id: "ink-gold", label: "Ink & gold", bg: "#0c0c0e", ink: "#f3ede2", accent: "#d7a14a", strong: "#17171a", mode: "dark" },
  { id: "paper-rust", label: "Paper & rust", bg: "#f7f1e6", ink: "#241f19", accent: "#9c4a2f", strong: "#2b251f", mode: "light" },
  { id: "navy-brass", label: "Navy & brass", bg: "#0d1626", ink: "#e8eef8", accent: "#c19a4b", strong: "#152036", mode: "dark" },
  { id: "forest-sand", label: "Forest & sand", bg: "#f6f5ef", ink: "#1e2620", accent: "#2f6b4f", strong: "#232b25", mode: "light" },
];

export function referenceThemeId(bp) {
  const seed = (bp?.source_url || "reference").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `tpl-ref-${seed.slice(-40)}`;
}

function fontFor(character, fallback = "manrope") {
  const id = character === "mono" ? "mono" : character === "serif" ? "serif" : character === "display" ? "display" : fallback;
  return VARIANT_FONTS.find((f) => f.id === id) || VARIANT_FONTS.find((f) => f.id === fallback) || VARIANT_FONTS[0];
}

const SERIF_FAMILIES = /playfair|newsreader|fraunces|lora|merriweather|georgia|garamond|tiempos|recoleta|canela|libre baskerville|source serif|instrument serif|cormorant|pt serif/i;
const MONO_FAMILIES = /mono|code|consolas|courier|menlo/i;
/* Families that exist on Google Fonts. Only these are requested: asking the
   css2 API for an unknown (licensed or self-hosted) family returns HTTP 400,
   which shows up as a console error on the generated portfolio. */
const GOOGLE_FAMILIES = new Set([
  "Roboto", "Inter", "DM Sans", "Manrope", "Space Grotesk", "Newsreader", "IBM Plex Mono",
  "JetBrains Mono", "Instrument Serif", "Fraunces", "Playfair Display", "Lora", "Merriweather",
  "Poppins", "Montserrat", "Work Sans", "Open Sans", "Raleway", "Ubuntu", "Source Sans 3",
  "Cormorant Garamond", "Libre Baskerville", "PT Serif", "Archivo", "Syne", "Bebas Neue",
  "Geist", "Geist Mono", "Outfit", "Plus Jakarta Sans", "Sora", "Lexend", "Figtree", "Onest",
  "Urbanist", "Nunito", "Nunito Sans", "Lato", "Rubik", "Karla", "Mulish", "IBM Plex Sans",
  "IBM Plex Serif", "Source Serif 4", "EB Garamond", "Crimson Pro", "Libre Franklin", "Barlow",
  "Epilogue", "Bricolage Grotesque", "Hanken Grotesk", "Schibsted Grotesk", "Instrument Sans",
  "Red Hat Display", "Albert Sans", "Public Sans", "Space Mono", "Fira Code", "Fira Sans",
  "Roboto Mono", "Roboto Slab", "Noto Sans", "Noto Serif", "Unbounded", "Archivo Black", "Anton",
  "Oswald", "Josefin Sans", "Quicksand", "Spectral", "Literata", "Bitter", "Cormorant",
  "DM Serif Display", "DM Mono", "Inter Tight", "Atkinson Hyperlegible", "Be Vietnam Pro",
  "Chivo", "Familjen Grotesk", "Gelasio", "Libre Caslon Text", "Merriweather Sans", "Overpass",
  "Prompt", "Rethink Sans", "Wix Madefor Display", "Young Serif", "Zilla Slab",
]);
const GOOGLE_BY_LOWER = new Map([...GOOGLE_FAMILIES].map((n) => [n.toLowerCase(), n]));

/* Families whose Google Fonts files do not cover 400-700: a css2 request for
   a missing weight is rejected with HTTP 400, so ask only for what exists. */
const FAMILY_WEIGHTS = {
  "Bebas Neue": "", "Anton": "", "Archivo Black": "", "Instrument Serif": "", "DM Serif Display": "",
  "Young Serif": "", "Space Mono": "400;700", "Libre Baskerville": "400;700", "PT Serif": "400;700",
  "Libre Caslon Text": "400;700", "Atkinson Hyperlegible": "400;700", "Ubuntu": "400;500;700",
  "Lato": "400;700", "Merriweather": "400;700", "DM Mono": "400;500",
};

export function googleFontHref(family) {
  const name = googleFamilyName(family);
  if (!name) return "";
  const weights = Object.prototype.hasOwnProperty.call(FAMILY_WEIGHTS, name) ? FAMILY_WEIGHTS[name] : "400;500;600;700";
  const fam = encodeURIComponent(name).replace(/%20/g, "+");
  return `https://fonts.googleapis.com/css2?family=${fam}${weights ? `:wght@${weights}` : ""}&display=swap`;
}

export function googleFamilyName(family) {
  const name = String(family || "").trim().replace(/^["']|["']$/g, "");
  return GOOGLE_BY_LOWER.get(name.toLowerCase()) || "";
}

export function ensureMeasuredFontLoaded(family) {
  const name = googleFamilyName(family);
  if (!name || typeof document === "undefined") return;
  const id = `pf-font-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = googleFontHref(name);
  document.head.appendChild(link);
}

/* Keep the family actually measured on the reference page. Known families get
   a matching generic fallback; unknown families still render through the
   browser's fallback chain instead of silently reverting to a stock theme. */
export function measuredFont(family, character = "sans") {
  const name = String(family || "").trim().replace(/^["']|["']$/g, "");
  if (!name || /^(system sans|system|sans|serif|mono|inherit|initial)$/i.test(name)) return null;
  const generic = MONO_FAMILIES.test(name) || character === "mono"
    ? "monospace"
    : SERIF_FAMILIES.test(name) || character === "serif" || character === "display"
      ? "serif"
      : "sans-serif";
  const fallback = generic === "serif" ? '"Newsreader", Georgia, serif'
    : generic === "monospace" ? '"IBM Plex Mono", ui-monospace, monospace'
      : '"Manrope", ui-sans-serif, sans-serif';
  return {
    id: "measured",
    short: "Measured",
    label: name,
    css: `"${name}", ${fallback}`,
    mood: "Measured from reference",
    measured: true,
  };
}

function radiusFor(value) {
  const id = value === "soft" || value === "pill" ? "round" : value === "sharp" ? "sharp" : "soft";
  return VARIANT_RADII.find((r) => r.id === id) || VARIANT_RADII[1];
}

/** Build (and register) a runtime template + theme from a blueprint. */
export function composeReferenceTheme(blueprint, recipe, opts = {}) {
  if (!blueprint || !recipe) return null;
  const themeId = opts.themeId || referenceThemeId(blueprint);
  const paletteChoice = REF_PALETTES.find((p) => p.id === opts.paletteId) || REF_PALETTES[0];
  const basePalette = recipe.palette || {
    bg: blueprint.colors?.background || "#0b0b0c",
    ink: blueprint.colors?.ink || "#f4f0e8",
    accent: blueprint.colors?.accent || "#d7a14a",
    strong: blueprint.colors?.surface || "#17171a",
    mode: blueprint.colors?.dark ? "dark" : "light",
  };
  const palette = paletteChoice.id === "reference"
    ? { ...basePalette, id: `${themeId}-palette`, name: "Reference palette", tags: ["Reference"] }
    : { id: paletteChoice.id, name: paletteChoice.label, bg: paletteChoice.bg, ink: paletteChoice.ink, accent: paletteChoice.accent, strong: paletteChoice.strong, mode: paletteChoice.mode, tags: ["Reference"] };

  let structure = null;
  if (opts.structureTemplateId) {
    const t = templateById(opts.structureTemplateId);
    if (t) structure = t;
  }
  const character = blueprint.typography?.character || "sans";
  const font = measuredFont(recipe.fontFamily || blueprint.typography?.heading_family, character)
    || (structure ? structure.font : fontFor(character, recipe.font));
  if (font?.measured) ensureMeasuredFontLoaded(font.label);
  const radius = structure ? structure.radius : radiusFor(recipe.radius);

  const template = {
    id: `${themeId}-template`,
    name: opts.name || (structure ? `${structure.name} · reference style` : "Reference design"),
    kicker: structure ? `${structure.name} structure` : (recipe.kicker || "Portfolio"),
    blurb: structure ? "A Portfolify structure dressed in the reference site's palette and typography." : "An original layout generated from the reference site's structure.",
    description: "Built from the measured structure of a reference page — layout, section order, typography and colours — then populated with your own content.",
    categories: ["Professional Portfolio"],
    styles: [palette.mode === "dark" ? "Dark" : "Light"],
    hero: structure ? structure.hero : recipe.hero,
    nav: structure ? structure.nav : recipe.nav,
    projectStyle: structure ? structure.projectStyle : recipe.projectStyle,
    skillStyle: structure ? structure.skillStyle : recipe.skillStyle,
    heading: structure ? structure.heading : recipe.heading,
    density: structure ? structure.density : recipe.density,
    aboutLayout: structure?.aboutLayout,
    sections: structure ? structure.sections : (recipe.sections || []),
    palette,
    font,
    radius,
    tokens: blueprint.tokens || recipe.tokens || null,
    fidelity: blueprint.fidelity || recipe.fidelity || null,
    popularity: 0,
    added: new Date().toISOString().slice(0, 10),
    featured: false,
    reference: true,
  };

  registerRuntimeTemplate(template);
  registerTheme({
    id: themeId,
    name: template.name,
    tagline: template.blurb,
    description: template.description,
    best: template.kicker,
    mode: palette.mode,
    tags: ["Reference", ...template.styles],
    swatches: [palette.bg, palette.accent, palette.ink, palette.strong],
    headingFont: font.label,
    accent: palette.accent,
    layout: structure ? "template" : "reference",
    templateId: structure ? template.id : null,
    palette,
    font,
    radius,
    signature: false,
    template: true,
    reference: true,
  });
  return { themeId, template, palette };
}

/** Re-register a portfolio's stored reference theme (editor, preview, publish). */
export function ensureReferenceTheme(p) {
  if (!p?.blueprint?.recipe) return null;
  const themeId = p.blueprint.themeId || p.theme;
  if (templateById(themeId)) return themeId;
  const built = composeReferenceTheme(p.blueprint, p.blueprint.recipe, {
    themeId,
    paletteId: p.blueprint.paletteId || "reference",
    structureTemplateId: p.blueprint.structureTemplateId || "",
    name: p.blueprint.name || "Reference design",
  });
  return built?.themeId || null;
}

/** Map a blueprint's section order onto the wizard/editor section model. */
export function sectionsFromBlueprint(bp, existing = [], contentPlan = null) {
  if (contentPlan) return sectionsFromContentAndDesign(contentPlan, bp, existing);
  const order = bp?.section_order?.length ? bp.section_order : ["about", "projects", "experience", "skills", "contact"];
  const seen = new Set();
  const out = [];
  for (const type of order) {
    const def = SECTION_DEFS.find((d) => d.type === type);
    if (!def || seen.has(type)) continue;
    seen.add(type);
    const prev = existing.find((s) => s.type === type);
    out.push({ id: prev?.id || `sec-${type}-${Math.random().toString(36).slice(2, 7)}`, type, label: def.label, visible: true });
  }
  for (const def of SECTION_DEFS) {
    if (!seen.has(def.type)) {
      const prev = existing.find((s) => s.type === def.type);
      out.push({ id: prev?.id || `sec-${def.type}-${Math.random().toString(36).slice(2, 7)}`, type: def.type, label: def.label, visible: false });
    }
  }
  return out;
}
