/* Curated portfolio templates for the marketplace.
 *
 * Each template is a recipe — hero style, navigation style, section order,
 * project/skills presentation, palette, typography and corners — rendered by
 * TemplatePortfolio.jsx. They are registered as themes so the rest of the app
 * (editor, preview, publish, themeById) works with them unchanged.
 */
import { useEffect, useState } from "preact/hooks";
import { VARIANT_FONTS, VARIANT_RADII, mix, registerTheme } from "./themeEngine.js";

export const CATEGORIES = [
  "Developer Portfolio",
  "Software Engineer",
  "Data Scientist",
  "UI/UX Designer",
  "Creative Portfolio",
  "Student Portfolio",
  "Freelancer Portfolio",
  "Professional Portfolio",
  "Minimalist Portfolio",
  "Photography Portfolio",
];

export const STYLES = ["Minimal", "Dark", "Light", "Editorial", "Bold", "Glassy", "Terminal", "Warm", "Corporate", "Playful"];

const pal = (id, name, mode, bg, ink, accent, strong) => ({ id, name, mode, bg, ink, accent, strong, tags: [mode === "dark" ? "Dark" : "Light"] });
const font = (id) => VARIANT_FONTS.find((f) => f.id === id) || VARIANT_FONTS[0];
const rad = (id) => VARIANT_RADII.find((r) => r.id === id) || VARIANT_RADII[1];

const RAW = [
  {
    id: "atlas", name: "Atlas", kicker: "Developer portfolio",
    blurb: "A rail-first developer site with a split hero, numbered sections and a calm gold accent.",
    description: "Atlas keeps everything on one calm column beside a fixed navigation rail. The split hero pairs a large name with a portrait card and live counts, then the page walks through numbered sections — about, skills, work, experience — in a tight editorial rhythm. Built for engineers who want their work to read like documentation.",
    categories: ["Developer Portfolio", "Software Engineer"], styles: ["Dark", "Minimal"],
    hero: "split", nav: "rail", projectStyle: "list", skillStyle: "bars", heading: "num", density: "regular",
    sections: ["about", "skills", "projects", "experience", "education", "certifications", "contact"],
    palette: pal("atlas-ink", "Atlas Ink", "dark", "#0b0c0e", "#f1ede6", "#d7a14a", "#15171a"),
    font: font("grotesk"), radius: rad("sharp"),
    popularity: 4820, added: "2026-08-14", featured: true,
  },
  {
    id: "monograph", name: "Monograph", kicker: "Editorial portfolio",
    blurb: "A print-inspired masthead, literary serif and a two-column reading rhythm.",
    description: "Monograph borrows from book design: hairline rules, a wide masthead, a standfirst set in two columns and section headings that sit on the baseline. Work is presented as a numbered grid of plates. Ideal for writers, researchers and students who want their thinking to lead.",
    categories: ["Student Portfolio", "Professional Portfolio", "Minimalist Portfolio"], styles: ["Light", "Editorial", "Minimal"],
    hero: "editorial", nav: "top", projectStyle: "grid", skillStyle: "columns", heading: "plain", density: "spacious", aboutLayout: "columns",
    sections: ["about", "projects", "experience", "skills", "education", "achievements", "contact"],
    palette: pal("monograph-paper", "Monograph Paper", "light", "#faf6ee", "#241f19", "#9c4a2f", "#2c2620"),
    font: font("fraunces"), radius: rad("sharp"),
    popularity: 3910, added: "2026-07-02", featured: true,
  },
  {
    id: "terminal-01", name: "Terminal 01", kicker: "Command-line portfolio",
    blurb: "A monospace terminal window where every section is a shell command.",
    description: "Terminal 01 renders your portfolio inside a terminal session: whoami, cat about.txt, ls skills/. It is unmistakably a developer's site and it stays readable — real hierarchy, real spacing, no gimmick fatigue. Best for backend, systems and open-source developers.",
    categories: ["Developer Portfolio", "Software Engineer"], styles: ["Dark", "Terminal", "Minimal"],
    hero: "terminal", nav: "none", projectStyle: "list", skillStyle: "chips", heading: "caps", density: "compact", slug: "~/portfolio",
    sections: ["projects", "about", "experience", "skills", "education", "certifications", "contact"],
    palette: pal("terminal-green", "Terminal Green", "dark", "#08100a", "#d9f2dd", "#57e089", "#0f1a12"),
    font: font("mono"), radius: rad("sharp"),
    popularity: 5240, added: "2026-09-21", featured: true,
  },
  {
    id: "prism", name: "Prism", kicker: "Creative mosaic",
    blurb: "A mosaic hero of coloured tiles and a floating pill navigation.",
    description: "Prism opens with a six-tile mosaic — name, portrait, a statement tile, counts, latest work and links — in a violet-and-lime palette. A floating pill nav keeps the page feeling like an app. Made for creative technologists and product designers who want personality first.",
    categories: ["Creative Portfolio", "UI/UX Designer"], styles: ["Dark", "Bold", "Playful"],
    hero: "mosaic", nav: "floating", projectStyle: "mosaic", skillStyle: "chips", heading: "caps", density: "regular",
    sections: ["projects", "about", "skills", "experience", "contact"],
    palette: pal("prism-violet", "Prism Violet", "dark", "#0b0817", "#f0ebff", "#b98cff", "#171029"),
    font: font("manrope"), radius: rad("round"),
    popularity: 4410, added: "2026-10-03", featured: true,
  },
  {
    id: "ledger", name: "Ledger", kicker: "Professional résumé",
    blurb: "A structured résumé layout: header band, fact cards and a clean sidebar-free flow.",
    description: "Ledger is the safe, senior choice: a header band with contact details on the right, four fact cards summarising your career, then sections in strict order. Navy and brass, DM Sans throughout, generous but never wasteful. Built for analysts, managers and consultants.",
    categories: ["Professional Portfolio", "Data Scientist"], styles: ["Light", "Corporate", "Minimal"],
    hero: "resume", nav: "top", projectStyle: "list", skillStyle: "bars", heading: "caps", density: "regular",
    sections: ["experience", "projects", "skills", "education", "certifications", "achievements", "contact"],
    palette: pal("ledger-navy", "Ledger Navy", "light", "#ffffff", "#1b2433", "#b3832f", "#13294b"),
    font: font("sans"), radius: rad("sharp"),
    popularity: 5120, added: "2026-06-18", featured: true,
  },
  {
    id: "studio-grid", name: "Studio Grid", kicker: "Designer studio",
    blurb: "A light, grid-driven studio page with a right-hand section index.",
    description: "Studio Grid is built on a 12-column grid with visible hairlines, a coral accent and a sticky section index on the right. Project cards sit in a two-up grid with generous image wells. A studio-like presentation for UI/UX and brand designers.",
    categories: ["UI/UX Designer", "Creative Portfolio"], styles: ["Light", "Minimal", "Editorial"],
    hero: "mosaic", nav: "side", projectStyle: "grid", skillStyle: "chips", heading: "caps", density: "spacious",
    sections: ["projects", "about", "skills", "experience", "certifications", "contact"],
    palette: pal("studio-white", "Studio White", "light", "#fbfaf8", "#17161a", "#e2553c", "#211f24"),
    font: font("grotesk"), radius: rad("soft"),
    popularity: 3620, added: "2026-09-08", featured: false,
  },
  {
    id: "cobalt", name: "Cobalt", kicker: "Engineer, centered",
    blurb: "A centred hero with a blue field, pill links and a project grid.",
    description: "Cobalt puts your name front and centre on a deep blue field, with an availability badge, pill links and a short scroll hint. Below, projects are a three-up grid and skills are compact bars. Clean, confident and very easy to fill in.",
    categories: ["Software Engineer", "Developer Portfolio"], styles: ["Dark", "Minimal"],
    hero: "centered", nav: "top", projectStyle: "grid", skillStyle: "bars", heading: "plain", density: "regular",
    sections: ["about", "projects", "skills", "experience", "education", "contact"],
    palette: pal("cobalt-blue", "Cobalt Blue", "dark", "#081124", "#e7eeff", "#5b8cff", "#101c36"),
    font: font("manrope"), radius: rad("pill"),
    popularity: 4490, added: "2026-08-30", featured: false,
  },
  {
    id: "paper-trail", name: "Paper Trail", kicker: "Student portfolio",
    blurb: "Cream paper, serif headings and a left-hand section index.",
    description: "Paper Trail feels like a well-kept notebook: cream canvas, brown ink, serif headings and a numbered index pinned to the left. Education and certifications sit near the top, which suits students and early-career applicants showing coursework and awards.",
    categories: ["Student Portfolio", "Professional Portfolio"], styles: ["Light", "Warm", "Editorial"],
    hero: "editorial", nav: "side", projectStyle: "list", skillStyle: "columns", heading: "plain", density: "regular", aboutLayout: "columns",
    sections: ["education", "projects", "skills", "experience", "certifications", "achievements", "contact"],
    palette: pal("paper-cream", "Paper Cream", "light", "#f7f1e3", "#2a2418", "#8a5a33", "#33291d"),
    font: font("serif"), radius: rad("sharp"),
    popularity: 2980, added: "2026-10-19", featured: false,
  },
  {
    id: "signal", name: "Signal", kicker: "Freelance studio",
    blurb: "Poster-scale type, an outline surname and a scrolling skills ticker.",
    description: "Signal is a statement: your name at poster scale, the surname outlined, an electric yellow accent and a marquee of skills running under the fold. Freelancers and independent designers use it to look bookable in three seconds.",
    categories: ["Freelancer Portfolio", "Creative Portfolio"], styles: ["Dark", "Bold"],
    hero: "poster", nav: "floating", projectStyle: "list", skillStyle: "chips", heading: "caps", density: "compact",
    sections: ["projects", "about", "skills", "experience", "contact"],
    palette: pal("signal-yellow", "Signal Yellow", "dark", "#0c0c0c", "#f4f4f0", "#f2e63f", "#181818"),
    font: font("display"), radius: rad("sharp"),
    popularity: 4710, added: "2026-09-27", featured: false,
  },
  {
    id: "lumen", name: "Lumen", kicker: "Product designer",
    blurb: "A light lilac split hero with soft cards and a floating nav.",
    description: "Lumen is soft-spoken but distinctive: a lilac-tinted canvas, a split hero with a portrait card, soft rounded project cards and a floating nav. Aimed at product designers and design engineers who want polish without darkness.",
    categories: ["UI/UX Designer", "Freelancer Portfolio"], styles: ["Light", "Minimal", "Glassy"],
    hero: "split", nav: "floating", projectStyle: "grid", skillStyle: "chips", heading: "plain", density: "spacious",
    sections: ["about", "projects", "skills", "experience", "education", "contact"],
    palette: pal("lumen-lilac", "Lumen Lilac", "light", "#f7f3ff", "#241b38", "#6f4bd8", "#2e2347"),
    font: font("sans"), radius: rad("round"),
    popularity: 3340, added: "2026-11-02", featured: false,
  },
  {
    id: "dataframe", name: "Dataframe", kicker: "Data scientist",
    blurb: "A teal terminal hero with a side index and dense, scannable sections.",
    description: "Dataframe treats your portfolio like a well-documented repository: a terminal hero for the summary, a side index for navigation and dense tables for experience and projects. Mono headings, teal accent, compact rhythm — for data scientists and ML engineers.",
    categories: ["Data Scientist", "Developer Portfolio"], styles: ["Dark", "Terminal"],
    hero: "terminal", nav: "side", projectStyle: "grid", skillStyle: "bars", heading: "caps", density: "compact", slug: "~/data",
    sections: ["about", "skills", "projects", "experience", "education", "certifications", "contact"],
    palette: pal("dataframe-teal", "Dataframe Teal", "dark", "#06121a", "#dff3f7", "#3fd0c9", "#0d1f2b"),
    font: font("code"), radius: rad("sharp"),
    popularity: 3870, added: "2026-10-11", featured: false,
  },
  {
    id: "frame", name: "Frame", kicker: "Photography portfolio",
    blurb: "A gallery-first page: full-bleed mosaic projects and minimal chrome.",
    description: "Frame gets out of the way. Navigation is a single corner mark, the hero is a centred plate, and projects render as a mosaic of large visual tiles. Charcoal on off-white with almost no accent colour. For photographers and visual artists.",
    categories: ["Photography Portfolio", "Creative Portfolio", "Minimalist Portfolio"], styles: ["Light", "Minimal"],
    hero: "centered", nav: "none", projectStyle: "mosaic", skillStyle: "chips", heading: "plain", density: "spacious",
    sections: ["projects", "about", "experience", "contact"],
    palette: pal("frame-stone", "Frame Stone", "light", "#f4f3f1", "#141414", "#8c8c86", "#1d1d1d"),
    font: font("grotesk"), radius: rad("sharp"),
    popularity: 2760, added: "2026-11-08", featured: false,
  },
  {
    id: "harbor", name: "Harbor", kicker: "Corporate professional",
    blurb: "A seafoam résumé page with a fixed rail and structured fact cards.",
    description: "Harbor is calm and corporate without being beige: a seafoam canvas, deep green ink, serif headings and a left rail that keeps contact details visible. Fact cards summarise your career at a glance, and sections stay in strict order.",
    categories: ["Professional Portfolio", "Freelancer Portfolio"], styles: ["Light", "Corporate"],
    hero: "resume", nav: "rail", projectStyle: "list", skillStyle: "bars", heading: "num", density: "regular",
    sections: ["experience", "projects", "skills", "education", "certifications", "contact"],
    palette: pal("harbor-seafoam", "Harbor Seafoam", "light", "#f0f7f5", "#17312c", "#1f7f70", "#1b3a34"),
    font: font("serif"), radius: rad("soft"),
    popularity: 3110, added: "2026-07-25", featured: false,
  },
  {
    id: "neon-ledger", name: "Neon Ledger", kicker: "Creative timeline",
    blurb: "A rose-tinted timeline hero with a top bar and card grid work section.",
    description: "Neon Ledger tells your story as a timeline: a sticky identity block beside a vertical track of roles, followed by a card grid of projects. Rose and near-black, display serif headings, pill accents. A strong fit for creatives with a winding career.",
    categories: ["Creative Portfolio", "Freelancer Portfolio"], styles: ["Dark", "Bold"],
    hero: "timeline", nav: "top", projectStyle: "grid", skillStyle: "chips", heading: "plain", density: "regular",
    sections: ["projects", "skills", "about", "education", "certifications", "contact"],
    palette: pal("neon-rose", "Neon Rose", "dark", "#140a10", "#fbe8f0", "#ff7aa8", "#21101a"),
    font: font("display"), radius: rad("pill"),
    popularity: 4050, added: "2026-10-27", featured: false,
  },
  {
    id: "quill", name: "Quill", kicker: "Writer's portfolio",
    blurb: "Warm cream, Fraunces headings and a quiet corner-mark navigation.",
    description: "Quill is for people whose work is words. Warm cream paper, Fraunces headings, a narrow measure for long paragraphs and a project list that reads like a table of contents. No nav bar — just a mark in the corner and a closing contact block.",
    categories: ["Student Portfolio", "Creative Portfolio", "Minimalist Portfolio"], styles: ["Light", "Warm", "Editorial"],
    hero: "editorial", nav: "none", projectStyle: "list", skillStyle: "columns", heading: "plain", density: "spacious", aboutLayout: "columns",
    sections: ["about", "projects", "experience", "education", "achievements", "contact"],
    palette: pal("quill-ochre", "Quill Ochre", "light", "#fbf5e6", "#2b2214", "#a8691f", "#342816"),
    font: font("fraunces"), radius: rad("sharp"),
    popularity: 2430, added: "2026-11-14", featured: false,
  },
  {
    id: "circuit", name: "Circuit", kicker: "Software engineer",
    blurb: "A cyan split hero with monospace accents and a compact project list.",
    description: "Circuit is a modern engineering portfolio: cyan on near-black, a split hero with a portrait card, monospace metadata and a compact list of projects with tech tags. Sections are ordered for recruiters — work, then experience, then skills.",
    categories: ["Software Engineer", "Developer Portfolio"], styles: ["Dark", "Terminal"],
    hero: "split", nav: "top", projectStyle: "list", skillStyle: "chips", heading: "caps", density: "regular",
    sections: ["projects", "experience", "skills", "about", "education", "certifications", "contact"],
    palette: pal("circuit-cyan", "Circuit Cyan", "dark", "#071014", "#e3f6fb", "#4fd6ee", "#0d1c22"),
    font: font("code"), radius: rad("soft"),
    popularity: 4260, added: "2026-08-05", featured: false,
  },
  {
    id: "atelier", name: "Atelier", kicker: "Studio, poster scale",
    blurb: "Terracotta and sand, poster type and a mosaic of visual projects.",
    description: "Atelier is warm and gallery-like: sand canvas, terracotta accent, poster-scale name and a mosaic of project plates. A rail keeps the section list visible, and skills sit as simple chips. For photographers, art directors and studios.",
    categories: ["Photography Portfolio", "Creative Portfolio"], styles: ["Light", "Warm", "Bold"],
    hero: "poster", nav: "rail", projectStyle: "mosaic", skillStyle: "chips", heading: "caps", density: "compact",
    sections: ["projects", "about", "skills", "experience", "contact"],
    palette: pal("atelier-clay", "Atelier Clay", "light", "#f6efe4", "#2a2018", "#b55a35", "#33261c"),
    font: font("display"), radius: rad("sharp"),
    popularity: 2890, added: "2026-09-15", featured: false,
  },
  {
    id: "northwind", name: "Northwind", kicker: "Freelance, centred",
    blurb: "A centred sky-blue hero, clean bars and a list-first layout.",
    description: "Northwind is the friendly freelancer template: a centred hero on pale blue, a short availability badge, bars for skills and a straightforward list of projects and roles. Light, legible and quick to scan on a phone.",
    categories: ["Freelancer Portfolio", "Professional Portfolio"], styles: ["Light", "Minimal"],
    hero: "centered", nav: "top", projectStyle: "list", skillStyle: "bars", heading: "plain", density: "regular",
    sections: ["about", "projects", "skills", "experience", "education", "certifications", "contact"],
    palette: pal("northwind-sky", "Northwind Sky", "light", "#f4f8fc", "#152538", "#2f6fb5", "#1a2f47"),
    font: font("sans"), radius: rad("soft"),
    popularity: 3520, added: "2026-11-20", featured: false,
  },
  {
    id: "aperture", name: "Aperture", kicker: "Photography portfolio",
    blurb: "A full-width name over a contact sheet of three tall project plates.",
    description: "Aperture is built for image-makers: a huge uppercase name, a strip of three tall plates standing in for your strongest series, and a short statement with a commission link. Work follows as a mosaic, then about and contact. Near-black canvas, warm amber highlight, sharp frames.",
    categories: ["Photography Portfolio", "Creative Portfolio", "Freelancer Portfolio"], styles: ["Dark", "Bold", "Minimal"],
    hero: "gallery", nav: "top", projectStyle: "mosaic", skillStyle: "chips", heading: "caps", density: "regular",
    sections: ["projects", "about", "skills", "experience", "contact"],
    palette: pal("aperture-amber", "Aperture Amber", "dark", "#0a0908", "#f3ede2", "#e0a03c", "#171412"),
    font: font("grotesk"), radius: rad("sharp"),
    popularity: 2130, added: "2026-11-26", featured: true,
  },
  {
    id: "index", name: "Index", kicker: "Contents-page portfolio",
    blurb: "A typographic contents page — your sections as a numbered index.",
    description: "Index turns the hero into a table of contents: name and standfirst at the top, then every section listed as a numbered row with item counts and hover arrows. A side index follows you down the page. Off-white canvas, deep green accent and Fraunces headings. Ideal for researchers, consultants and writers who want structure up front.",
    categories: ["Professional Portfolio", "Minimalist Portfolio", "Student Portfolio"], styles: ["Light", "Editorial", "Minimal"],
    hero: "index", nav: "side", projectStyle: "list", skillStyle: "columns", heading: "plain", density: "spacious", aboutLayout: "columns",
    sections: ["about", "experience", "projects", "education", "skills", "certifications", "achievements", "contact"],
    palette: pal("index-forest", "Index Forest", "light", "#f8f7f2", "#1d2420", "#2f6b4f", "#222a25"),
    font: font("fraunces"), radius: rad("sharp"),
    popularity: 2480, added: "2026-11-27", featured: true,
  },
];

const FAV_KEY = "portfolify.favourites.v1";
const USES_KEY = "portfolify.template-uses.v1";

function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore quota errors */ }
}

export const TEMPLATES = RAW.map((raw) => {
  const theme = registerTheme({
    id: `tpl-${raw.id}`,
    name: raw.name,
    tagline: raw.blurb,
    description: raw.description,
    best: raw.kicker,
    mode: raw.palette.mode,
    tags: [...raw.styles, ...raw.categories],
    swatches: [raw.palette.bg, raw.palette.accent, raw.palette.ink, mix(raw.palette.bg, raw.palette.ink, 0.18)],
    headingFont: raw.font.label,
    accent: raw.palette.accent,
    layout: "template",
    templateId: raw.id,
    palette: raw.palette,
    font: raw.font,
    radius: raw.radius,
    signature: false,
    template: true,
  });
  return { ...raw, themeId: theme.id, theme };
});

const RUNTIME = new Map();
export function registerRuntimeTemplate(template) {
  if (!template?.id) return;
  RUNTIME.set(template.id, template);
}
export const templateById = (id) =>
  TEMPLATES.find((t) => t.id === id || t.themeId === id) || RUNTIME.get(id) || RUNTIME.get(`tpl-${id}`) || null;

/* ---------- favourites ---------- */
const favListeners = new Set();
let favourites = new Set(readJson(FAV_KEY, []));

export function getFavourites() { return [...favourites]; }
export function isFavourite(id) { return favourites.has(id); }
export function toggleFavourite(id) {
  if (favourites.has(id)) favourites.delete(id);
  else favourites.add(id);
  writeJson(FAV_KEY, [...favourites]);
  favListeners.forEach((fn) => fn([...favourites]));
  return favourites.has(id);
}
export function useFavourites() {
  const [v, setV] = useState(getFavourites());
  useEffect(() => {
    favListeners.add(setV);
    return () => favListeners.delete(setV);
  }, []);
  return v;
}

/* ---------- usage counts (popularity is seeded, real uses are added on top) ---------- */
let uses = readJson(USES_KEY, {});
export function recordUse(id) {
  uses = { ...uses, [id]: (uses[id] || 0) + 1 };
  writeJson(USES_KEY, uses);
}
export function popularityOf(t) {
  return t.popularity + (uses[t.id] || 0) * 25;
}

export const SORTS = [
  { id: "featured", label: "Featured" },
  { id: "popular", label: "Most popular" },
  { id: "newest", label: "Newest" },
  { id: "name", label: "A–Z" },
];
