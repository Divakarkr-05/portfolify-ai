/* Normalise a stored reference blueprint into renderer tokens.
 *
 * New blueprints carry a complete `tokens` object. Older portfolios (and
 * hand-built regression fixtures) only have the top-level colour, typography
 * and layout summary. They must still render as reference designs, never as a
 * generic template, so this adapter fills the gaps from that summary.
 */
export function tokensForBlueprint(bp) {
  const recipe = bp?.recipe || {};
  const t = bp?.tokens || recipe.tokens || null;
  if (t?.colors && t?.typography) {
    return {
      ...t,
      colors: {
        ...t.colors,
        background_css: t.colors.background_css || t.backgrounds?.global?.css || "",
        background_type: t.colors.background_type || t.backgrounds?.global?.type || "solid",
      },
      backgrounds: t.backgrounds || bp?.backgrounds || null,
      layout: {
        ...(t.layout || {}),
        hero_detail: t.layout?.hero_detail || {
          composition: recipe.hero || t.layout?.hero || "editorial",
          align: bp?.layout?.alignment || "left",
          columns: t.layout?.columns || 1,
        },
        section_design: t.layout?.section_design || {},
      },
      nav: t.nav || { style: recipe.nav || bp?.navigation?.style || "top" },
      components: t.components || {},
      spacing: t.spacing || { density: recipe.density || bp?.spacing?.density || "regular" },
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
      ink: c.ink || "#1f1f1d",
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
      hero_detail: {
        composition: hero,
        align: lay.alignment || "left",
        columns: lay.columns || 1,
        media_side: lay.hero_media === "right" ? "right" : "none",
        min_height: null,
      },
      section_design: {},
      timeline: !!comps.timeline,
    },
    spacing: { density: bp?.spacing?.density || recipe.density || "regular", section_padding: bp?.spacing?.section_padding || null, gap: bp?.spacing?.gap || null },
    nav: { style: recipe.nav || bp?.navigation?.style || "top", sticky: !!bp?.navigation?.sticky, uppercase: false, items: bp?.navigation?.count || 0 },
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
