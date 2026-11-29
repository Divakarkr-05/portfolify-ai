import { themeById } from "../lib/themes.js";
import { templateById } from "../lib/templateCatalog.js";
import { Icon } from "./Icons.jsx";
import { ExtraList } from "./SectionExtras.jsx";

/* ============================================================
   TEMPLATE PORTFOLIO
   A single renderer that composes a portfolio from a template's
   recipe: hero style × navigation style × section order ×
   project / skills presentation. Every template in the
   marketplace therefore produces a structurally different page,
   not just a different colour scheme.
   ============================================================ */

const has = {
  about: (p) => !!(p.profile.about || p.profile.intro),
  skills: (p) => p.skills.length > 0,
  projects: (p) => p.projects.length > 0,
  experience: (p) => p.experience.length > 0,
  education: (p) => p.education.length > 0,
  certifications: (p) => p.certifications.length > 0,
  achievements: (p) => p.achievements.length > 0,
  publications: (p) => (p.publications || []).length > 0,
  research: (p) => (p.research || []).length > 0,
  leadership: (p) => (p.leadership || []).length > 0,
  extracurricular: (p) => (p.extracurricular || []).length > 0,
  contact: (p) => !!(p.profile.email || p.profile.phone || p.profile.location || p.profile.links.length),
};

const nameOf = (p) => p.profile.name || "Your Name";
const splitName = (name) => {
  const parts = (name || "").trim().split(/\s+/);
  if (parts.length < 2) return [parts[0] || "Your Name", ""];
  return [parts.slice(0, -1).join(" "), parts[parts.length - 1]];
};
const linkHref = (l) => (l.url || "").trim();
const dateRange = (a, b) => [a, b].filter(Boolean).join(" — ");
const links = (profile) => (profile?.links || []).filter((l) => l.label);

const LinkOut = ({ href, children, className = "" }) => {
  if (!href) return <span className={className}>{children}</span>;
  const safe = /^(https?:|mailto:|tel:)/i.test(href) ? href : `https://${href}`;
  return <a className={className} href={safe} target="_blank" rel="noopener noreferrer">{children}</a>;
};

const visibleSections = (p) =>
  (p.sections || []).filter((s) => s.visible !== false && s.type !== "about" && s.type !== "contact" && has[s.type]?.(p));

function navItems(p) {
  const managed = Array.isArray(p.sections) && p.sections.length > 0;
  const row = (type) => (p.sections || []).find((s) => s.type === type);
  const items = [{ id: "top", label: "Home" }];
  if (!managed || (row("about") && row("about").visible !== false)) items.push({ id: "about", label: "About" });
  visibleSections(p)
    .filter((s) => s.type !== "contact")
    .forEach((s) => items.push({ id: s.type, label: s.label || s.type }));
  if (!managed || (row("contact") && row("contact").visible !== false)) items.push({ id: "contact", label: "Contact" });
  return items;
}

/* ---------- navigation ---------- */
function TplNav({ p, t, nav }) {
  const items = navItems(p);
  const name = nameOf(p);
  if (t.nav === "none") {
    return <a className="tp-mark" href="#top">{splitName(name)[0]}<span>.</span></a>;
  }
  if (t.nav === "rail") {
    return (
      <aside className="tp-rail">
        <a className="tp-rail-name" href="#top">{name}</a>
        <nav className="tp-rail-nav">
          {items.map((i) => <a key={i.id} href={`#${i.id}`}><i />{i.label}</a>)}
        </nav>
        <div className="tp-rail-foot">
          {p.profile.location && <span>{p.profile.location}</span>}
          {p.profile.email && <a href={`mailto:${p.profile.email}`}>{p.profile.email}</a>}
        </div>
      </aside>
    );
  }
  if (t.nav === "side") {
    return (
      <nav className="tp-side" aria-label="Sections">
        {items.map((i, n) => (
          <a key={i.id} href={`#${i.id}`}><span>{String(n + 1).padStart(2, "0")}</span>{i.label}</a>
        ))}
      </nav>
    );
  }
  if (t.nav === "floating") {
    return (
      <div className="tp-float-wrap">
      <nav className="tp-float" aria-label="Sections">
        <a className="tp-float-name" href="#top">{splitName(name)[0]}</a>
        <span className="tp-float-sep" />
        {items.slice(1, 6).map((i) => <a key={i.id} href={`#${i.id}`}>{i.label}</a>)}
        {p.profile.email && <a className="tp-float-cta" href={`mailto:${p.profile.email}`}>Hire me</a>}
      </nav>
      </div>
    );
  }
  return (
    <header className="tp-top">
      <a className="tp-top-name" href="#top">{name}</a>
      <nav>
        {items.map((i) => <a key={i.id} href={`#${i.id}`}>{i.label}</a>)}
      </nav>
    </header>
  );
}

/* ---------- hero variants ---------- */
function HeroSplit({ p, t }) {
  const pr = p.profile;
  const [first, last] = splitName(nameOf(p));
  return (
    <section id="top" className="tp-hero tp-h-split">
      <div className="tp-h-copy">
        <span className="tp-kicker">{pr.location || "Remote"} · {pr.title || "Professional"}</span>
        <h1>{first}{last && <em>{last}</em>}</h1>
        {pr.intro && <p className="tp-lede">{pr.intro}</p>}
        <div className="tp-row">
          {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Get in touch <Icon name="arrowUpRight" size={13} /></a>}
          {links(pr)[0] && <LinkOut href={linkHref(links(pr)[0])} className="tp-btn-ghost">{links(pr)[0].label}</LinkOut>}
        </div>
      </div>
      <div className="tp-h-portrait">
        {pr.avatar ? <img src={pr.avatar} alt="" /> : <span className="tp-monogram">{initialsOf(p)}</span>}
        <div className="tp-h-stats">
          <div><strong>{String(p.projects.length).padStart(2, "0")}</strong><span>Projects</span></div>
          <div><strong>{String(p.experience.length).padStart(2, "0")}</strong><span>Roles</span></div>
          <div><strong>{String(p.skills.length).padStart(2, "0")}</strong><span>Skills</span></div>
        </div>
      </div>
    </section>
  );
}

function HeroPoster({ p, t }) {
  const pr = p.profile;
  const [first, last] = splitName(nameOf(p));
  return (
    <section id="top" className="tp-hero tp-h-poster">
      <span className="tp-kicker">{t.kicker || "Portfolio"} — {new Date().getFullYear()}</span>
      <h1><span>{first}</span>{last && <span className="tp-outline">{last}</span>}</h1>
      <div className="tp-poster-foot">
        <p>{pr.intro || pr.about || pr.title}</p>
        <div className="tp-row">
          {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Start a project</a>}
          {links(pr).slice(0, 2).map((l) => <LinkOut key={l.label} href={linkHref(l)} className="tp-btn-ghost">{l.label}</LinkOut>)}
        </div>
      </div>
      <div className="tp-marquee" aria-hidden="true">
        <div>
          {[...p.skills.map((s) => s.name), ...(t.marquee || ["Design", "Code", "Ship"])].slice(0, 14).map((s, i) => (
            <span key={`${s}-${i}`}>{s}<i>✳</i></span>
          ))}
        </div>
      </div>
    </section>
  );
}

function HeroEditorial({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-editorial">
      <div className="tp-ed-rule"><span>{t.kicker || "Portfolio"}</span><span>{pr.location || "Remote"}</span><span>{new Date().getFullYear()}</span></div>
      <h1>{nameOf(p)}</h1>
      <div className="tp-ed-standfirst">
        <p>{pr.intro || pr.about}</p>
        <div className="tp-ed-byline">
          {pr.title && <span>{pr.title}</span>}
          {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
          {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      </div>
    </section>
  );
}

function HeroResume({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-resume">
      <div className="tp-res-head">
        <div>
          <span className="tp-kicker">{t.kicker || "Curriculum vitae"}</span>
          <h1>{nameOf(p)}</h1>
          <p>{pr.title}</p>
        </div>
        <div className="tp-res-contact">
          {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
          {pr.phone && <span>{pr.phone}</span>}
          {pr.location && <span>{pr.location}</span>}
          {links(pr).slice(0, 2).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      </div>
      <p className="tp-res-summary">{pr.intro || pr.about}</p>
      <div className="tp-res-stats">
        <div><span>Experience</span><strong>{p.experience.length ? `${p.experience.length} roles` : "—"}</strong></div>
        <div><span>Projects</span><strong>{p.projects.length}</strong></div>
        <div><span>Certifications</span><strong>{p.certifications.length}</strong></div>
        <div><span>Skills</span><strong>{p.skills.length}</strong></div>
      </div>
    </section>
  );
}

function HeroCentered({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-centered">
      {pr.avatar && <img className="tp-center-avatar" src={pr.avatar} alt="" />}
      <span className="tp-status"><i />{t.kicker || "Open to opportunities"}</span>
      <h1>{nameOf(p)}</h1>
      <p className="tp-center-title">{pr.title}</p>
      {pr.intro && <p className="tp-lede">{pr.intro}</p>}
      <div className="tp-row tp-center">
        {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Say hello</a>}
        {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)} className="tp-chip">{l.label}</LinkOut>)}
      </div>
      <a className="tp-scroll-hint" href="#about">Scroll to explore <Icon name="arrowDown" size={13} /></a>
    </section>
  );
}

function HeroMosaic({ p, t }) {
  const pr = p.profile;
  const first = p.projects[0];
  return (
    <section id="top" className="tp-hero tp-h-mosaic">
      <div className="tp-tile tp-tile-name">
        <span className="tp-kicker">{t.kicker || "Portfolio"}</span>
        <h1>{nameOf(p)}</h1>
        <p>{pr.title}</p>
      </div>
      <div className="tp-tile tp-tile-face">
        {pr.avatar ? <img src={pr.avatar} alt="" /> : <span className="tp-monogram">{initialsOf(p)}</span>}
      </div>
      <div className="tp-tile tp-tile-accent">
        <p>{pr.intro}</p>
        {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Let's talk</a>}
      </div>
      <div className="tp-tile tp-tile-count">
        <strong>{p.projects.length}</strong><span>Selected projects</span>
      </div>
      <div className="tp-tile tp-tile-work">
        <span className="tp-kicker">Latest</span>
        <strong>{first ? first.name : "Add a project"}</strong>
        <span>{first ? (first.tagline || first.description) : ""}</span>
      </div>
      <div className="tp-tile tp-tile-links">
        {links(pr).slice(0, 4).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label} <Icon name="arrowUpRight" size={11} /></LinkOut>)}
      </div>
    </section>
  );
}

function HeroTerminal({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-terminal">
      <div className="tp-term-bar"><i /><i /><i /><span>{t.slug || "~/portfolio"}</span></div>
      <div className="tp-term-body">
        <p><b>$</b> whoami</p>
        <h1>{nameOf(p)}</h1>
        <p><b>$</b> cat role.txt</p>
        <p className="tp-term-out">{pr.title || "Professional"} — {pr.location || "Remote"}</p>
        {pr.intro && (<><p><b>$</b> cat about.txt</p><p className="tp-term-out">{pr.intro}</p></>)}
        <p><b>$</b> ls skills/</p>
        <div className="tp-term-skills">{p.skills.slice(0, 10).map((s) => <span key={s.name}>{s.name}</span>)}</div>
        <p className="tp-term-prompt"><b>$</b> <i className="tp-caret" /></p>
      </div>
    </section>
  );
}

function HeroTimeline({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-timeline">
      <div className="tp-tl-id">
        <span className="tp-kicker">{t.kicker || "Portfolio"}</span>
        <h1>{nameOf(p)}</h1>
        <p>{pr.intro}</p>
        <div className="tp-row">
          {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Contact</a>}
          {links(pr)[0] && <LinkOut href={linkHref(links(pr)[0])} className="tp-btn-ghost">{links(pr)[0].label}</LinkOut>}
        </div>
      </div>
      <div className="tp-tl-track">
        {(p.experience.length ? p.experience.slice(0, 3) : [{ role: "Your next role", company: "Add experience", start: "", end: "Present", description: pr.intro }]).map((e, i) => (
          <div className="tp-tl-item" key={i}>
            <span className="tp-tl-dot" />
            <span className="tp-tl-date">{dateRange(e.start, e.end) || "Present"}</span>
            <strong>{e.role || "Role"}</strong>
            <span>{e.company}</span>
            {e.description && <p>{e.description}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function HeroGallery({ p, t }) {
  const pr = p.profile;
  const plates = (p.projects.length ? p.projects.slice(0, 3) : p.skills.slice(0, 3).map((s) => ({ name: s.name, description: s.category || "" })));
  return (
    <section id="top" className="tp-hero tp-h-gallery">
      <div className="tp-gal-top">
        <span className="tp-kicker">{t.kicker || "Selected work"}</span>
        <span className="tp-kicker">{pr.location || "Available worldwide"} · {new Date().getFullYear()}</span>
      </div>
      <h1>{nameOf(p)}</h1>
      <div className="tp-gal-strip">
        {plates.map((item, i) => (
          <a key={`${item.name}-${i}`} className="tp-gal-plate" href="#projects">
            <span className="tp-gal-num">{String(i + 1).padStart(2, "0")}</span>
            <span className="tp-gal-mark">{pr.avatar && i === 0 ? <img src={pr.avatar} alt="" /> : <em>{String.fromCharCode(65 + i)}</em>}</span>
            <span className="tp-gal-cap"><strong>{item.name}</strong><i>{item.description || pr.title || "Project"}</i></span>
          </a>
        ))}
      </div>
      <div className="tp-gal-foot">
        <p>{pr.intro || pr.about || "Add a short introduction in the editor."}</p>
        <div className="tp-row">
          {p.projects.length > 0 && <a className="tp-btn" href="#projects">View the work <Icon name="arrowDown" size={13} /></a>}
          {pr.email && <a className="tp-btn-ghost" href={`mailto:${pr.email}`}>Commission a project</a>}
        </div>
      </div>
    </section>
  );
}

function HeroIndex({ p, t }) {
  const pr = p.profile;
  const items = visibleSections(p);
  return (
    <section id="top" className="tp-hero tp-h-index">
      <div className="tp-idx-top">
        <span className="tp-kicker">{t.kicker || "Index"}</span>
        <span className="tp-kicker">{new Date().getFullYear()}</span>
      </div>
      <h1>{nameOf(p)}</h1>
      <p className="tp-idx-lede">{pr.intro || pr.about || pr.title}</p>
      <ol className="tp-idx-list">
        {items.map((s, i) => (
          <li key={s.id}>
            <a href={`#${s.type}`}>
              <span className="tp-idx-n">{String(i + 1).padStart(2, "0")}</span>
              <span className="tp-idx-l">{s.label || s.type}</span>
              <span className="tp-idx-c">{s.type === "projects" ? `${p.projects.length} items` : s.type === "skills" ? `${p.skills.length} skills` : s.type === "experience" ? `${p.experience.length} roles` : ""}</span>
              <Icon name="arrowUpRight" size={16} />
            </a>
          </li>
        ))}
      </ol>
      <div className="tp-idx-foot">
        {pr.title && <span>{pr.title}</span>}
        {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
        {links(pr).slice(0, 3).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
      </div>
    </section>
  );
}

/* Gradient-led hero: used when the reference measured a gradient background.
   It reads the gradient from the root token style instead of hardcoding hues. */
function HeroGradient({ p, t }) {
  const pr = p.profile;
  return (
    <section id="top" className="tp-hero tp-h-gradient">
      <div className="tp-grad-orb" aria-hidden="true" />
      <div className="tp-grad-copy">
        <span className="tp-kicker">{pr.title || t.kicker || "Portfolio"} · {pr.location || "Remote"}</span>
        <h1>{nameOf(p)}</h1>
        <p className="tp-lede">{pr.intro || pr.about || "Add a short introduction in the editor."}</p>
        <div className="tp-row">
          {pr.email && <a className="tp-btn" href={`mailto:${pr.email}`}>Get in touch <Icon name="arrowUpRight" size={13} /></a>}
          {p.projects.length > 0 && <a className="tp-btn-ghost" href="#projects">View work</a>}
        </div>
      </div>
      <div className="tp-grad-panel">
        <div><strong>{String(p.projects.length).padStart(2, "0")}</strong><span>Projects</span></div>
        <div><strong>{String(p.experience.length).padStart(2, "0")}</strong><span>Roles</span></div>
        <div><strong>{String(p.skills.length).padStart(2, "0")}</strong><span>Skills</span></div>
      </div>
    </section>
  );
}

/* Corporate header band: used when the reference paints the name/contact
   block on a contrasting full-width band. */
function HeroBand({ p, t }) {
  const pr = p.profile;
  const band = t.tokens?.layout?.header_band;
  return (
    <section id="top" className="tp-hero tp-h-band" style={band ? { background: band } : null}>
      <div className="tp-band-head">
        <div>
          <span className="tp-kicker">{t.kicker || "Curriculum vitae"}</span>
          <h1>{nameOf(p)}</h1>
          <p>{pr.title || "Professional"}</p>
        </div>
        <div className="tp-band-contact">
          {pr.email && <a href={`mailto:${pr.email}`}>{pr.email}</a>}
          {pr.phone && <span>{pr.phone}</span>}
          {pr.location && <span>{pr.location}</span>}
          {links(pr).slice(0, 2).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      </div>
      {(pr.intro || pr.about) && <p className="tp-band-summary">{pr.intro || pr.about}</p>}
    </section>
  );
}

const HEROES = {
  split: HeroSplit,
  poster: HeroPoster,
  editorial: HeroEditorial,
  resume: HeroResume,
  centered: HeroCentered,
  mosaic: HeroMosaic,
  terminal: HeroTerminal,
  timeline: HeroTimeline,
  gallery: HeroGallery,
  index: HeroIndex,
  gradient: HeroGradient,
  band: HeroBand,
};

function initialsOf(p) {
  const parts = nameOf(p).trim().split(/\s+/);
  return ((parts[0]?.[0] || "Y") + (parts[1]?.[0] || "")).toUpperCase();
}

/* ---------- section heading ---------- */
function Head({ t, index, label, extra }) {
  if (t.heading === "plain") {
    return <div className="tp-head tp-head-plain"><h2>{label}</h2>{extra}</div>;
  }
  if (t.heading === "caps") {
    return (
      <div className="tp-head tp-head-caps">
        <span>{label}</span>
        <i />
        {extra}
      </div>
    );
  }
  return (
    <div className="tp-head tp-head-num">
      <span className="tp-head-num-index">{String(index).padStart(2, "0")}</span>
      <h2>{label}</h2>
      <i />
      {extra}
    </div>
  );
}

/* ---------- sections ---------- */
function About({ p, t }) {
  const pr = p.profile;
  return (
    <section id="about" className={`tp-section tp-about ${t.aboutLayout === "columns" ? "tp-about-cols" : ""}`}>
      <Head t={t} index={1} label="About" />
      <div className="tp-about-body">
        <p>{pr.about || pr.intro}</p>
        <dl className="tp-facts">
          {pr.location && (<><dt>Based in</dt><dd>{pr.location}</dd></>)}
          {pr.title && (<><dt>Focus</dt><dd>{pr.title}</dd></>)}
          {p.experience[0] && (<><dt>Currently</dt><dd>{p.experience[0].role}{p.experience[0].company ? ` · ${p.experience[0].company}` : ""}</dd></>)}
          {p.education[0] && (<><dt>Studied</dt><dd>{p.education[0].degree}{p.education[0].school ? ` · ${p.education[0].school}` : ""}</dd></>)}
        </dl>
      </div>
    </section>
  );
}

function Skills({ p, t }) {
  return (
    <section id="skills" className="tp-section tp-skills">
      <Head t={t} index={2} label="Skills" extra={<span className="tp-count">{p.skills.length} tools</span>} />
      {t.skillStyle === "chips" && (
        <div className="tp-skill-chips">{p.skills.map((s, i) => <span key={i}>{s.name}</span>)}</div>
      )}
      {t.skillStyle === "columns" && (
        <div className="tp-skill-columns">
          {p.skills.map((s, i) => <span key={i}><b>{String(i + 1).padStart(2, "0")}</b>{s.name}</span>)}
        </div>
      )}
      {(!t.skillStyle || t.skillStyle === "bars") && (
        <ul className="tp-skill-bars">
          {p.skills.map((s, i) => (
            <li key={i}>
              <span>{s.name}</span>
              <span className="tp-bar"><i style={{ width: `${Math.min(100, (s.level || 3) * 20)}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Projects({ p, t }) {
  const style = t.projectStyle || "list";
  return (
    <section id="projects" className="tp-section tp-projects">
      <Head t={t} index={3} label="Selected work" extra={<span className="tp-count">{String(p.projects.length).padStart(2, "0")} projects</span>} />
      <div className={`tp-projects tp-projects-${style}`}>
        {p.projects.map((pj, i) => (
          <LinkOut key={i} href={pj.link} className="tp-project">
            {style === "mosaic" && (
              <span className="tp-proj-visual" style={{ background: i % 2 ? "var(--pf-surface-2)" : "var(--pf-accent)" }}>
                {pj.name?.[0] || "P"}
              </span>
            )}
            <div className="tp-proj-top">
              <span className="tp-proj-num">{String(i + 1).padStart(2, "0")}</span>
              {pj.tagline && <span className="tp-proj-tag">{pj.tagline}</span>}
            </div>
            <h3>{pj.name || "Untitled project"}<Icon name="arrowUpRight" size={14} /></h3>
            {pj.description && <p>{pj.description}</p>}
            {!!(pj.tech || []).length && (
              <div className="tp-proj-tech">{pj.tech.map((x) => <span key={x}>{x}</span>)}</div>
            )}
          </LinkOut>
        ))}
      </div>
    </section>
  );
}

function Experience({ p, t }) {
  return (
    <section id="experience" className="tp-section tp-exp">
      <Head t={t} index={4} label="Experience" />
      <div className="tp-exp-list">
        {p.experience.map((e, i) => (
          <div className="tp-exp-row" key={i}>
            <span className="tp-exp-dates">{dateRange(e.start, e.end) || "—"}</span>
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

function Education({ p, t }) {
  return (
    <section id="education" className="tp-section tp-edu">
      <Head t={t} index={5} label="Education" />
      <div className="tp-exp-list">
        {p.education.map((e, i) => (
          <div className="tp-exp-row" key={i}>
            <span className="tp-exp-dates">{dateRange(e.start, e.end) || "—"}</span>
            <div>
              <h3>{e.degree || "Degree"}{e.school && <span> · {e.school}</span>}</h3>
              {e.details && <p>{e.details}</p>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Certifications({ p, t }) {
  return (
    <section id="certifications" className="tp-section tp-certs">
      <Head t={t} index={6} label="Certifications" />
      <ul>
        {p.certifications.map((c, i) => (
          <li key={i}><span>{c.name}</span><em>{c.issuer}{c.year ? ` · ${c.year}` : ""}</em></li>
        ))}
      </ul>
    </section>
  );
}

function Achievements({ p, t }) {
  return (
    <section id="achievements" className="tp-section tp-awards">
      <Head t={t} index={7} label="Achievements" />
      <ul>
        {p.achievements.map((a, i) => (
          <li key={i}><em>{a.year || "—"}</em><div><strong>{a.title}</strong>{a.detail && <p>{a.detail}</p>}</div></li>
        ))}
      </ul>
    </section>
  );
}

function Contact({ p, t }) {
  const pr = p.profile;
  return (
    <section id="contact" className="tp-section tp-contact">
      <Head t={t} index={12} label="Contact" />
      <p className="tp-contact-lead">{t.contactLine || "Let's build something worth showing."}</p>
      {pr.email && <a className="tp-contact-mail" href={`mailto:${pr.email}`}>{pr.email}<Icon name="arrowUpRight" size={18} /></a>}
      <div className="tp-contact-meta">
        {pr.phone && <span>{pr.phone}</span>}
        {pr.location && <span>{pr.location}</span>}
        {links(pr).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
      </div>
    </section>
  );
}

function Extra({ p, t, type, index, label }) {
  return (
    <section id={type} className={`tp-section tp-extra tp-extra-${type}`}>
      <Head t={t} index={index} label={label} />
      <ExtraList p={p} type={type} />
    </section>
  );
}

const SECTION_RENDERERS = {
  about: About,
  skills: Skills,
  projects: Projects,
  experience: Experience,
  education: Education,
  certifications: Certifications,
  achievements: Achievements,
  publications: (props) => <Extra {...props} type="publications" index={8} label="Publications" />,
  research: (props) => <Extra {...props} type="research" index={9} label="Research" />,
  leadership: (props) => <Extra {...props} type="leadership" index={10} label="Leadership" />,
  extracurricular: (props) => <Extra {...props} type="extracurricular" index={11} label="Activities" />,
  contact: Contact,
};

/* Measured design tokens from a reference blueprint. They are applied as CSS
   variables so the same components can carry different design languages
   (type scale, corners, borders, shadows, gradient, motion, density) without
   adding a renderer per website. */
function tokenStyle(t) {
  const k = t?.tokens;
  if (!k) return null;
  const c = k.colors || {}, ty = k.typography || {}, sh = k.shape || {};
  const lay = k.layout || {}, sp = k.spacing || {}, comp = k.components || {};
  const gradient = c.gradient?.enabled
    ? `linear-gradient(${Number(c.gradient.angle) || 135}deg, ${c.gradient.from}, ${c.gradient.to})`
    : null;
  const raw = {
    "--pf-bg": c.bg,
    "--pf-ink": c.ink,
    "--pf-accent": c.accent,
    "--pf-surface": c.surface,
    "--tp-heading-size": ty.heading_size ? `${ty.heading_size}px` : null,
    "--tp-body-size": ty.body_size ? `${ty.body_size}px` : null,
    "--tp-heading-weight": ty.weight || null,
    "--tp-tracking": ty.tracking && ty.tracking !== "normal" ? ty.tracking : null,
    "--tp-section-pad": sp.section_padding ? `${sp.section_padding}px` : null,
    "--tp-container": lay.container ? `${lay.container}px` : null,
    "--tp-card-radius": comp.card_radius || (sh.radius_px != null ? `${sh.radius_px}px` : null),
    "--tp-card-shadow": sh.shadow || comp.card_shadow ? "0 24px 60px -36px rgba(0, 0, 0, 0.6)" : "none",
    "--tp-card-border": sh.border || comp.card_border ? "color-mix(in srgb, var(--pf-ink) 18%, transparent)" : null,
    backgroundImage: gradient,
    backgroundAttachment: gradient ? "scroll" : null,
  };
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v != null));
}

export default function TemplatePortfolio({ p }) {
  const theme = themeById(p.theme);
  const t = templateById(theme?.templateId) || templateById(p.theme) || null;
  if (!t || !p.profile) return null;
  const Hero = HEROES[t.hero] || HeroSplit;
  const tk = t.tokens || null;
  /* User section management is authoritative: order, hidden rows and removed
     rows all come from p.sections. Template order is only a fallback for
     legacy portfolios that have never opened the Sections tab. */
  const managed = Array.isArray(p.sections) && p.sections.length > 0;
  const order = managed
    ? p.sections
        .filter((s) => s && s.visible !== false && SECTION_RENDERERS[s.type] && has[s.type]?.(p))
        .map((s) => s.type)
    : (t.sections || ["about", "skills", "projects", "experience", "education", "certifications", "achievements", "contact"])
        .filter((k) => (k === "about" ? has.about(p) : has[k]?.(p)));
  const tokenClasses = tk
    ? [
        "tp-token",
        tk.typography?.uppercase ? "tp-token-caps" : "",
        tk.nav?.uppercase ? "tp-token-navcaps" : "",
        tk.layout?.timeline ? "tp-token-timeline" : "",
        tk.motion?.enabled ? `tp-motion-${tk.motion.kind || "transition"}` : "tp-motion-none",
      ].filter(Boolean).join(" ")
    : "";
  return (
    <div
      className={`tp tp-hero-${t.hero} tp-nav-${t.nav} tp-density-${t.density || "regular"} ${tokenClasses}`}
      style={tokenStyle(t)}
      data-design={t.reference ? "reference" : "template"}
    >
      <TplNav p={p} t={t} />
      <details className="pf-menu tp-mobile-menu">
        <summary aria-label="Open navigation">Menu</summary>
        <div className="pf-menu-panel">
          {navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
        </div>
      </details>
      <main className="tp-main">
        <Hero p={p} t={t} />
        {order.map((key) => {
          const C = SECTION_RENDERERS[key];
          return C ? <C key={key} p={p} t={t} /> : null;
        })}
        <footer className="tp-footer">
          <span>© {new Date().getFullYear()} {nameOf(p)}</span>
          <span>{t.name} template · Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}
