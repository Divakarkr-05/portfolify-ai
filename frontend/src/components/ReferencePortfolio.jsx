import { useEffect, useRef } from "preact/hooks";
import { Icon } from "./Icons.jsx";
import { ExtraList } from "./SectionExtras.jsx";
import { referenceBackgroundColor, tokensForBlueprint } from "../lib/referenceTokens.js";
import { ensureMeasuredFontLoaded } from "../lib/referenceDesign.js";

/* ============================================================
   REFERENCE PORTFOLIO
   Renders directly from a measured reference blueprint. Unlike
   TemplatePortfolio, nothing here is chosen from an archetype
   catalogue: the page-level background system, hero composition,
   typography, navigation, component shapes, section backgrounds
   and responsive rules all come from the blueprint tokens.
   ============================================================ */

const has = {
  about: (p) => !!(p.profile?.about || p.profile?.intro),
  skills: (p) => (p.skills || []).length > 0,
  projects: (p) => (p.projects || []).length > 0,
  experience: (p) => (p.experience || []).length > 0,
  education: (p) => (p.education || []).length > 0,
  certifications: (p) => (p.certifications || []).length > 0,
  achievements: (p) => (p.achievements || []).length > 0,
  publications: (p) => (p.publications || []).length > 0,
  research: (p) => (p.research || []).length > 0,
  leadership: (p) => (p.leadership || []).length > 0,
  extracurricular: (p) => (p.extracurricular || []).length > 0,
  contact: (p) => !!(p.profile?.email || p.profile?.phone || p.profile?.location || (p.profile?.links || []).length),
};

const nameOf = (p) => p.profile?.name || "Your Name";
const splitName = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return [parts[0] || "Your Name", ""];
  return [parts.slice(0, -1).join(" "), parts[parts.length - 1]];
};
const initialsOf = (p) => {
  const parts = nameOf(p).trim().split(/\s+/);
  return ((parts[0]?.[0] || "Y") + (parts[1]?.[0] || "")).toUpperCase();
};
const links = (profile) => (profile?.links || []).filter((l) => l.label);
const dateRange = (a, b) => [a, b].filter(Boolean).join(" — ");
const linkHref = (l) => (l.url || "").trim();

const LinkOut = ({ href, children, className = "" }) => {
  if (!href) return <span className={className}>{children}</span>;
  const safe = /^(https?:|mailto:|tel:)/i.test(href) ? href : `https://${href}`;
  return <a className={className} href={safe} target="_blank" rel="noopener noreferrer">{children}</a>;
};

const visibleSections = (p) =>
  (p.sections || []).filter((s) => s && s.visible !== false && s.type !== "about" && s.type !== "contact" && has[s.type]?.(p));

function navItems(p) {
  const managed = Array.isArray(p.sections) && p.sections.length > 0;
  const row = (type) => (p.sections || []).find((s) => s.type === type);
  const items = [{ id: "top", label: "Home" }];
  if (!managed || (row("about") && row("about").visible !== false)) items.push({ id: "about", label: "About" });
  visibleSections(p).filter((s) => s.type !== "contact").forEach((s) => items.push({ id: s.type, label: s.label || s.type }));
  if (!managed || (row("contact") && row("contact").visible !== false)) items.push({ id: "contact", label: "Contact" });
  return items;
}

const SYSTEM_STACKS = {
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'ui-serif, "Iowan Old Style", Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

/* The analyser reports "system sans|serif|mono" when the reference renders a
   platform font stack. Emit that stack instead of a fake family name. */
function readable(value, fallback) {
  const text = String(value || "").trim().replace(/^["']|["']$/g, "");
  const system = text.match(/^system(?:\s+(sans|serif|mono))?$/i);
  if (system) return SYSTEM_STACKS[(system[1] || "sans").toLowerCase()];
  return text ? `"${text}", ${fallback}` : fallback;
}

/* Reuse the reference's own fallback chain (minus hashed loader names,
   "Fallback" metric shims and emoji faces) so an unavailable licensed or
   local-only font degrades the way the reference itself degrades. */
function stackFallback(ev, fallback) {
  const raw = String(ev?.stack || "");
  if (!raw) return fallback;
  let parts = raw.split(",").map((x) => x.trim()).filter(Boolean);
  if (raw.length >= 300) parts = parts.slice(0, -1);
  const declared = String(ev.declared || "").toLowerCase();
  parts = parts.filter((x) => {
    const name = x.replace(/^["']|["']$/g, "");
    return name && !/^__|fallback|emoji|symbol/i.test(name) && name.toLowerCase() !== declared;
  });
  return parts.length ? parts.join(", ") : fallback;
}

/* Page-level background without pointer-driven layers: those are rendered by
   a separate layer whose position follows the cursor. */
// Measured nav padding with no horizontal inset means the inset lives on an
// inner container; keep the measured vertical rhythm and restore the gutter.
function navPadding(raw) {
  const fallback = "16px clamp(24px, 5vw, 72px)";
  const parts = String(raw || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  const [top, right = top, bottom = top, left = right] = parts;
  const horiz = Math.min(parseFloat(right) || 0, parseFloat(left) || 0);
  if (horiz >= 8) return parts.join(" ");
  const vert = Math.max(parseFloat(top) || 0, parseFloat(bottom) || 0);
  return `${vert >= 8 ? `${Math.min(vert, 48)}px` : "16px"} clamp(24px, 5vw, 72px)`;
}

function pointerLayers(globalBg) {
  return (globalBg?.layers || []).filter((l) => l && l.pointer && l.pointer_css);
}
function baseBackgroundCss(globalBg) {
  const pointers = pointerLayers(globalBg);
  if (!pointers.length) return globalBg?.css || "";
  const rest = (globalBg.layers || []).filter((l) => !(l.pointer && l.pointer_css) && l.image && l.image !== "none").map((l) => l.image);
  return rest.join(", ");
}

/* Heading treatment measured on the reference. Legacy blueprints (no
   measurement) keep the numbered/ruled default. */
function headMode(t) {
  const h = t.layout?.headings;
  if (!h || !h.measured) return { numbered: true, ruled: true, hidden: false };
  const total = Number(h.total) || 0;
  const visible = Number(h.visible) || 0;
  return { numbered: !!h.numbered, ruled: !!h.ruled, hidden: total >= 2 && visible < Math.ceil(total / 2) };
}

/* Repeated-item design (cards / rows) measured for a section. Falls back to
   the dominant repeated group on the page when that section had none. */
function itemsFor(p, t, type) {
  const d = sectionDesign(p.blueprint, type) || {};
  const all = t.layout?.items || {};
  if (d.items) return d.items;
  if (all[type]) return all[type];
  const groups = Object.values(all).filter(Boolean).sort((a, b) => (b.count || 0) - (a.count || 0));
  return groups[0] || null;
}
function itemClasses(it) {
  if (!it) return "";
  return [
    "rp-items",
    `rp-items-${it.kind === "row" ? "row" : "card"}`,
    it.hover_surface ? "rp-items-hover" : "",
    it.boxed ? "rp-items-boxed" : "",
    it.meta_column ? "rp-items-meta" : "",
    it.divider ? "rp-items-divided" : "",
    it.media && it.media_side && it.media_side !== "none" ? `rp-items-media-${it.media_side}` : "",
    (it.columns || 1) >= 2 ? "rp-items-grid" : "rp-items-stack",
  ].filter(Boolean).join(" ");
}
function itemStyle(it, count = 99) {
  if (!it) return undefined;
  const r = parseFloat(it.radius);
  return {
    "--rp-item-cols": String(Math.max(1, Math.min(4, it.columns || 1, count || 1))),
    ...(Number.isFinite(r) ? { "--rp-item-radius": `${Math.min(r, 32)}px` } : {}),
  };
}

function sectionDesign(bp, type) {
  const t = tokensForBlueprint(bp);
  return t.layout?.section_design?.[type] || null;
}

/* Build CSS variables straight from the measured tokens. */
function designVars(p) {
  const bp = p.blueprint || {};
  const t = tokensForBlueprint(bp);
  const c = t.colors || {};
  const ty = t.typography || {};
  const lay = t.layout || {};
  const sh = t.shape || {};
  const sp = t.spacing || {};
  const nv = t.nav || {};
  const comp = t.components || {};
  const hero = lay.hero_detail || {};
  const globalBg = t.backgrounds?.global || {};
  const bgLayers = globalBg.layers || [];
  const topLayer = bgLayers.find((l) => l.image) || bgLayers[0] || {};
  const gradient = c.gradient?.enabled ? (c.gradient.css || `linear-gradient(${Number(c.gradient.angle) || 135}deg, ${c.gradient.from}, ${c.gradient.to})`) : "";
  const backgroundCss = baseBackgroundCss(globalBg) || (pointerLayers(globalBg).length ? "" : c.background_css || gradient);
  const bodyFallback = "ui-sans-serif, system-ui, sans-serif";
  const headingFallback = ty.character === "serif" ? "Georgia, serif" : ty.character === "mono" ? "ui-monospace, monospace" : bodyFallback;
  const cardRadius = comp.card_radius_px ?? comp.card_radius ?? sh.radius_px;
  /* Same family for body and heading: degrade the body exactly like the
     heading (the reference's own stack, serif/mono character included). */
  const sameFamily = !ty.body_family || String(ty.body_family).toLowerCase() === String(ty.heading_family || "").toLowerCase();
  const bodyEv = ty.evidence?.body?.stack ? ty.evidence.body : sameFamily ? ty.evidence?.heading : ty.evidence?.body;
  const bodyStack = stackFallback(bodyEv, sameFamily ? headingFallback : bodyFallback);
  const vars = {
    "--rp-bg": c.bg || "#faf7f0",
    "--rp-ink": c.ink || "#1f1f1d",
    "--rp-accent": c.accent || "#9c4a2f",
    "--rp-surface": c.surface || "#ffffff",
    "--rp-muted": c.muted || "color-mix(in srgb, var(--rp-ink) 58%, transparent)",
    "--rp-heading": readable(ty.heading_family, stackFallback(ty.evidence?.heading, headingFallback)),
    "--rp-body": readable(ty.body_family || ty.heading_family, bodyStack),
    "--rp-h1": ty.heading_size ? `${ty.heading_size}px` : "72px",
    "--rp-h2": ty.h2_size ? `${ty.h2_size}px` : "40px",
    "--rp-body-size": ty.body_size ? `${ty.body_size}px` : "16px",
    "--rp-h1-weight": ty.weight || "700",
    "--rp-h2-weight": ty.h2_weight || ty.weight || "600",
    "--rp-tracking": ty.tracking && ty.tracking !== "normal" ? ty.tracking : "-0.02em",
    "--rp-h2-tracking": ty.h2_tracking && ty.h2_tracking !== "normal" ? ty.h2_tracking : "normal",
    "--rp-line": ty.line_height && ty.line_height !== "normal" ? ty.line_height : "1.05",
    "--rp-body-line": ty.body_line_height && ty.body_line_height !== "normal" ? ty.body_line_height : "1.65",
    "--rp-container": lay.container ? `${lay.container}px` : "1180px",
    "--rp-columns": String(Math.max(1, Math.min(4, lay.columns || 1))),
    /* Only override when the reference's padding was actually measured;
       otherwise the density class (compact/regular/spacious) decides. */
    ...(sp.section_padding ? { "--rp-section-pad": `${sp.section_padding}px` } : {}),
    "--rp-gap": sp.gap ? `${sp.gap}px` : "24px",
    "--rp-card-radius": cardRadius != null ? `${cardRadius}px` : "12px",
    "--rp-card-bg": comp.card_background_css || comp.card_background || "var(--rp-surface)",
    "--rp-card-bg-image": comp.card_background_image || "none",
    "--rp-card-backdrop": comp.card_backdrop && comp.card_backdrop !== "none" ? comp.card_backdrop : "none",
    "--rp-card-border": sh.border || comp.card_border ? "1px solid color-mix(in srgb, var(--rp-ink) 16%, transparent)" : "1px solid transparent",
    "--rp-card-shadow": sh.shadow || comp.card_shadow ? "0 24px 60px -36px rgba(0,0,0,0.55)" : "none",
    "--rp-card-pad": comp.card_padding || "22px 24px",
    "--rp-btn-radius": comp.button_radius != null ? `${comp.button_radius}px` : (cardRadius != null ? `${cardRadius}px` : "10px"),
    "--rp-btn-bg": comp.button_fill || "var(--rp-accent)",
    "--rp-btn-ink": comp.button_color || "var(--rp-bg)",
    "--rp-btn-border": comp.button_border ? "1px solid color-mix(in srgb, var(--rp-ink) 30%, transparent)" : "1px solid transparent",
    "--rp-nav-bg": nv.background_css || nv.background || "color-mix(in srgb, var(--rp-bg) 88%, transparent)",
    "--rp-nav-backdrop": nv.backdrop && nv.backdrop !== "none" ? nv.backdrop : "none",
    "--rp-nav-size": nv.font_size || "12px",
    "--rp-nav-weight": nv.weight || "500",
    "--rp-nav-radius": nv.floating ? (nv.radius || "999px") : "0px",
    "--rp-nav-max": nv.max_width ? (String(nv.max_width).endsWith("px") ? nv.max_width : `${nv.max_width}px`) : "1040px",
    "--rp-nav-pad": navPadding(nv.padding),
    "--rp-hero-min": hero.min_height ? `${hero.min_height}px` : "0px",
    "--rp-hero-bg": hero.background || "transparent",
    "--rp-hero-media": hero.media_side || "right",
    "--rp-radius-sm": cardRadius != null ? `${Math.max(0, Number(cardRadius) * 0.55)}px` : "6px",
    "--rp-bg-image": backgroundCss || "none",
    "--rp-bg-attachment": globalBg.fixed ? "fixed" : "scroll",
    "--rp-bg-size": topLayer.size && topLayer.size !== "auto" ? topLayer.size : backgroundCss ? "cover" : "auto",
    "--rp-bg-blend": topLayer.blend && topLayer.blend !== "normal" ? topLayer.blend : "normal",
    "--rp-bg-position": topLayer.position && topLayer.position !== "0% 0%" ? topLayer.position : "center",
    backgroundColor: referenceBackgroundColor(t),
    backgroundImage: backgroundCss || undefined,
    backgroundSize: topLayer.size && topLayer.size !== "auto" ? topLayer.size : backgroundCss ? "cover" : undefined,
    backgroundAttachment: globalBg.fixed ? "fixed" : undefined,
    backgroundBlendMode: topLayer.blend && topLayer.blend !== "normal" ? topLayer.blend : undefined,
    backgroundPosition: topLayer.position || undefined,
  };
  return Object.fromEntries(Object.entries(vars).filter(([, v]) => v != null));
}

function sectionStyle(p, type) {
  const d = sectionDesign(p.blueprint, type);
  if (!d) return undefined;
  const b = d.backgrounds || {};
  const layer = (b.layers || [])[0] || {};
  const style = {};
  if (b.color || d.background) style.backgroundColor = b.color || d.background;
  const image = b.css || d.background_css || (d.background_image && /gradient|url\(/i.test(d.background_image) ? d.background_image : "");
  if (image) {
    style.backgroundImage = image;
    style.backgroundSize = layer.size && layer.size !== "auto" ? layer.size : "cover";
    style.backgroundPosition = layer.position || "center";
    style.backgroundAttachment = b.fixed ? "fixed" : undefined;
    style.backgroundBlendMode = layer.blend && layer.blend !== "normal" ? layer.blend : undefined;
  }
  if (b.type && b.type !== "transparent") style.position = "relative";
  if (d.padding_y) {
    style.paddingTop = `${d.padding_y}px`;
    style.paddingBottom = `${d.padding_y}px`;
  }
  if (d.min_height) style.minHeight = `${d.min_height}px`;
  if (d.align) style.textAlign = d.align;
  if (d.border) style.borderTop = "1px solid color-mix(in srgb, var(--rp-ink) 14%, transparent)";
  return style;
}

/* ---------- navigation ---------- */
function RefNav({ p, t }) {
  const nv = t.nav || {};
  const items = navItems(p);
  const name = nameOf(p);
  if (nv.style === "none") return <a className="rp-mark" href="#top">{splitName(name)[0]}<span>.</span></a>;
  if (nv.style === "side") {
    return (
      <aside className="rp-rail" aria-label="Sections">
        <a className="rp-rail-name" href="#top">{name}</a>
        <nav className="rp-rail-nav">{items.map((i) => <a key={i.id} href={`#${i.id}`}>{i.label}</a>)}</nav>
        <div className="rp-rail-foot">
          {p.profile.location && <span>{p.profile.location}</span>}
          {p.profile.email && <a href={`mailto:${p.profile.email}`}>{p.profile.email}</a>}
        </div>
      </aside>
    );
  }
  return (
    <header className={`rp-nav ${nv.sticky ? "rp-nav-sticky" : ""} ${nv.floating ? "rp-nav-floating" : ""}`}>
      <a className="rp-nav-name" href="#top">{name}</a>
      <nav>{items.map((i) => <a key={i.id} href={`#${i.id}`}>{i.label}</a>)}</nav>
    </header>
  );
}

/* ---------- hero ---------- */
function HeroCopy({ p, t, compact = false }) {
  const pr = p.profile;
  const [first, last] = splitName(nameOf(p));
  return (
    <div className="rp-hero-copy">
      <span className="rp-kicker">{pr.title || "Portfolio"}{pr.location ? ` · ${pr.location}` : ""}</span>
      <h1 className="rp-hero-title">{first}{last && <> <span className="rp-name-tail">{last}</span></>}</h1>
      {pr.intro && <p className="rp-lede">{pr.intro}</p>}
      {!compact && (
        <div className="rp-actions">
          {pr.email && <a className="rp-btn" href={`mailto:${pr.email}`}>Get in touch <Icon name="arrowUpRight" size={13} /></a>}
          {links(pr)[0] && <LinkOut href={linkHref(links(pr)[0])} className="rp-btn rp-btn-ghost">{links(pr)[0].label}</LinkOut>}
        </div>
      )}
    </div>
  );
}

function HeroPanel({ p, measured }) {
  const pr = p.profile;
  return (
    <div className="rp-hero-panel">
      {pr.avatar ? <img src={pr.avatar} alt="" /> : <span className="rp-monogram">{initialsOf(p)}</span>}
      {measured && <div className="rp-hero-stats">
        <div><strong>{String(p.projects.length).padStart(2, "0")}</strong><span>Projects</span></div>
        <div><strong>{String(p.experience.length).padStart(2, "0")}</strong><span>Roles</span></div>
        <div><strong>{String(p.skills.length).padStart(2, "0")}</strong><span>Skills</span></div>
      </div>}
    </div>
  );
}

function RefHero({ p, t }) {
  const pr = p.profile;
  const hero = t.layout?.hero_detail || {};
  const heroBg = hero.backgrounds || {};
  const heroLayer = (heroBg.layers || [])[0] || {};
  const composition = hero.composition || t.layout?.hero || "editorial";
  const style = {
    backgroundColor: heroBg.color || hero.background || undefined,
    backgroundImage: heroBg.css || (hero.background_image && /gradient|url\(/i.test(hero.background_image) ? hero.background_image : undefined),
    backgroundSize: heroLayer.size && heroLayer.size !== "auto" ? heroLayer.size : "cover",
    backgroundPosition: heroLayer.position || "center",
    backgroundAttachment: heroBg.fixed ? "fixed" : undefined,
    minHeight: hero.min_height ? `${hero.min_height}px` : undefined,
    textAlign: hero.align || undefined,
  };
  const media = hero.media_side || "right";
  // A media-aside shell already draws the artwork column; a hero panel inside
  // the reading column would duplicate it and squeeze the copy.
  const inMediaAside = t.layout?.page?.type === "content-aside" && t.layout?.page?.aside_kind === "media";
  const cls = `rp-hero rp-hero-${composition} rp-media-${media}${inMediaAside ? " rp-hero-compact" : ""}`;
  if (composition === "wordmark") {
    /* The reference opens with a bare wordmark: name only, no kicker, CTAs
       or portrait. The intro paragraph lives in the About section. */
    return (
      <section id="top" className={`${cls} rp-hero-wordmark`} style={style}>
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
      </section>
    );
  }
  if (composition === "minimal") {
    /* The reference sets its name at body size with no media: a quiet
       text intro (name, role, paragraph, inline links), no kicker or CTAs. */
    return (
      <section id="top" className={cls} style={style}>
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
        {pr.title && <p className="rp-minimal-role">{pr.title}{pr.location ? ` · ${pr.location}` : ""}</p>}
        {pr.intro && <p className="rp-minimal-intro">{pr.intro}</p>}
        <p className="rp-minimal-links">
          {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
          {links(pr).slice(0, 4).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </p>
      </section>
    );
  }
  if (composition === "centered") {
    return (
      <section id="top" className={cls} style={style}>
        {pr.avatar && <img className="rp-avatar" src={pr.avatar} alt="" />}
        <span className="rp-kicker">{pr.title || "Portfolio"}</span>
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
        {pr.intro && <p className="rp-lede">{pr.intro}</p>}
        <div className="rp-actions rp-center">
          {pr.email && <a className="rp-btn" href={`mailto:${pr.email}`}>Say hello</a>}
          {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)} className="rp-chip">{l.label}</LinkOut>)}
        </div>
      </section>
    );
  }
  if (composition === "poster") {
    return (
      <section id="top" className={cls} style={style}>
        <span className="rp-kicker">{pr.title || "Portfolio"} — {new Date().getFullYear()}</span>
        <h1 className="rp-hero-title rp-poster-title">{nameOf(p)}</h1>
        <div className="rp-poster-foot">
          <p>{pr.intro || pr.about || pr.title}</p>
          <div className="rp-actions">
            {pr.email && <a className="rp-btn" href={`mailto:${pr.email}`}>Start a project</a>}
            {links(pr).slice(0, 2).map((l) => <LinkOut key={l.label} href={linkHref(l)} className="rp-btn rp-btn-ghost">{l.label}</LinkOut>)}
          </div>
        </div>
      </section>
    );
  }
  if (composition === "terminal") {
    return (
      <section id="top" className={cls} style={style}>
        <div className="rp-term">
          <div className="rp-term-bar"><i /><i /><i /><span>~/portfolio</span></div>
          <div className="rp-term-body">
            <p><b>$</b> whoami</p>
            <h1 className="rp-hero-title">{nameOf(p)}</h1>
            <p><b>$</b> cat role.txt</p>
            <p className="rp-term-out">{pr.title || "Professional"} — {pr.location || "Remote"}</p>
            {pr.intro && (<><p><b>$</b> cat about.txt</p><p className="rp-term-out">{pr.intro}</p></>)}
            <div className="rp-skill-chips">{p.skills.slice(0, 12).map((s) => <span key={s.name}>{s.name}</span>)}</div>
          </div>
        </div>
      </section>
    );
  }
  if (composition === "band") {
    return (
      <section id="top" className={cls} style={style}>
        <div className="rp-band-head">
          <div><span className="rp-kicker">{pr.title || "Portfolio"}</span><h1 className="rp-hero-title">{nameOf(p)}</h1></div>
          <div className="rp-band-contact">
            {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
            {pr.phone && <span>{pr.phone}</span>}
            {pr.location && <span>{pr.location}</span>}
            {links(pr).slice(0, 2).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
          </div>
        </div>
        {(pr.intro || pr.about) && <p className="rp-lede">{pr.intro || pr.about}</p>}
      </section>
    );
  }
  if (composition === "editorial") {
    /* Editorial copy is a narrow reading column; when the reference set media
       beside it the panel joins the column, exactly as in a magazine spread. */
    const edMedia = !inMediaAside && (hero.has_media || (media && media !== "none")) && (pr.avatar || hero.has_media || media !== "none");
    const copy = (
      <div className="rp-ed-copy">
        <div className="rp-ed-rule"><span>{pr.title || "Portfolio"}</span><span>{pr.location || "Remote"}</span><span>{new Date().getFullYear()}</span></div>
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
        <div className="rp-ed-standfirst">
          <p>{pr.intro || pr.about}</p>
          <div className="rp-ed-byline">
            {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
            {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
          </div>
        </div>
      </div>
    );
    return (
      <section id="top" className={`${cls} ${edMedia ? "rp-ed-with-media" : ""}`} style={style}>
        {copy}
        {edMedia && <HeroPanel p={p} t={t} measured={hero.has_media} />}
      </section>
    );
  }
  if (composition === "gradient") {
    return (
      <section id="top" className={cls} style={style}>
        <div className="rp-orb" aria-hidden="true" />
        <HeroCopy p={p} t={t} />
        <div className="rp-glass-panel">
          <div><strong>{String(p.projects.length).padStart(2, "0")}</strong><span>Projects</span></div>
          <div><strong>{String(p.experience.length).padStart(2, "0")}</strong><span>Roles</span></div>
          <div><strong>{String(p.skills.length).padStart(2, "0")}</strong><span>Skills</span></div>
        </div>
      </section>
    );
  }
  /* split / sidebar / generic measured composition. The media panel is only
     drawn when the reference hero actually had media beside the copy (or the
     user supplied a photo); otherwise the copy stands alone. */
  const measuredMedia = !inMediaAside && (hero.has_media || (hero.media_side && hero.media_side !== "none"));
  if (!measuredMedia && !pr.avatar) {
    return (
      <section id="top" className={`${cls} rp-hero-copy-only`} style={style}>
        <HeroCopy p={p} t={t} />
      </section>
    );
  }
  return (
    <section id="top" className={cls} style={style}>
      <HeroCopy p={p} t={t} />
      <HeroPanel p={p} t={t} measured={measuredMedia} />
    </section>
  );
}

/* ---------- section headings ---------- */
function Head({ t, index, label, type, extra }) {
  const measured = t.layout?.section_labels?.[type];
  const shown = measured && measured.toLowerCase() !== String(label || "").toLowerCase() ? measured : label;
  const caps = t.typography?.uppercase || t.typography?.h2_uppercase;
  const mode = headMode(t);
  const cls = ["rp-head", caps ? "rp-head-caps" : "", mode.hidden ? "rp-head-hidden" : "", mode.ruled ? "" : "rp-head-plain"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      {mode.numbered && <span className="rp-index">{String(index).padStart(2, "0")}</span>}
      <h2>{shown}</h2>
      {mode.ruled && <i />}
      {!mode.hidden && extra}
    </div>
  );
}

/* ---------- sections ---------- */
function About({ p, t, index }) {
  const pr = p.profile;
  const d = sectionDesign(p.blueprint, "about") || {};
  const cols = (d.columns || 0) >= 2;
  return (
    <section id="about" className={`rp-section rp-about ${cols ? "rp-split-section" : ""}`} style={sectionStyle(p, "about")}>
      <Head t={t} index={index} type="about" label="About" />
      <div className="rp-about-body">
        <p>{pr.about || pr.intro}</p>
        <dl className="rp-facts">
          {pr.location && (<><dt>Based in</dt><dd>{pr.location}</dd></>)}
          {pr.title && (<><dt>Focus</dt><dd>{pr.title}</dd></>)}
          {p.experience[0] && (<><dt>Currently</dt><dd>{p.experience[0].role}{p.experience[0].company ? ` · ${p.experience[0].company}` : ""}</dd></>)}
          {p.education[0] && (<><dt>Studied</dt><dd>{p.education[0].degree}{p.education[0].school ? ` · ${p.education[0].school}` : ""}</dd></>)}
        </dl>
      </div>
    </section>
  );
}

function Skills({ p, t, index }) {
  const d = sectionDesign(p.blueprint, "skills") || {};
  const style = t.components?.badges ? "chips" : d.columns >= 2 ? "columns" : "bars";
  return (
    <section id="skills" className="rp-section rp-skills" style={sectionStyle(p, "skills")}>
      <Head t={t} index={index} type="skills" label="Skills" extra={<span className="rp-count">{p.skills.length} tools</span>} />
      {style === "chips" && <div className="rp-skill-chips">{p.skills.map((s, i) => <span key={i}>{s.name}</span>)}</div>}
      {style === "columns" && (
        <div className="rp-skill-columns">{p.skills.map((s, i) => <span key={i}><b>{String(i + 1).padStart(2, "0")}</b>{s.name}</span>)}</div>
      )}
      {style === "bars" && (
        <ul className="rp-skill-bars">{p.skills.map((s, i) => (
          <li key={i}><span>{s.name}</span><span className="rp-bar"><i style={{ width: `${Math.min(100, (s.level || 3) * 20)}%` }} /></span></li>
        ))}</ul>
      )}
    </section>
  );
}

function ProjectItems({ p, t, it }) {
  const media = !!it.media;
  const numbered = headMode(t).numbered;
  return (
    <div className={`rp-project-grid ${(it.columns || 1) >= 2 ? "rp-project-grid-cards" : "rp-project-grid-list"} ${itemClasses(it)}`} style={itemStyle(it, p.projects.length)}>
      {p.projects.map((pj, i) => (
        <LinkOut key={i} href={pj.link} className="rp-project rp-item">
          {(it.meta_column || (media && it.media_side === "left")) && (
            <span className="rp-item-meta" aria-hidden={media ? "true" : undefined}>
              {media
                ? <span className="rp-project-media">{pj.image ? <img src={pj.image} alt="" /> : <em>{pj.name?.[0] || "P"}</em>}</span>
                : (pj.year || (numbered ? String(i + 1).padStart(2, "0") : ""))}
            </span>
          )}
          {media && it.media_side === "top" && (
            <span className="rp-project-media" aria-hidden="true">{pj.image ? <img src={pj.image} alt="" /> : <em>{pj.name?.[0] || "P"}</em>}</span>
          )}
          <div className="rp-item-body">
            <h3>{pj.name || "Untitled project"}<Icon name="arrowUpRight" size={14} /></h3>
            {pj.tagline && <span className="rp-item-sub">{pj.tagline}</span>}
            {pj.description && <p>{pj.description}</p>}
            {!!(pj.tech || []).length && <div className="rp-tags">{pj.tech.map((x) => <span key={x}>{x}</span>)}</div>}
          </div>
        </LinkOut>
      ))}
    </div>
  );
}

function Projects({ p, t, index }) {
  const d = sectionDesign(p.blueprint, "projects") || {};
  const it = itemsFor(p, t, "projects");
  if (it) {
    return (
      <section id="projects" className="rp-section rp-projects" style={sectionStyle(p, "projects")} data-items={it.kind}>
        <Head t={t} index={index} type="projects" label="Selected work" extra={<span className="rp-count">{String(p.projects.length).padStart(2, "0")} projects</span>} />
        <ProjectItems p={p} t={t} it={it} />
      </section>
    );
  }
  const grid = (d.columns || 0) >= 2 || d.cards >= 2 || (t.components?.project_cards && (t.layout?.columns || 1) >= 2);
  const media = (d.images || 0) > 0 || t.media?.image_heavy || t.media?.treatment === "full-bleed";
  return (
    <section id="projects" className="rp-section rp-projects" style={sectionStyle(p, "projects")}>
      <Head t={t} index={index} type="projects" label="Selected work" extra={<span className="rp-count">{String(p.projects.length).padStart(2, "0")} projects</span>} />
      <div className={`rp-project-grid ${grid ? "rp-project-grid-cards" : "rp-project-grid-list"}`}>
        {p.projects.map((pj, i) => (
          <LinkOut key={i} href={pj.link} className="rp-project">
            {media && (
              <span className="rp-project-media" aria-hidden="true">
                {pj.image ? <img src={pj.image} alt="" /> : <em>{pj.name?.[0] || "P"}</em>}
              </span>
            )}
            <div className="rp-project-top">
              <span className="rp-project-num">{String(i + 1).padStart(2, "0")}</span>
              {pj.tagline && <span>{pj.tagline}</span>}
            </div>
            <h3>{pj.name || "Untitled project"}<Icon name="arrowUpRight" size={14} /></h3>
            {pj.description && <p>{pj.description}</p>}
            {!!(pj.tech || []).length && <div className="rp-tags">{pj.tech.map((x) => <span key={x}>{x}</span>)}</div>}
          </LinkOut>
        ))}
      </div>
    </section>
  );
}

function Experience({ p, t, index }) {
  const d = sectionDesign(p.blueprint, "experience") || {};
  const it = d.items || t.layout?.items?.experience || null;
  const timeline = !it?.hover_surface && (t.components?.timeline || t.layout?.timeline || d.rows >= 2 || d.dates >= 2);
  const cols = d.columns >= 2;
  const inline = it && !it.meta_column;
  return (
    <section id="experience" className={`rp-section rp-experience ${cols ? "rp-split-section" : ""}`} style={sectionStyle(p, "experience")} data-items={it?.kind || "timeline"}>
      <Head t={t} index={index} type="experience" label="Experience" />
      <div className={`rp-exp-list ${timeline ? "rp-timeline" : ""} ${itemClasses(it)} ${inline ? "rp-exp-inline" : ""}`} style={itemStyle(it)}>
        {p.experience.map((e, i) => (
          <div className={`rp-exp-row ${it ? "rp-item" : ""}`} key={i}>
            <span className="rp-exp-dates">{dateRange(e.start, e.end) || "—"}</span>
            <div>
              <h3>{e.role || "Role"}{e.company && <span> · {e.company}</span>}</h3>
              {e.description && <p>{e.description}</p>}
              {!!(e.highlights || []).length && <ul>{e.highlights.map((h, j) => <li key={j}>{h}</li>)}</ul>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Education({ p, t, index }) {
  const d = sectionDesign(p.blueprint, "education") || {};
  return (
    <section id="education" className="rp-section rp-education" style={sectionStyle(p, "education")}>
      <Head t={t} index={index} type="education" label="Education" />
      <div className={`rp-exp-list ${d.columns >= 2 ? "rp-split-section" : ""}`}>
        {p.education.map((e, i) => (
          <div className="rp-exp-row" key={i}>
            <span className="rp-exp-dates">{dateRange(e.start, e.end) || "—"}</span>
            <div><h3>{e.degree || "Degree"}{e.school && <span> · {e.school}</span>}</h3>{e.details && <p>{e.details}</p>}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Certifications({ p, t, index }) {
  return (
    <section id="certifications" className="rp-section rp-certs" style={sectionStyle(p, "certifications")}>
      <Head t={t} index={index} type="certifications" label="Certifications" />
      <ul>{p.certifications.map((c, i) => <li key={i}><span>{c.name}</span><em>{c.issuer}{c.year ? ` · ${c.year}` : ""}</em></li>)}</ul>
    </section>
  );
}

function Achievements({ p, t, index }) {
  return (
    <section id="achievements" className="rp-section rp-awards" style={sectionStyle(p, "achievements")}>
      <Head t={t} index={index} type="achievements" label="Achievements" />
      <ul>{p.achievements.map((a, i) => <li key={i}><em>{a.year || "—"}</em><div><strong>{a.title}</strong>{a.detail && <p>{a.detail}</p>}</div></li>)}</ul>
    </section>
  );
}

function Contact({ p, t, index }) {
  const pr = p.profile;
  return (
    <section id="contact" className="rp-section rp-contact" style={sectionStyle(p, "contact")}>
      <Head t={t} index={index} type="contact" label="Contact" />
      <p className="rp-contact-lead">Let’s build something worth showing.</p>
      {pr.email && <a className="rp-contact-mail" href={`mailto:${pr.email}`}>{pr.email}<Icon name="arrowUpRight" size={18} /></a>}
      <div className="rp-contact-meta">
        {pr.phone && <span>{pr.phone}</span>}
        {pr.location && <span>{pr.location}</span>}
        {links(pr).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
      </div>
    </section>
  );
}

function Extra({ p, t, type, index, label }) {
  return (
    <section id={type} className={`rp-section rp-extra rp-extra-${type}`} style={sectionStyle(p, type)}>
      <Head t={t} index={index} type={type} label={label} />
      <ExtraList p={p} type={type} />
    </section>
  );
}

const RENDERERS = {
  about: About,
  skills: Skills,
  projects: Projects,
  experience: Experience,
  education: Education,
  certifications: Certifications,
  achievements: Achievements,
  publications: (props) => <Extra {...props} type="publications" label="Publications" />,
  research: (props) => <Extra {...props} type="research" label="Research" />,
  leadership: (props) => <Extra {...props} type="leadership" label="Leadership" />,
  extracurricular: (props) => <Extra {...props} type="extracurricular" label="Activities" />,
  contact: Contact,
};

/* Sticky intro column for measured split-page references: identity, a
   vertical in-page nav with an active indicator, and social links. */
function SplitIntro({ p, t, page }) {
  const pr = p.profile;
  const nav = t.nav || {};
  const items = navItems(p).filter((i) => i.id !== "top" && i.id !== "contact");
  const showNav = nav.style !== "none" && page.nav_in_intro !== false && items.length > 0;
  return (
    <header id="top" className={`rp-split-intro ${page.sticky && page.sticky === (page.intro_column || "left") ? "rp-split-sticky" : ""}`}>
      <div>
        {pr.avatar && <img className="rp-split-avatar" src={pr.avatar} alt="" />}
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
        {pr.title && <p className="rp-split-title">{pr.title}</p>}
        {pr.intro && <p className="rp-lede">{pr.intro}</p>}
        {showNav && (
          <nav className="rp-split-nav" aria-label="Sections">
            {items.map((i) => <a key={i.id} href={`#${i.id}`} data-target={i.id}><i aria-hidden="true" /><span>{i.label}</span></a>)}
          </nav>
        )}
      </div>
      <div className="rp-split-social">
        {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
        {links(pr).slice(0, 5).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
      </div>
    </header>
  );
}

/* Content + aside shell (e.g. a sticky sidebar beside the reading column).
   Skills and contact details move into the aside; the rest stays in flow. */
function AsideColumn({ p, page, show }) {
  const pr = p.profile;
  if (!show.has("skills") && !show.has("contact")) return null;
  return (
    <aside className={`rp-aside ${page.sticky && page.sticky === (page.aside_column || "right") ? "rp-aside-sticky" : ""}`} aria-label="Profile summary">
      {show.has("skills") && (
        <div className="rp-aside-block" id="skills">
          <h3>Skills</h3>
          <div className="rp-skill-chips">{p.skills.slice(0, 24).map((s, i) => <span key={i}>{s.name}</span>)}</div>
        </div>
      )}
      {show.has("contact") && (
        <div className="rp-aside-block" id="contact">
          <h3>Contact</h3>
          {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
          {pr.location && <span>{pr.location}</span>}
          {links(pr).slice(0, 5).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      )}
    </aside>
  );
}

function pageShell(t) {
  const page = t.layout?.page || {};
  if (page.type === "split" && Array.isArray(page.ratios) && page.ratios.length === 2) return page;
  if (page.type === "content-aside" && Array.isArray(page.ratios) && page.ratios.length === 2) return page;
  return null;
}

function ratioColumns(page) {
  const [a, b] = page.ratios.map((n) => Math.max(15, Math.min(85, Number(n) || 50)));
  return `minmax(0, ${a}fr) minmax(0, ${b}fr)`;
}

export default function ReferencePortfolio({ p }) {
  const rootRef = useRef(null);
  const bp = p?.blueprint || {};
  const t = tokensForBlueprint(bp);
  const typo = t.typography || {};
  const globalBg = t.backgrounds?.global || {};
  const pointer = pointerLayers(globalBg)[0] || null;
  const page = pageShell(t);

  /* Load the measured families (Google-hosted ones only; others fall back). */
  useEffect(() => {
    ensureMeasuredFontLoaded(typo.heading_family);
    if (typo.body_family && typo.body_family !== typo.heading_family) ensureMeasuredFontLoaded(typo.body_family);
  }, [typo.heading_family, typo.body_family]);

  /* Pointer-driven spotlight measured on the reference. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !pointer) return undefined;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--rp-mx", `${Math.round(e.clientX - r.left)}px`);
      el.style.setProperty("--rp-my", `${Math.round(e.clientY - r.top)}px`);
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, [pointer?.pointer_css]);

  /* Active indicator for the split intro nav. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || page?.type !== "split" || typeof IntersectionObserver === "undefined") return undefined;
    const links = [...el.querySelectorAll(".rp-split-nav a[data-target]")];
    if (!links.length) return undefined;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((a) => a.classList.toggle("is-active", a.dataset.target === en.target.id));
      });
    }, { rootMargin: "-35% 0px -55% 0px" });
    links.forEach((a) => { const s = el.querySelector(`#${CSS.escape(a.dataset.target)}`); if (s) obs.observe(s); });
    return () => obs.disconnect();
  });

  if (!p?.profile) return null;
  const nav = t.nav || {};
  const layout = t.layout || {};
  const spacing = t.spacing || {};
  const managed = Array.isArray(p.sections) && p.sections.length > 0;
  const order = managed
    ? p.sections
        .filter((s) => s && s.visible !== false && RENDERERS[s.type] && has[s.type]?.(p))
        .map((s) => s.type)
    : (bp.section_order || ["about", "projects", "experience", "skills", "education", "certifications", "achievements", "contact"])
        .filter((key) => RENDERERS[key] && has[key]?.(p));

  const pageType = page?.type || "single";
  const composition = pageType === "split" ? "split-page" : layout.hero_detail?.composition || layout.hero || "editorial";
  const classes = [
    "rp",
    `rp-nav-${pageType === "split" ? "intro" : nav.style || "top"}`,
    `rp-composition-${composition}`,
    `rp-page-${pageType}`,
    `rp-density-${spacing.density || "regular"}`,
    typo.uppercase ? "rp-caps" : "",
    nav.uppercase ? "rp-navcaps" : "",
    t.motion?.enabled ? `rp-motion-${t.motion.kind || "transition"}` : "",
    globalBg.type === "animated" ? "rp-bg-animated" : "",
    globalBg.particles || globalBg.type === "particles" ? "rp-bg-particles" : "",
  ].filter(Boolean).join(" ");
  const vars = designVars(p);
  if (page?.container) vars["--rp-container"] = `${page.container}px`;
  /* Narrow reading column: the reference's paragraphs are much narrower than
     its wrapper (e.g. a single ~600px column), so honour the measure. */
  const measure = Number(layout.measure) || 0;
  if (!page && measure >= 320 && layout.container && measure < layout.container * 0.62) {
    vars["--rp-container"] = `${Math.round(measure + 144)}px`;
    vars["--rp-measure"] = `${measure}px`;
  }
  if (page) {
    vars["--rp-shell-cols"] = ratioColumns(page);
    vars["--rp-shell-gap"] = `${Math.max(24, Math.min(320, Number(page.gap) || 48))}px`;
  }
  const renderSections = (keys) => keys.map((key, i) => {
    const C = RENDERERS[key];
    return C ? <C key={key} p={p} t={t} index={i + 1} /> : null;
  });
  const footer = (
    <footer className="rp-footer">
      <span>© {new Date().getFullYear()} {nameOf(p)}</span>
      <span>Design direction from {bp.source_url ? new URL(bp.source_url).hostname.replace(/^www\./, "") : "your reference"} · Portfolify AI</span>
    </footer>
  );
  const backdrop = (
    <>
      {pointer && <span className="rp-pointer-layer" aria-hidden="true" style={{ backgroundImage: pointer.pointer_css }} />}
      {(globalBg.particles || globalBg.type === "particles") && <span className="rp-particle-field" aria-hidden="true" />}
      {globalBg.video && /^https?:\/\//i.test(globalBg.video) && (
        <video className="rp-bg-video" src={globalBg.video} autoPlay muted loop playsInline aria-hidden="true" />
      )}
    </>
  );
  const rootProps = {
    ref: rootRef,
    className: classes,
    style: vars,
    "data-design": "reference",
    "data-reference-layout": composition,
    "data-page-layout": pageType,
    "data-background-type": globalBg.type || "solid",
    "data-pointer": pointer ? "spotlight" : undefined,
  };

  if (pageType === "split") {
    const introSide = page.intro_column === "right" ? "right" : "left";
    return (
      <div {...rootProps}>
        {backdrop}
        <div className={`rp-split rp-split-intro-${introSide}`}>
          <SplitIntro p={p} t={t} page={page} />
          <main className="rp-split-content">
            {renderSections(order)}
            {footer}
          </main>
        </div>
      </div>
    );
  }

  const mobileMenu = (
    <details className="pf-menu rp-mobile-menu">
      <summary aria-label="Open navigation">Menu</summary>
      <div className="pf-menu-panel">{navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}</div>
    </details>
  );

  if (pageType === "content-aside" && page.aside_kind === "media") {
    /* The reference's aside is artwork/imagery beside a single reading column
       (intro included), so keep every section in that column and give the
       aside the profile photo, or an accent panel when there is none. */
    const asideSide = page.aside_column === "left" ? "left" : "right";
    const sticky = page.sticky && page.sticky === asideSide;
    return (
      <div {...rootProps}>
        {backdrop}
        <RefNav p={p} t={t} />
        {mobileMenu}
        <main className="rp-main">
          <div className={`rp-aside-shell rp-aside-${asideSide} rp-aside-media-shell`}>
            <div className="rp-aside-content"><RefHero p={p} t={t} />{renderSections(order)}</div>
            <aside className={`rp-aside rp-aside-media ${sticky ? "rp-aside-sticky" : ""}`} aria-hidden="true">
              {p.profile.avatar ? <img src={p.profile.avatar} alt="" /> : <div className="rp-aside-art"><span>{initialsOf(p)}</span></div>}
            </aside>
          </div>
          {footer}
        </main>
      </div>
    );
  }
  if (pageType === "content-aside") {
    const asideSide = page.aside_column === "left" ? "left" : "right";
    const inAside = new Set(["skills", "contact"]);
    return (
      <div {...rootProps}>
        {backdrop}
        <RefNav p={p} t={t} />
        {mobileMenu}
        <main className="rp-main">
          <RefHero p={p} t={t} />
          <div className={`rp-aside-shell rp-aside-${asideSide}`}>
            <div className="rp-aside-content">{renderSections(order.filter((k) => !inAside.has(k)))}</div>
            <AsideColumn p={p} page={page} show={new Set(order.filter((k) => inAside.has(k)))} />
          </div>
          {footer}
        </main>
      </div>
    );
  }

  return (
    <div {...rootProps}>
      {backdrop}
      <RefNav p={p} t={t} />
      {mobileMenu}
      <main className="rp-main">
        <RefHero p={p} t={t} />
        {renderSections(order)}
        {footer}
      </main>
    </div>
  );
}
