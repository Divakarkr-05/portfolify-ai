/* Theme registry — five signature themes plus the generated theme engine */
import { VARIANT_THEMES, variantById, paletteTokens } from "./themeEngine.js";

export { VARIANT_THEMES, THEME_COUNT, FEATURED_VARIANTS, randomVariant, FACETS, PALETTES, ENGINES, VARIANT_FONTS, VARIANT_RADII } from "./themeEngine.js";

export const THEMES = [
  {
    id: "minimal-dark",
    name: "Minimal Dark",
    tagline: "Quiet, developer-focused",
    description:
      "Near-black canvas, hairline dividers and a fixed section rail. Type does the work — no decoration, just precise spacing and a single accent.",
    best: "Developers, engineers, open-source contributors",
    mode: "dark",
    tags: ["Dark", "Developer", "Minimal"],
    swatches: ["#0c0c0d", "#e9a93f", "#f4f0e8", "#3a3a40"],
    headingFont: "Space Grotesk",
    accent: "#e9a93f",
    layout: "minimal-dark",
    signature: true,
  },
  {
    id: "minimal-light",
    name: "Minimal Light",
    tagline: "Editorial and legible",
    description:
      "A warm paper layout with a serif masthead, generous margins and a two-column reading rhythm. Built for recruiters who scan, then read.",
    best: "Students, graduates, researchers, writers",
    mode: "light",
    tags: ["Light", "Editorial", "Clean"],
    swatches: ["#faf7f0", "#1d1d1b", "#b4552d", "#e2dccd"],
    headingFont: "Newsreader",
    accent: "#b4552d",
    layout: "minimal-light",
    signature: true,
  },
  {
    id: "creative-dev",
    name: "Creative Developer",
    tagline: "Bold, playful, motion-led",
    description:
      "Oversized display type, a scrolling ticker, tilted project cards and colour-blocked sections. Confident enough to be remembered.",
    best: "Designers, creative technologists, freelancers",
    mode: "dark",
    tags: ["Bold", "Motion", "Creative"],
    swatches: ["#12100f", "#f2f04e", "#ff6b4a", "#f4f0e8"],
    headingFont: "Space Grotesk",
    accent: "#f2f04e",
    layout: "creative-dev",
    signature: true,
  },
  {
    id: "corporate",
    name: "Corporate Professional",
    tagline: "Structured and formal",
    description:
      "A navy header band, two-column structure with a facts sidebar, and a clean timeline. The safe, senior choice for enterprise roles.",
    best: "Working professionals, managers, consultants",
    mode: "light",
    tags: ["Formal", "Structured", "Professional"],
    swatches: ["#ffffff", "#13294b", "#b8863b", "#e6eaf0"],
    headingFont: "DM Sans",
    accent: "#b8863b",
    layout: "corporate",
    signature: true,
  },
  {
    id: "modern-glass",
    name: "Modern Glass",
    tagline: "Luminous and contemporary",
    description:
      "A deep gradient field with frosted glass panels, soft light bloom and rounded geometry. Contemporary without shouting.",
    best: "Product people, AI builders, founders",
    mode: "dark",
    tags: ["Glass", "Gradient", "Modern"],
    swatches: ["#0b1020", "#8f7cf6", "#8fd3ff", "#1c2440"],
    headingFont: "DM Sans",
    accent: "#8f7cf6",
    layout: "modern-glass",
    signature: true,
  },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || variantById(id) || THEMES[0];

export const ALL_THEMES = [...THEMES, ...VARIANT_THEMES];

/* Palette tokens for a theme, signature themes included */
export function themeTokens(t) {
  if (t.palette) return paletteTokens(t.palette);
  const sig = SIGNATURE_PALETTES[t.id];
  return paletteTokens(sig || SIGNATURE_PALETTES["minimal-dark"]);
}

const SIGNATURE_PALETTES = {
  "minimal-dark": { mode: "dark", bg: "#0b0b0c", ink: "#f4f0e8", accent: "#e9a93f", strong: "#161618" },
  "minimal-light": { mode: "light", bg: "#faf7f0", ink: "#23221f", accent: "#b4552d", strong: "#2b2620" },
  "creative-dev": { mode: "dark", bg: "#12100f", ink: "#f4f0e8", accent: "#f2f04e", strong: "#1d1a18" },
  corporate: { mode: "light", bg: "#ffffff", ink: "#1f2a3d", accent: "#b8863b", strong: "#13294b" },
  "modern-glass": { mode: "dark", bg: "#080b16", ink: "#eef1ff", accent: "#8f7cf6", strong: "#141a30" },
};

export const FONT_STACKS = {
  default: null,
  grotesk: { label: "Space Grotesk", css: '"Space Grotesk", "Manrope", sans-serif', meta: "Geometric · technical" },
  serif: { label: "Newsreader", css: '"Newsreader", Georgia, serif', meta: "Editorial · literary" },
  sans: { label: "DM Sans", css: '"DM Sans", "Manrope", sans-serif', meta: "Neutral · product" },
  mono: { label: "IBM Plex Mono", css: '"IBM Plex Mono", monospace', meta: "Terminal · precise" },
  display: { label: "Instrument Serif", css: '"Instrument Serif", Georgia, serif', meta: "High-contrast · expressive" },
};

export const ACCENTS = [
  "#e9a93f",
  "#f2f04e",
  "#ff6b4a",
  "#8f7cf6",
  "#8fd3ff",
  "#5fd0a4",
  "#b4552d",
  "#13294b",
];

export const RADIUS = {
  default: null,
  sharp: { label: "Sharp", sm: "0px", md: "2px", lg: "4px" },
  soft: { label: "Soft", sm: "8px", md: "14px", lg: "22px" },
};

export const DENSITY = {
  default: null,
  compact: { label: "Compact", scale: 0.86 },
  spacious: { label: "Spacious", scale: 1.14 },
};

/* Resolve effective design values for a portfolio */
const lum = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const BACKGROUND_PRESETS = [
  { id: "", label: "Theme", color: null },
  { id: "ink", label: "Ink", color: "#0b0b0c" },
  { id: "slate", label: "Slate", color: "#141821" },
  { id: "paper", label: "Paper", color: "#f7f1e6" },
  { id: "ivory", label: "Ivory", color: "#fffdf8" },
  { id: "sand", label: "Sand", color: "#ece5d8" },
];

export function resolveDesign(p) {
  const t = themeById(p.theme);
  const d = p.design || {};
  const font = FONT_STACKS[d.headingFont] || null;
  const bodyFont = FONT_STACKS[d.bodyFont] || null;
  const variantRadius = t.signature ? null : t.radius;
  const variantFont = t.signature ? null : t.font;
  let tokens = themeTokens(t);
  if (d.background && lum(d.background) !== null) {
    const dark = lum(d.background) < 0.4;
    tokens = paletteTokens({
      mode: dark ? "dark" : "light",
      bg: d.background,
      ink: dark ? "#f4f0e8" : "#23221f",
      accent: d.accent || t.accent,
    });
  }
  return {
    theme: t,
    layout: t.layout || t.id,
    accent: d.accent || t.accent,
    headingFont: font ? font.css : variantFont ? variantFont.css : null,
    bodyFont: bodyFont ? bodyFont.css : null,
    radius: RADIUS[d.radius] || (variantRadius ? { sm: variantRadius.sm, md: variantRadius.md, lg: variantRadius.lg } : null),
    density: DENSITY[d.density] || null,
    scale: d.scale || 1,
    tokens,
  };
}
