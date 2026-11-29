/* Normalise a stored reference blueprint into renderer tokens.
 *
 * New blueprints carry a complete `tokens` object. Older portfolios (and
 * hand-built regression fixtures) only have the top-level colour, typography
 * and layout summary. They must still render as reference designs, never as a
 * generic template, so this adapter fills the gaps from that summary.
 */
/* Section headings measured on the reference ("Bio", "Notes", "Selected work").
   Only short, human labels are kept; generic words fall back to the app label. */
const GENERIC_LABELS = /^(intro|content|section|main|home|top|header|hero)$/i;
/* A measured heading only replaces our label when it names the same thing.
   A reference section mapped to "experience" whose heading says "Browse by
   category" must keep "Experience", or the page reads as nonsense. */
const LABEL_MATCH = {
  about: /^(about|bio|biography|profile|me|who i am|introduction)$/i,
  projects: /^(projects?|work|selected work|portfolio|case stud(y|ies)|things i('|’)ve (built|made)|lab)$/i,
  experience: /^(experience|work experience|employment|career|work history|roles|where i('|’)ve worked)$/i,
  skills: /^(skills|tools|stack|tech|technologies|expertise|capabilities)$/i,
  education: /^(education|studies|academics)$/i,
  certifications: /^(certifications?|certificates?|credentials)$/i,
  achievements: /^(awards?|achievements?|honors?|honours?)$/i,
  publications: /^(publications?|writing|articles|posts|blog|notes)$/i,
  research: /^(research|papers?)$/i,
  leadership: /^(leadership|community)$/i,
  extracurricular: /^(activities|extracurricular|volunteering)$/i,
  contact: /^(contact|get in touch|say hello|connect)$/i,
};
function sectionLabels(bp) {
  const out = {};
  for (const sec of bp?.sections || []) {
    const label = String(sec?.label || "").trim();
    const rule = LABEL_MATCH[sec?.type];
    if (!rule || !label || label.length > 28 || GENERIC_LABELS.test(label)) continue;
    if (rule.test(label)) out[sec.type] = label;
  }
  return out;
}

/* Text must stay readable even when the reference's sampled ink is a tint of
   its background (or the sampler picked a light accent as ink). */
function rgb(value) {
  const m = String(value || "").match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance([r, g, b]) {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function readableInk(bg, ink) {
  const b = rgb(bg);
  const i = rgb(ink);
  if (!b || !i || contrastRatio(b, i) >= 4.5) return ink;
  return luminance(b) > 0.45 ? "#141413" : "#f6f5f1";
}

/* The page palette is authoritative. A global background-layer colour can be
   a dominant gradient stop or translucent overlay and must not replace the
   actual measured page background. */
export function referenceBackgroundColor(tokens) {
  return tokens?.colors?.bg || tokens?.backgrounds?.global?.color || "#faf7f0";
}

/* A reference whose top of page is just a wordmark (nav style none, no
   kicker, no media, a short intro band) should not get a full hero: the
   generated page opens with the name alone, exactly like the reference. */
function wordmarkHero(hero, nav) {
  if (!hero || hero.composition === "minimal") return hero;
  const noNav = !nav || nav.style === "none";
  const short = !hero.height || Number(hero.height) <= 280;
  if (noNav && short && !hero.has_media && !hero.kicker && hero.composition === "editorial") {
    return { ...hero, composition: "wordmark" };
  }
  return hero;
}

/* Vertical rhythm: the analyser reports the rendered height of every section.
   A reference whose sections are ~300px tall should not inherit Portfolify's
   airy 90px section padding; match the measured density instead. */
function measuredDensity(bp) {
  const heights = (bp?.sections || [])
    .map((sec) => Number(sec?.height) || 0)
    .filter((h) => h >= 80)
    .sort((a, b) => a - b);
  if (!heights.length) return "";
  const median = heights[Math.floor(heights.length / 2)];
  if (median <= 520) return "compact";
  if (median >= 1000) return "spacious";
  return "";
}

/* Blueprints use "nav"; older saved drafts used "navigation". */
function navTokens(bp, recipe) {
  const nav = bp?.nav || bp?.navigation || {};
  return {
    style: recipe?.nav || nav.style || "top",
    sticky: !!nav.sticky,
    uppercase: !!nav.uppercase,
    items: nav.items || nav.count || 0,
  };
}
export function tokensForBlueprint(bp) {
  const recipe = bp?.recipe || {};
  const t = bp?.tokens || recipe.tokens || null;
  if (t?.colors && t?.typography) {
    const measuredTypography = bp?.typography || {};
    return {
      ...t,
      colors: {
        ...t.colors,
        ink: readableInk(t.colors.bg || t.backgrounds?.global?.color, t.colors.ink),
        background_css: t.colors.background_css || t.backgrounds?.global?.css || "",
        background_type: t.colors.background_type || t.backgrounds?.global?.type || "solid",
      },
      backgrounds: t.backgrounds || bp?.backgrounds || null,
      typography: {
        ...measuredTypography,
        ...t.typography,
        heading_family: t.typography.heading_family || measuredTypography.heading_family || recipe.fontFamily || "",
        body_family: t.typography.body_family || measuredTypography.body_family || recipe.bodyFamily || measuredTypography.heading_family || "",
        character: t.typography.character || measuredTypography.character || "sans",
        evidence: t.typography.evidence || measuredTypography.evidence || null,
      },
      layout: {
        ...(t.layout || {}),
        section_labels: t.layout?.section_labels || sectionLabels(bp),
        hero_detail: wordmarkHero(t.layout?.hero_detail || {
          composition: recipe.hero || t.layout?.hero || "editorial",
          align: bp?.layout?.alignment || "left",
          columns: t.layout?.columns || 1,
        }, t.nav || {}),
        section_design: t.layout?.section_design || {},
      },
      nav: t.nav || navTokens(bp, recipe),
      components: t.components || {},
      spacing: {
        ...(t.spacing || { density: recipe.density || bp?.spacing?.density || "regular" }),
        density: measuredDensity(bp) || t.spacing?.density || recipe.density || bp?.spacing?.density || "regular",
      },
    };
  }
  const c = bp?.colors || recipe.palette || {};
  const ty = bp?.typography || {};
  const lay = bp?.layout || {};
  const comps = bp?.components || {};
  const hero = recipe.hero || (lay.system === "split-hero" ? "split" : lay.system === "centred" ? "centered" : ty.character === "serif" ? "editorial" : "editorial");
  const radius = comps.cards?.radius || recipe.radius || "soft";
  const radiusPx = radius === "pill" ? 999 : radius === "soft" ? 12 : 0;
  return {
    colors: {
      bg: c.background || c.bg || "#faf7f0",
      ink: readableInk(c.background || c.bg, c.ink || "#1f1f1d"),
      accent: c.accent || "#9c4a2f",
      surface: c.surface || c.strong || "#ffffff",
      muted: "color-mix(in srgb, var(--rp-ink) 58%, transparent)",
      gradient: c.gradient && typeof c.gradient === "object" ? c.gradient : { enabled: false },
      background_css: bp?.backgrounds?.global?.css || "",
      background_type: bp?.backgrounds?.global?.type || "solid",
      mode: c.dark ? "dark" : "light",
    },
    backgrounds: bp?.backgrounds || null,
    typography: {
      heading_family: ty.heading_family || recipe.fontFamily || "",
      body_family: ty.body_family || recipe.bodyFamily || ty.heading_family || recipe.fontFamily || "",
      character: ty.character || "sans",
      heading_size: ty.heading_size || null,
      h2_size: ty.h2_size || null,
      body_size: ty.body_size || null,
      weight: ty.weight || null,
      h2_weight: ty.h2_weight || null,
      line_height: ty.line_height || null,
      body_line_height: ty.body_line_height || null,
      tracking: ty.letter_spacing || ty.tracking || null,
      h2_tracking: ty.h2_tracking || null,
      uppercase: !!ty.uppercase,
      h2_uppercase: !!ty.h2_uppercase,
    },
    shape: { radius_px: radiusPx, radius, shadow: !!comps.cards?.shadow, border: comps.cards?.border !== false },
    layout: {
      container: lay.container || 1180,
      columns: lay.columns || 1,
      hero: lay.system || hero,
      section_labels: sectionLabels(bp),
      hero_detail: wordmarkHero({
        ...(lay.hero_detail || {}),
        composition: lay.hero_detail?.composition || hero,
        align: lay.hero_detail?.align || lay.alignment || "left",
        columns: lay.columns || 1,
        media_side: lay.hero_media === "right" ? "right" : "none",
        min_height: null,
      }, navTokens(bp, recipe)),
      section_design: {},
      timeline: !!comps.timeline,
    },
    spacing: { density: measuredDensity(bp) || bp?.spacing?.density || recipe.density || "regular", section_padding: bp?.spacing?.section_padding || null, gap: bp?.spacing?.gap || null },
    nav: navTokens(bp, recipe),
    components: {
      button_radius: comps.buttons?.radius === "pill" ? 999 : comps.buttons?.radius === "soft" ? 10 : 0,
      card_radius: radius,
      card_radius_px: radiusPx,
      card_shadow: !!comps.cards?.shadow,
      card_border: comps.cards?.border !== false,
      project_cards: !!comps.project_cards,
      timeline: !!comps.timeline,
      badges: !!comps.badges,
    },
    motion: { enabled: false, kind: "none" },
    media: { images: 0, image_heavy: false, treatment: "none" },
  };
}
