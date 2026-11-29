import { Icon } from "./Icons.jsx";
import { ExtraList } from "./SectionExtras.jsx";
import { tokensForBlueprint } from "../lib/referenceTokens.js";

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

function readable(value, fallback) {
  const text = String(value || "").trim().replace(/^["']|["']$/g, "");
  return text ? `"${text}", ${fallback}` : fallback;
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
  const backgroundCss = globalBg.css || c.background_css || gradient;
  const bodyFallback = "ui-sans-serif, system-ui, sans-serif";
  const headingFallback = ty.character === "serif" ? "Georgia, serif" : ty.character === "mono" ? "ui-monospace, monospace" : bodyFallback;
  const cardRadius = comp.card_radius_px ?? comp.card_radius ?? sh.radius_px;
  const vars = {
    "--rp-bg": c.bg || "#faf7f0",
    "--rp-ink": c.ink || "#1f1f1d",
    "--rp-accent": c.accent || "#9c4a2f",
    "--rp-surface": c.surface || "#ffffff",
    "--rp-muted": c.muted || "color-mix(in srgb, var(--rp-ink) 58%, transparent)",
    "--rp-heading": readable(ty.heading_family, headingFallback),
    "--rp-body": readable(ty.body_family || ty.heading_family, bodyFallback),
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
    "--rp-section-pad": sp.section_padding ? `${sp.section_padding}px` : "clamp(48px, 6vw, 96px)",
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
    "--rp-nav-pad": nv.padding || "16px clamp(24px, 5vw, 72px)",
    "--rp-hero-min": hero.min_height ? `${hero.min_height}px` : "0px",
    "--rp-hero-bg": hero.background || "transparent",
    "--rp-hero-media": hero.media_side || "right",
    "--rp-radius-sm": cardRadius != null ? `${Math.max(0, Number(cardRadius) * 0.55)}px` : "6px",
    "--rp-bg-image": backgroundCss || "none",
    "--rp-bg-attachment": globalBg.fixed ? "fixed" : "scroll",
    "--rp-bg-size": topLayer.size && topLayer.size !== "auto" ? topLayer.size : backgroundCss ? "cover" : "auto",
    "--rp-bg-blend": topLayer.blend && topLayer.blend !== "normal" ? topLayer.blend : "normal",
    "--rp-bg-position": topLayer.position && topLayer.position !== "0% 0%" ? topLayer.position : "center",
    backgroundColor: globalBg.color || c.bg || "#faf7f0",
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

function HeroPanel({ p, t }) {
  const pr = p.profile;
  return (
    <div className="rp-hero-panel">
      {pr.avatar ? <img src={pr.avatar} alt="" /> : <span className="rp-monogram">{initialsOf(p)}</span>}
      <div className="rp-hero-stats">
        <div><strong>{String(p.projects.length).padStart(2, "0")}</strong><span>Projects</span></div>
        <div><strong>{String(p.experience.length).padStart(2, "0")}</strong><span>Roles</span></div>
        <div><strong>{String(p.skills.length).padStart(2, "0")}</strong><span>Skills</span></div>
      </div>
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
  const cls = `rp-hero rp-hero-${composition} rp-media-${media}`;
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
    return (
      <section id="top" className={cls} style={style}>
        <div className="rp-ed-rule"><span>{pr.title || "Portfolio"}</span><span>{pr.location || "Remote"}</span><span>{new Date().getFullYear()}</span></div>
        <h1 className="rp-hero-title">{nameOf(p)}</h1>
        <div className="rp-ed-standfirst">
          <p>{pr.intro || pr.about}</p>
          <div className="rp-ed-byline">
            {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
            {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
          </div>
        </div>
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
  /* split / sidebar / generic measured composition */
  return (
    <section id="top" className={cls} style={style}>
      <HeroCopy p={p} t={t} />
      <HeroPanel p={p} t={t} />
    </section>
  );
}

/* ---------- section headings ---------- */
function Head({ t, index, label, extra }) {
  const caps = t.typography?.uppercase || t.typography?.h2_uppercase;
  return (
    <div className={`rp-head ${caps ? "rp-head-caps" : ""}`}>
      <span className="rp-index">{String(index).padStart(2, "0")}</span>
      <h2>{label}</h2>
      <i />
      {extra}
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
      <Head t={t} index={index} label="About" />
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
      <Head t={t} index={index} label="Skills" extra={<span className="rp-count">{p.skills.length} tools</span>} />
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

function Projects({ p, t, index }) {
  const d = sectionDesign(p.blueprint, "projects") || {};
  const grid = (d.columns || 0) >= 2 || d.cards >= 2 || (t.components?.project_cards && (t.layout?.columns || 1) >= 2);
  const media = (d.images || 0) > 0 || t.media?.image_heavy || t.media?.treatment === "full-bleed";
  return (
    <section id="projects" className="rp-section rp-projects" style={sectionStyle(p, "projects")}>
      <Head t={t} index={index} label="Selected work" extra={<span className="rp-count">{String(p.projects.length).padStart(2, "0")} projects</span>} />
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
  const timeline = t.components?.timeline || t.layout?.timeline || d.rows >= 2 || d.dates >= 2;
  const cols = d.columns >= 2;
  return (
    <section id="experience" className={`rp-section rp-experience ${cols ? "rp-split-section" : ""}`} style={sectionStyle(p, "experience")}>
      <Head t={t} index={index} label="Experience" />
      <div className={`rp-exp-list ${timeline ? "rp-timeline" : ""}`}>
        {p.experience.map((e, i) => (
          <div className="rp-exp-row" key={i}>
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
      <Head t={t} index={index} label="Education" />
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
      <Head t={t} index={index} label="Certifications" />
      <ul>{p.certifications.map((c, i) => <li key={i}><span>{c.name}</span><em>{c.issuer}{c.year ? ` · ${c.year}` : ""}</em></li>)}</ul>
    </section>
  );
}

function Achievements({ p, t, index }) {
  return (
    <section id="achievements" className="rp-section rp-awards" style={sectionStyle(p, "achievements")}>
      <Head t={t} index={index} label="Achievements" />
      <ul>{p.achievements.map((a, i) => <li key={i}><em>{a.year || "—"}</em><div><strong>{a.title}</strong>{a.detail && <p>{a.detail}</p>}</div></li>)}</ul>
    </section>
  );
}

function Contact({ p, t, index }) {
  const pr = p.profile;
  return (
    <section id="contact" className="rp-section rp-contact" style={sectionStyle(p, "contact")}>
      <Head t={t} index={index} label="Contact" />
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
      <Head t={t} index={index} label={label} />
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

export default function ReferencePortfolio({ p }) {
  if (!p?.profile) return null;
  const bp = p.blueprint || {};
  const t = tokensForBlueprint(bp);
  const nav = t.nav || {};
  const layout = t.layout || {};
  const typo = t.typography || {};
  const spacing = t.spacing || {};
  const managed = Array.isArray(p.sections) && p.sections.length > 0;
  const order = managed
    ? p.sections
        .filter((s) => s && s.visible !== false && RENDERERS[s.type] && has[s.type]?.(p))
        .map((s) => s.type)
    : (bp.section_order || ["about", "projects", "experience", "skills", "education", "certifications", "achievements", "contact"])
        .filter((key) => RENDERERS[key] && has[key]?.(p));

  const globalBg = t.backgrounds?.global || {};
  const classes = [
    "rp",
    `rp-nav-${nav.style || "top"}`,
    `rp-composition-${layout.hero_detail?.composition || layout.hero || "editorial"}`,
    `rp-density-${spacing.density || "regular"}`,
    typo.uppercase ? "rp-caps" : "",
    nav.uppercase ? "rp-navcaps" : "",
    t.motion?.enabled ? `rp-motion-${t.motion.kind || "transition"}` : "",
    globalBg.type === "animated" ? "rp-bg-animated" : "",
    globalBg.particles || globalBg.type === "particles" ? "rp-bg-particles" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={classes} style={designVars(p)} data-design="reference" data-reference-layout={layout.hero_detail?.composition || layout.hero || "editorial"} data-background-type={globalBg.type || "solid"}>
      {(globalBg.particles || globalBg.type === "particles") && <span className="rp-particle-field" aria-hidden="true" />}
      {globalBg.video && /^https?:\/\//i.test(globalBg.video) && (
        <video className="rp-bg-video" src={globalBg.video} autoPlay muted loop playsInline aria-hidden="true" />
      )}
      <RefNav p={p} t={t} />
      <details className="pf-menu rp-mobile-menu">
        <summary aria-label="Open navigation">Menu</summary>
        <div className="pf-menu-panel">{navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}</div>
      </details>
      <main className="rp-main">
        <RefHero p={p} t={t} />
        {order.map((key, i) => {
          const C = RENDERERS[key];
          return C ? <C key={key} p={p} t={t} index={i + 1} /> : null;
        })}
        <footer className="rp-footer">
          <span>© {new Date().getFullYear()} {nameOf(p)}</span>
          <span>Design direction from {bp.source_url ? new URL(bp.source_url).hostname.replace(/^www\./, "") : "your reference"} · Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}
