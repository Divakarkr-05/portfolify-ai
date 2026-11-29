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

export function validateReferencePortfolio(p) {
  const bp = p?.blueprint;
  const checks = [];
  const add = (id, label, ok, detail = "") => checks.push({ id, label, ok: !!ok, detail });

  if (!bp?.recipe) {
    add("blueprint", "Reference blueprint is attached", false, "No analysed blueprint was found.");
    return { passed: false, checks, score: 0, failures: checks.filter((c) => !c.ok) };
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
  return {
    passed: failures.length === 0,
    checks,
    score: Math.round(((checks.length - failures.length) / checks.length) * 100),
    failures,
  };
}
