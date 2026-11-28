/* Theme registry — metadata + design tokens for the five portfolio themes */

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
  },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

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
export function resolveDesign(p) {
  const t = themeById(p.theme);
  const d = p.design || {};
  const font = FONT_STACKS[d.headingFont] || null;
  return {
    theme: t,
    accent: d.accent || t.accent,
    headingFont: font ? font.css : null,
    radius: RADIUS[d.radius] || null,
    density: DENSITY[d.density] || null,
    scale: d.scale || 1,
  };
}
