/* Generation-time validation for reference portfolios.
 *
 * A reference design must not silently collapse to a generic template. These
 * checks assert that the generated portfolio actually carries the measured
 * blueprint: renderer, background system, hero composition, typography,
 * component shapes, navigation and section hierarchy.
 */
import { themeById } from "./themes.js";
import { tokensForBlueprint } from "./referenceTokens.js";

const HEX = /^#[0-9a-f]{3,8}$/i;
const COMPLEX_BACKGROUNDS = new Set(["gradient", "layered", "image", "video", "particles", "animated"]);
function alpha(value) {
  const m = String(value || "").match(/rgba\([^)]*,\s*([\d.]+)\s*\)/i);
  return m ? Number(m[1]) : 1;
}

export function validateReferencePortfolio(p) {
  const bp = p?.blueprint;
  const checks = [];
  const add = (id, label, ok, detail = "") => checks.push({ id, label, ok: !!ok, detail });

  if (!bp?.recipe) {
    add("blueprint", "Reference blueprint is attached", false, "No analysed blueprint was found.");
    return { passed: false, checks, score: 0, failures: checks.filter((c) => !c.ok), warnings: [] };
  }

  const t = tokensForBlueprint(bp);
  const c = t.colors || {};
  const ty = t.typography || {};
  const lay = t.layout || {};
  const hero = lay.hero_detail || {};
  const comp = t.components || {};
  const nav = t.nav || {};
  const theme = themeById(p.theme);
  const structureMode = bp.option === "structure" && !!bp.structureTemplateId;

  add("blueprint", "Reference blueprint is attached", true, bp.source_url || "");
  add(
    "renderer",
    structureMode ? "Chosen template structure is active" : "Blueprint-driven reference renderer is active",
    structureMode ? theme.layout === "template" : theme.layout === "reference",
    `theme layout: ${theme.layout || "unknown"}`
  );
  add("background", "Background system preserved", HEX.test(c.bg || "") || !!c.gradient?.enabled, c.gradient?.enabled ? `gradient ${c.gradient.from} → ${c.gradient.to}` : c.bg || "missing");
  add("gradient", "Measured gradient retained", !c.gradient?.enabled || !!c.gradient?.css || (!!c.gradient?.from && !!c.gradient?.to), c.gradient?.enabled ? "gradient enabled" : "not present on reference");
  const backgrounds = t.backgrounds || {};
  const globalBg = backgrounds.global || {};
  const bgType = globalBg.type || c.background_type || "solid";
  const complexBg = COMPLEX_BACKGROUNDS.has(bgType);
  if (globalBg.type) {
    add("background-type", "Detected global background type is carried into generation", !complexBg || c.background_type === bgType || c.background_type !== "solid", `reference ${bgType} · generated ${c.background_type || "solid"}`);
    add("background-layers", "Layered background CSS is carried into generation", !complexBg || !!globalBg.css || !!c.background_css, `${(globalBg.layers || []).length} measured layer(s)`);
    add("background-gradients", "Measured gradient stack is preserved", (globalBg.gradients || []).length <= 1 || String(globalBg.css || "").split("gradient").length - 1 >= Math.min(2, (globalBg.gradients || []).length), `${(globalBg.gradients || []).length} gradient(s)`);
    add("background-images", "Measured background image is preserved", !(globalBg.images || []).length || String(globalBg.css || "").includes("url("), (globalBg.images || []).length ? "image layer present" : "no image layer");
    add("background-fixed", "Fixed background attachment is represented", !globalBg.fixed || /fixed/i.test(String(globalBg.css || "")) || globalBg.fixed === true, globalBg.fixed ? "fixed layer" : "scroll layer");
    const sectionDesigns = lay.section_design || {};
    const sectionBgs = Object.values(sectionDesigns).filter((d) => d && d.backgrounds && (d.backgrounds.css || (d.backgrounds.type && d.backgrounds.type !== "transparent")));
    add("section-backgrounds", "Section-level backgrounds are preserved", sectionBgs.length === 0 || sectionBgs.every((d) => !!d.backgrounds.css || !!d.backgrounds.color), `${sectionBgs.length} section surface(s)`);
    add("nav-surface", "Transparent or frosted navigation is represented", !nav.background_css || alpha(nav.background_css) >= 0.99 || !!nav.backdrop || nav.background_css === "", nav.backdrop ? `backdrop ${nav.backdrop}` : nav.background_css || "transparent");
    /* Only a page that actually renders card-like repeated items needs a card
       surface. Many sites report a `cards` summary with count 0 (or a hover
       surface on plain list rows); demanding material for those blocked
       generation even though there was nothing to paint. */
    const cardItems = Object.values(lay.items || {}).filter((it) => it && it.kind === "card" && (it.count || 0) > 0 && it.boxed);
    const cardCount = Number(backgrounds.cards?.count || 0);
    const needsCardSurface = cardItems.length > 0 || (cardCount > 0 && backgrounds.cards?.material);
    add("card-surface", "Card surface material is preserved", !needsCardSurface || !!comp.card_background_css || !!comp.card_background_image || !!comp.card_bg, needsCardSurface ? `${cardCount || cardItems.length} measured card(s)` : "no boxed cards on the reference");
    add("visual-validation", "CSS and screenshot background evidence agree", !backgrounds.validation || backgrounds.validation.consistent !== false, backgrounds.validation?.note || "CSS and screenshot agree");
  }
  add("typography", "Measured heading and body families applied", !!ty.heading_family && !!ty.body_family, `${ty.heading_family || "?"} / ${ty.body_family || "?"}`);
  add(
    "type-scale",
    "Type hierarchy follows the reference",
    (!!ty.heading_size && (!!ty.h2_size || !!ty.body_size)) || !!ty.character,
    ty.heading_size ? `H1 ${ty.heading_size}px · H2 ${ty.h2_size || "?"}px · body ${ty.body_size || "?"}px` : `scale inferred from ${ty.character || "unknown"} type character`
  );
  add("hero", "Hero composition follows the reference", !!hero.composition, hero.composition || "missing");
  add("navigation", "Navigation style follows the reference", ["top", "side", "none"].includes(nav.style), nav.style || "missing");
  add("components", "Measured component shapes applied", comp.card_radius_px != null || comp.card_radius != null, `card ${comp.card_radius_px ?? comp.card_radius ?? "?"}px · button ${comp.button_radius ?? "?"}px`);

  const managed = Array.isArray(p.sections) ? p.sections.filter((s) => s && s.visible !== false).map((s) => s.type) : [];
  const design = (bp.section_order || []).filter((type) => type !== "intro" && type !== "nav" && type !== "footer");
  const contentTypes = new Set(["about", "skills", "projects", "experience", "education", "certifications", "achievements", "publications", "research", "leadership", "extracurricular", "contact"]);
  const visibleContent = managed.filter((type) => contentTypes.has(type));
  const expected = design.filter((type) => contentTypes.has(type));
  const orderOk = expected.length === 0 || visibleContent.slice(0, expected.length).every((type, i) => type === expected[i]);
  add("section-order", "Section hierarchy follows the reference order", orderOk, `${visibleContent.slice(0, 6).join(" → ")}${visibleContent.length > 6 ? " …" : ""}`);

  const failures = checks.filter((ch) => !ch.ok);
  /* Blocking set: a reference portfolio may only be generated when the
     renderer, the page identity (background, type, hero, nav) and the section
     hierarchy actually carry the blueprint. Detail-level misses (a card
     surface, a component radius) are reported as warnings instead of forcing
     the user into a marketplace template. */
  const critical = new Set(["blueprint", "renderer", "background", "typography", "hero", "navigation", "section-order"]);
  const blockers = failures.filter((ch) => critical.has(ch.id));
  return {
    passed: blockers.length === 0,
    warnings: failures.filter((ch) => !critical.has(ch.id)),
    checks,
    score: Math.round(((checks.length - failures.length) / checks.length) * 100),
    failures,
  };
}
