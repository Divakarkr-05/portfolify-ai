/* ============================================================
   THEME ENGINE — composes 1,000+ portfolio looks from four
   independent axes: layout engine × colour palette × typography
   × corner radius. Every combination resolves to the same set of
   CSS custom properties consumed by portfolio.css, so new themes
   cost no extra CSS.
   ============================================================ */

/* ---------- colour utilities ---------- */
const hexToRgb = (hex) => {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};
const rgbToHex = (r) => "#" + r.map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0")).join("");
export const mix = (a, b, t) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A.map((n, i) => n + (B[i] - n) * t));
};
const rgba = (hex, alpha) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};
const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((n) => {
    const s = n / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/* ---------- palettes ---------- */
export const PALETTES = [
  // dark
  { id: "abyss", name: "Abyss", mode: "dark", bg: "#0b0b0c", ink: "#ece8df", accent: "#e9a93f", strong: "#161618", tags: ["Warm", "Noir"] },
  { id: "obsidian", name: "Obsidian", mode: "dark", bg: "#0e1013", ink: "#e8eaf0", accent: "#c9a24a", strong: "#191c21", tags: ["Cool", "Noir"] },
  { id: "ember", name: "Ember", mode: "dark", bg: "#120d0b", ink: "#f4e9de", accent: "#ff7a45", strong: "#1e1512", tags: ["Warm", "Bold"] },
  { id: "forest", name: "Forest", mode: "dark", bg: "#0b120f", ink: "#e4ece5", accent: "#7fc79a", strong: "#121c17", tags: ["Green", "Calm"] },
  { id: "midnight", name: "Midnight", mode: "dark", bg: "#0a0f1c", ink: "#e6ebf7", accent: "#7aa7ff", strong: "#111a2b", tags: ["Blue", "Calm"] },
  { id: "plum", name: "Plum", mode: "dark", bg: "#120b14", ink: "#f0e6f1", accent: "#c98fe0", strong: "#1d1220", tags: ["Purple", "Moody"] },
  { id: "mono", name: "Mono", mode: "dark", bg: "#111111", ink: "#f2f2f2", accent: "#d7d7d7", strong: "#1c1c1c", tags: ["Neutral", "Minimal"] },
  { id: "sandstone", name: "Sandstone", mode: "dark", bg: "#17130e", ink: "#f3e9d9", accent: "#d9b26a", strong: "#221b13", tags: ["Warm", "Earthy"] },
  { id: "mint-noir", name: "Mint Noir", mode: "dark", bg: "#08090c", ink: "#eef2ff", accent: "#4ff0c0", strong: "#101319", tags: ["Green", "Electric"] },
  { id: "crimson", name: "Crimson", mode: "dark", bg: "#150a0c", ink: "#f7e7e9", accent: "#ff5d73", strong: "#211013", tags: ["Red", "Bold"] },
  { id: "ocean", name: "Ocean", mode: "dark", bg: "#07131a", ink: "#e2f0f4", accent: "#54c8e0", strong: "#0d1e27", tags: ["Blue", "Calm"] },
  { id: "slate", name: "Slate", mode: "dark", bg: "#16161a", ink: "#ece9e4", accent: "#e0b04c", strong: "#202027", tags: ["Neutral", "Warm"] },
  { id: "terminal", name: "Terminal", mode: "dark", bg: "#0a0f0a", ink: "#d8f0d8", accent: "#5ef08a", strong: "#111a11", tags: ["Green", "Tech"] },
  { id: "royal", name: "Royal", mode: "dark", bg: "#0d0b1f", ink: "#e9e7f7", accent: "#9d8bff", strong: "#151330", tags: ["Purple", "Bold"] },
  { id: "aurora", name: "Aurora", mode: "dark", bg: "#07120f", ink: "#e6fff6", accent: "#5ff2b6", strong: "#0e1c18", tags: ["Green", "Electric"] },
  { id: "copper", name: "Copper", mode: "dark", bg: "#140f0c", ink: "#f6e8dd", accent: "#d98a4e", strong: "#201812", tags: ["Warm", "Bold"] },
  { id: "indigo", name: "Indigo", mode: "dark", bg: "#0b0d1a", ink: "#e8eaf8", accent: "#8f9dff", strong: "#12152a", tags: ["Blue", "Calm"] },
  { id: "charcoal", name: "Charcoal", mode: "dark", bg: "#0d0d0e", ink: "#eaeaea", accent: "#ffb238", strong: "#17171a", tags: ["Neutral", "Warm"] },
  { id: "rose-noir", name: "Rose Noir", mode: "dark", bg: "#140b10", ink: "#fbe9f0", accent: "#ff7aa8", strong: "#1f1119", tags: ["Pink", "Bold"] },
  { id: "arctic", name: "Arctic", mode: "dark", bg: "#0a1116", ink: "#e6f2f8", accent: "#6fd3f0", strong: "#101b22", tags: ["Cool", "Tech"] },
  { id: "voltage", name: "Voltage", mode: "dark", bg: "#0c0c0f", ink: "#eef0ff", accent: "#d7ff3a", strong: "#16161c", tags: ["Lime", "Electric"] },
  { id: "espresso", name: "Espresso", mode: "dark", bg: "#120d0a", ink: "#f1e4d6", accent: "#c47f4d", strong: "#1d1611", tags: ["Brown", "Warm"] },
  { id: "ultraviolet", name: "Ultraviolet", mode: "dark", bg: "#0a0714", ink: "#ece7ff", accent: "#b48cff", strong: "#140f22", tags: ["Purple", "Bold"] },
  { id: "jade", name: "Jade", mode: "dark", bg: "#07110d", ink: "#e3f5ec", accent: "#2fd39b", strong: "#0d1a15", tags: ["Green", "Calm"] },
  { id: "sunset-noir", name: "Sunset Noir", mode: "dark", bg: "#14090c", ink: "#fde9e2", accent: "#ff8a5c", strong: "#210f12", tags: ["Orange", "Bold"] },
  { id: "steel", name: "Steel", mode: "dark", bg: "#0e1114", ink: "#e7edf2", accent: "#9fb4c7", strong: "#181d22", tags: ["Neutral", "Cool"] },
  // light
  { id: "paper", name: "Paper", mode: "light", bg: "#faf7f0", ink: "#23221f", accent: "#b4552d", strong: "#2b2620", tags: ["Warm", "Editorial"] },
  { id: "snow", name: "Snow", mode: "light", bg: "#ffffff", ink: "#1a1a1c", accent: "#2563eb", strong: "#14203a", tags: ["Neutral", "Clean"] },
  { id: "cream", name: "Cream", mode: "light", bg: "#fbf6ec", ink: "#2a241c", accent: "#c26a2a", strong: "#332a1e", tags: ["Warm", "Soft"] },
  { id: "mint", name: "Mint", mode: "light", bg: "#f4faf6", ink: "#16301f", accent: "#1f8a5b", strong: "#123024", tags: ["Green", "Fresh"] },
  { id: "blush", name: "Blush", mode: "light", bg: "#fdf5f4", ink: "#2c1d1d", accent: "#c2483f", strong: "#3a1e1c", tags: ["Red", "Soft"] },
  { id: "sky", name: "Sky", mode: "light", bg: "#f4f8fd", ink: "#14243a", accent: "#2f6fd0", strong: "#152842", tags: ["Blue", "Fresh"] },
  { id: "dune", name: "Dune", mode: "light", bg: "#f7f2e6", ink: "#262219", accent: "#8a6a2f", strong: "#2e2718", tags: ["Warm", "Earthy"] },
  { id: "graphite", name: "Graphite", mode: "light", bg: "#f5f5f4", ink: "#1c1c1b", accent: "#d04a2a", strong: "#232323", tags: ["Neutral", "Bold"] },
  { id: "lilac", name: "Lilac", mode: "light", bg: "#f8f5fc", ink: "#241b33", accent: "#7048c8", strong: "#2a1f42", tags: ["Purple", "Soft"] },
  { id: "corporate", name: "Navy", mode: "light", bg: "#ffffff", ink: "#1f2a3d", accent: "#b8863b", strong: "#13294b", tags: ["Formal", "Structured"] },
  { id: "linen", name: "Linen", mode: "light", bg: "#f7f3ec", ink: "#26221c", accent: "#7a5c3e", strong: "#2a241c", tags: ["Warm", "Editorial"] },
  { id: "sage", name: "Sage", mode: "light", bg: "#f2f6f0", ink: "#1d2a1f", accent: "#4f7d55", strong: "#1f2f22", tags: ["Green", "Calm"] },
  { id: "porcelain", name: "Porcelain", mode: "light", bg: "#f9f9f8", ink: "#202020", accent: "#0f766e", strong: "#1d1d1d", tags: ["Neutral", "Clean"] },
  { id: "peach", name: "Peach", mode: "light", bg: "#fef6f0", ink: "#33241c", accent: "#e26a3c", strong: "#3a281e", tags: ["Warm", "Soft"] },
  { id: "ice", name: "Ice", mode: "light", bg: "#f3f7fb", ink: "#172335", accent: "#3d7ecf", strong: "#16283f", tags: ["Cool", "Clean"] },
  { id: "sand", name: "Sand", mode: "light", bg: "#f8f4e9", ink: "#2a2519", accent: "#b08948", strong: "#322b1c", tags: ["Warm", "Earthy"] },
  { id: "sage-blush", name: "Sage Blush", mode: "light", bg: "#f7f3f1", ink: "#2b2321", accent: "#b9726a", strong: "#332927", tags: ["Rose", "Soft"] },
  { id: "cobalt", name: "Cobalt", mode: "light", bg: "#f2f5fb", ink: "#141d33", accent: "#2a4fd8", strong: "#152043", tags: ["Blue", "Bold"] },
  { id: "wheat", name: "Wheat", mode: "light", bg: "#fbf7ef", ink: "#2e271b", accent: "#c9922f", strong: "#352c1d", tags: ["Gold", "Warm"] },
  { id: "seafoam", name: "Seafoam", mode: "light", bg: "#f1f8f6", ink: "#16302b", accent: "#1f9c86", strong: "#173630", tags: ["Teal", "Fresh"] },
  { id: "orchid", name: "Orchid", mode: "light", bg: "#fbf4fb", ink: "#2e1d31", accent: "#9b3fa8", strong: "#372139", tags: ["Purple", "Bold"] },
  { id: "clay", name: "Clay", mode: "light", bg: "#f7f1ed", ink: "#2c2320", accent: "#a8563c", strong: "#352823", tags: ["Terracotta", "Warm"] },
];

/* ---------- layout engines ---------- */
export const ENGINES = {
  "minimal-dark": { key: "md", name: "Minimal Dark", mode: "dark", tagline: "Rail + single column", best: "Developers, engineers, open-source contributors" },
  "minimal-light": { key: "pl", name: "Minimal Light", mode: "light", tagline: "Editorial masthead", best: "Students, graduates, researchers, writers" },
  "creative-dev": { key: "cd", name: "Creative Developer", mode: "dark", tagline: "Poster type + ticker", best: "Designers, creative technologists, freelancers" },
  corporate: { key: "cp", name: "Corporate", mode: "light", tagline: "Header band + sidebar", best: "Working professionals, managers, consultants" },
  "modern-glass": { key: "mg", name: "Modern Glass", mode: "dark", tagline: "Frosted panels + bloom", best: "Product people, AI builders, founders" },
};

/* ---------- typography & geometry ---------- */
export const VARIANT_FONTS = [
  { id: "grotesk", short: "Grotesk", label: "Space Grotesk", css: '"Space Grotesk", "Manrope", sans-serif', mood: "Technical" },
  { id: "serif", short: "Serif", label: "Newsreader", css: '"Newsreader", Georgia, serif', mood: "Editorial" },
  { id: "sans", short: "Sans", label: "DM Sans", css: '"DM Sans", "Manrope", sans-serif', mood: "Product" },
  { id: "mono", short: "Mono", label: "IBM Plex Mono", css: '"IBM Plex Mono", monospace', mood: "Terminal" },
  { id: "display", short: "Display", label: "Instrument Serif", css: '"Instrument Serif", Georgia, serif', mood: "Expressive" },
  { id: "manrope", short: "Manrope", label: "Manrope", css: '"Manrope", ui-sans-serif, sans-serif', mood: "Neutral" },
  { id: "code", short: "Code", label: "JetBrains Mono", css: '"JetBrains Mono", "IBM Plex Mono", monospace', mood: "Code" },
  { id: "fraunces", short: "Fraunces", label: "Fraunces", css: '"Fraunces", "Newsreader", Georgia, serif', mood: "Literary" },
];

export const VARIANT_RADII = [
  { id: "sharp", label: "Sharp", sm: "0px", md: "2px", lg: "4px" },
  { id: "soft", label: "Soft", sm: "8px", md: "14px", lg: "22px" },
  { id: "round", label: "Round", sm: "14px", md: "22px", lg: "30px" },
  { id: "pill", label: "Pill", sm: "999px", md: "20px", lg: "28px" },
];

/* ---------- derived tokens ---------- */
export function paletteTokens(pal) {
  const dark = pal.mode === "dark";
  const line = mix(pal.bg, pal.ink, dark ? 0.14 : 0.12);
  const line2 = mix(pal.bg, pal.ink, dark ? 0.22 : 0.18);
  const accentInk = luminance(pal.accent) > 0.42 ? "#12100f" : "#ffffff";
  const strong = pal.strong || mix(pal.bg, pal.ink, dark ? 0.1 : 0.85);
  const strongInk = luminance(strong) > 0.45 ? "#12100f" : "#ffffff";
  return {
    "--pf-bg": pal.bg,
    "--pf-ink": pal.ink,
    "--pf-soft": mix(pal.bg, pal.ink, dark ? 0.8 : 0.78),
    "--pf-muted": mix(pal.bg, pal.ink, dark ? 0.58 : 0.68),
    "--pf-muted-2": mix(pal.bg, pal.ink, dark ? 0.45 : 0.56),
    "--pf-faint": mix(pal.bg, pal.ink, dark ? 0.3 : 0.38),
    "--pf-surface": mix(pal.bg, pal.ink, dark ? 0.055 : 0.04),
    "--pf-surface-2": mix(pal.bg, pal.ink, dark ? 0.09 : 0.07),
    "--pf-line": line,
    "--pf-line-2": line2,
    "--pf-strong": strong,
    "--pf-strong-ink": strongInk,
    "--pf-strong-soft": rgba(strongInk, 0.72),
    "--pf-ink-rgb": hexToRgb(pal.ink).join(", "),
    "--pf-bg-rgb": hexToRgb(pal.bg).join(", "),
    "--pf-accent": pal.accent,
    "--pf-accent-ink": accentInk,
    "--pf-accent-ink-rgb": hexToRgb(accentInk).join(", "),
    "--pf-accent-soft": rgba(pal.accent, 0.28),
  };
}

/* ---------- catalog ---------- */
function makeVariant(engineId, engine, pal, font, rad, prefix) {
  return {
    id: `${prefix}-${engine.key}-${pal.id}-${font.id}-${rad.id}`,
    name: `${pal.name} ${font.short}` + (rad.id === "soft" ? "" : ` ${rad.label}`),
    tagline: `${engine.tagline} · ${rad.label.toLowerCase()} corners`,
    description: `${engine.name} structure in the ${pal.name.toLowerCase()} palette, set in ${font.label} with ${rad.label.toLowerCase()} corners.`,
    best: engine.best,
    mode: pal.mode,
    tags: [pal.mode === "dark" ? "Dark" : "Light", engine.name, pal.name, font.mood, rad.label, ...(prefix === "u" ? ["Custom"] : [])],
    swatches: [pal.bg, pal.accent, pal.ink, mix(pal.bg, pal.ink, 0.18)],
    headingFont: font.label,
    accent: pal.accent,
    layout: engineId,
    palette: pal,
    font,
    radius: rad,
    signature: false,
    custom: prefix === "u",
  };
}

const VARIANTS = [];
const INDEX = new Map();
for (const [engineId, engine] of Object.entries(ENGINES)) {
  for (const pal of PALETTES.filter((p) => p.mode === engine.mode)) {
    for (const font of VARIANT_FONTS) {
      for (const rad of VARIANT_RADII) {
        const t = makeVariant(engineId, engine, pal, font, rad, "v");
        VARIANTS.push(t);
        INDEX.set(t.id, t);
      }
    }
  }
}

/* User palettes (created in the gallery or captured from a portfolio design)
   are turned into rooms on the fly and registered so themeById can resolve them. */
export function buildPaletteVariants(pal) {
  const out = [];
  for (const [engineId, engine] of Object.entries(ENGINES)) {
    if (engine.mode !== pal.mode) continue;
    for (const font of VARIANT_FONTS) {
      for (const rad of VARIANT_RADII) {
        const t = makeVariant(engineId, engine, pal, font, rad, "u");
        out.push(t);
        INDEX.set(t.id, t);
      }
    }
  }
  return out;
}

export const ROOMS_PER_PALETTE = Object.fromEntries(
  ["dark", "light"].map((m) => [
    m,
    Object.values(ENGINES).filter((e) => e.mode === m).length * VARIANT_FONTS.length * VARIANT_RADII.length,
  ])
);

export const VARIANT_THEMES = VARIANTS;
export const THEME_COUNT = VARIANTS.length;

/* Curated templates register their own theme objects so themeById, the editor
   and publishing all resolve them without special cases. */
export function registerTheme(theme) {
  if (theme?.id) INDEX.set(theme.id, theme);
  return theme;
}

export function variantById(id) {
  return INDEX.get(id) || null;
}

/* Facets used by the theme gallery filters */
export const FACETS = {
  modes: ["dark", "light"],
  engines: Object.entries(ENGINES).map(([id, e]) => ({ id, name: e.name })),
  palettes: PALETTES.map((p) => ({ id: p.id, name: p.name, mode: p.mode, swatch: p.accent, bg: p.bg })),
  fonts: VARIANT_FONTS.map((f) => ({ id: f.id, label: f.label })),
  radii: VARIANT_RADII.map((r) => ({ id: r.id, label: r.label })),
};

/* Curated shortlist shown on marketing surfaces */
export const FEATURED_VARIANTS = [
  "v-md-ember-display-round",
  "v-pl-lilac-serif-soft",
  "v-cd-mint-noir-grotesk-sharp",
  "v-cp-corporate-sans-sharp",
  "v-mg-ocean-sans-round",
  "v-md-terminal-mono-sharp",
  "v-pl-blush-display-soft",
  "v-cd-crimson-grotesk-round",
  "v-cp-dune-serif-sharp",
  "v-mg-plum-grotesk-round",
  "v-md-sandstone-serif-soft",
  "v-pl-graphite-mono-sharp",
].map((id) => INDEX.get(id)).filter(Boolean);

/* Deterministic "shuffle" that avoids repeating the current pick */
export function randomVariant(currentId) {
  let pick = null;
  for (let i = 0; i < 8; i++) {
    const candidate = VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
    if (candidate.id !== currentId) { pick = candidate; break; }
  }
  return pick || VARIANTS[0];
}
