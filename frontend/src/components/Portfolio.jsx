import { Fragment } from "preact";
import { ensureReferenceTheme } from "../lib/referenceDesign.js";
import { resolveDesign } from "../lib/themes.js";
import TemplatePortfolio from "./TemplatePortfolio.jsx";
import ReferencePortfolio from "./ReferencePortfolio.jsx";
import { initials, isUrl } from "../lib/profile.js";
import { Icon } from "./Icons.jsx";
import { ExtraSection } from "./SectionExtras.jsx";

/* ============================================================
   Shared helpers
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

const CANONICAL_SECTIONS = ["about", "skills", "projects", "experience", "education", "certifications", "achievements", "publications", "research", "leadership", "extracurricular", "contact"];

const managesSections = (p) => Array.isArray(p.sections) && p.sections.length > 0;

/* Single source of truth for section visibility, removal and order. When the
   user has opened the Sections tab, p.sections is authoritative (including
   rows that were removed entirely). Legacy portfolios fall back to the
   canonical order with every populated section visible. */
function orderedSections(p, allowed = CANONICAL_SECTIONS) {
  const rows = managesSections(p)
    ? p.sections
    : CANONICAL_SECTIONS.map((type) => ({ type, visible: true }));
  const seen = new Set();
  return rows.filter((s) => {
    if (!s || seen.has(s.type) || !allowed.includes(s.type) || s.visible === false) return false;
    if (!has[s.type]?.(p)) return false;
    seen.add(s.type);
    return true;
  });
}

const sectionVisible = (p, type) => orderedSections(p).some((s) => s.type === type);

const navItems = (p) => {
  const items = [{ id: "top", label: "Intro" }];
  if (sectionVisible(p, "about")) items.push({ id: "about", label: "About" });
  orderedSections(p)
    .filter((s) => s.type !== "about" && s.type !== "contact")
    .forEach((s) => items.push({ id: s.type, label: s.label || s.type }));
  if (sectionVisible(p, "contact")) items.push({ id: "contact", label: "Contact" });
  return items;
};

const displayName = (p) => p.profile.name || "Your Name";

function splitName(name) {
  const parts = (name || "").trim().split(/\s+/);
  if (parts.length < 2) return [parts[0] || "Your Name", ""];
  return [parts.slice(0, -1).join(" "), parts[parts.length - 1]];
}

const LinkOut = ({ href, children, className = "" }) => {
  if (!href) return <span className={className}>{children}</span>;
  const safe = /^(https?:|mailto:|tel:)/i.test(href) ? href : `https://${href}`;
  return (
    <a className={className} href={safe} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
};

const linkHref = (link) => (link.url || "").trim();

const dateRange = (start, end) => [start, end].filter(Boolean).join(" — ");

const projectCount = (p) => String(p.projects.length).padStart(2, "0");

/* Section heading used by themes that show numbered labels */
function SectionHead({ index, label, extra }) {
  return (
    <div className="pf-sechead">
      <span className="pf-secnum">{String(index).padStart(2, "0")}</span>
      <span className="pf-seclabel">{label}</span>
      <span className="pf-secline" />
      {extra}
    </div>
  );
}

/* ============================================================
   THEME 1 — MINIMAL DARK
   ============================================================ */
function MinimalDark({ p, demo = false }) {
  const H = demo ? "h2" : "h1";
  const pr = p.profile;
  const [first, last] = splitName(displayName(p));
  let n = 0;
  const num = () => String(++n).padStart(2, "0");
  const nav = navItems(p);
  const bodies = {
    about: (
      <section id="about" className="pd-section">
        <SectionHead index={num()} label="About" />
        <div className="pd-about">
          <p className="pd-about-text">{pr.about || pr.intro}</p>
          <dl className="pd-facts">
            {pr.location && (<><dt>Based in</dt><dd>{pr.location}</dd></>)}
            {pr.title && (<><dt>Focus</dt><dd>{pr.title}</dd></>)}
            {p.experience[0] && (<><dt>Currently</dt><dd>{p.experience[0].role} · {p.experience[0].company}</dd></>)}
          </dl>
        </div>
      </section>
    ),
    skills: (
      <section id="skills" className="pd-section">
        <SectionHead index={num()} label="Skills" />
        <ul className="pd-skills">
          {p.skills.map((s, i) => (
            <li key={i}>
              <span className="pd-skill-name">{s.name}</span>
              <span className="pd-skill-cat">{s.category || "Tooling"}</span>
            </li>
          ))}
        </ul>
      </section>
    ),
    projects: (
      <section id="projects" className="pd-section">
        <SectionHead index={num()} label="Selected work" extra={<span className="pd-mono pd-count">{projectCount(p)} projects</span>} />
        <div className="pd-projects">
          {p.projects.map((pj, i) => (
            <LinkOut key={i} href={pj.link} className="pd-project">
              <span className="pd-proj-num pd-mono">{String(i + 1).padStart(2, "0")}</span>
              <div className="pd-proj-body">
                <h3 className="pd-proj-name">{pj.name || "Untitled project"}<Icon name="arrowUpRight" size={15} /></h3>
                {pj.tagline && <p className="pd-proj-tag">{pj.tagline}</p>}
                <p className="pd-proj-desc">{pj.description}</p>
                <div className="pd-tags">
                  {(pj.tech || []).map((t) => <span key={t} className="pd-tag">{t}</span>)}
                </div>
              </div>
            </LinkOut>
          ))}
        </div>
      </section>
    ),
    experience: (
      <section id="experience" className="pd-section">
        <SectionHead index={num()} label="Experience" />
        <div className="pd-exp">
          {p.experience.map((e, i) => (
            <div key={i} className="pd-exp-row">
              <div className="pd-exp-dates pd-mono">{dateRange(e.start, e.end) || "—"}</div>
              <div className="pd-exp-body">
                <h3>{e.role || "Role"} <span>· {e.company}</span></h3>
                {e.description && <p>{e.description}</p>}
                {!!(e.highlights || []).length && (
                  <ul className="pd-bullets">
                    {e.highlights.map((h, j) => <li key={j}>{h}</li>)}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    ),
    education: (
      <section id="education" className="pd-section">
        <SectionHead index={num()} label="Education" />
        <div className="pd-exp">
          {p.education.map((e, i) => (
            <div key={i} className="pd-exp-row">
              <div className="pd-exp-dates pd-mono">{dateRange(e.start, e.end) || "—"}</div>
              <div className="pd-exp-body">
                <h3>{e.degree || "Degree"} <span>· {e.school}</span></h3>
                {e.details && <p>{e.details}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
    ),
    certifications: (
      <section id="certifications" className="pd-section">
        <SectionHead index={num()} label="Certifications" />
        <ul className="pd-certs">
          {p.certifications.map((c, i) => (
            <li key={i}>
              <span>{c.name}</span>
              <span className="pd-mono">{c.issuer}{c.year ? ` · ${c.year}` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
    ),
    achievements: (
      <section id="achievements" className="pd-section">
        <SectionHead index={num()} label="Achievements" />
        <ul className="pd-awards">
          {p.achievements.map((a, i) => (
            <li key={i}>
              <span className="pd-mono">{a.year || "—"}</span>
              <div>
                <strong>{a.title}</strong>
                {a.detail && <p>{a.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    ),
    publications: (<ExtraSection p={p} type="publications" head={<SectionHead index={num()} label="Publications" />} />),
    research: (<ExtraSection p={p} type="research" head={<SectionHead index={num()} label="Research" />} />),
    leadership: (<ExtraSection p={p} type="leadership" head={<SectionHead index={num()} label="Leadership" />} />),
    extracurricular: (<ExtraSection p={p} type="extracurricular" head={<SectionHead index={num()} label="Activities" />} />),
    contact: (
      <section id="contact" className="pd-section pd-contact">
        <SectionHead index={num()} label="Contact" />
        <p className="pd-contact-lead">Let's build something worth showing.</p>
        {pr.email && <a className="pd-contact-mail" href={`mailto:${pr.email}`}>{pr.email}</a>}
        <div className="pd-contact-meta pd-mono">
          {pr.phone && <span>{pr.phone}</span>}
          {pr.location && <span>{pr.location}</span>}
          {pr.links.filter((l) => l.label).map((l) => (
            <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>
          ))}
        </div>
      </section>
    ),
  };

  return (
    <div className="pf-dark">
      <aside className="pd-rail">
        <div className="pd-rail-top">
          <span className="pd-mono">PORTFOLIO / {new Date().getFullYear()}</span>
          <a className="pd-rail-name" href="#top">{displayName(p)}</a>
        </div>
        <nav className="pd-nav">
          {nav.map((item) => (
            <a key={item.id} href={`#${item.id}`} className="pd-nav-item">
              <span className="pd-nav-dot" />
              {item.label}
            </a>
          ))}
        </nav>
        <details className="pf-menu">
          <summary aria-label="Open navigation">Menu</summary>
          <div className="pf-menu-panel">
            {nav.map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
          </div>
        </details>
        <div className="pd-rail-foot">
          <span className="pd-status"><i /> Available for work</span>
          {pr.email && (
            <a className="pd-mono pd-mail" href={`mailto:${pr.email}`}>{pr.email}</a>
          )}
        </div>
      </aside>

      <main className="pd-main">
        <section id="top" className="pd-hero">
          <div className="pd-hero-meta pd-mono">
            <span>{pr.location || "Remote"}</span>
            <span className="pd-hero-sep">/</span>
            <span>{pr.title || "Professional"}</span>
          </div>
          {pr.avatar && <div className="pd-avatar"><img src={pr.avatar} alt={`${displayName(p)} portrait`} /></div>}
          <H className="pd-name">
            <span>{first}</span>
            {last && <span className="pd-name-last">{last}</span>}
          </H>
          <p className="pd-title">{pr.title || "Professional"}</p>
          {pr.intro && <p className="pd-intro">{pr.intro}</p>}
          <div className="pd-links">
            {pr.links.filter((l) => l.label).map((l) => (
              <LinkOut key={l.label} href={linkHref(l)} className="pd-link">
                {l.label} <Icon name="arrowUpRight" size={12} />
              </LinkOut>
            ))}
          </div>
        </section>

        {orderedSections(p).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}

        <footer className="pd-footer pd-mono">
          <span>© {new Date().getFullYear()} {displayName(p)}</span>
          <span>Built with Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}

/* ============================================================
   THEME 2 — MINIMAL LIGHT
   ============================================================ */
function MinimalLight({ p, demo = false }) {
  const H = demo ? "h2" : "h1";
  const pr = p.profile;
  const [first, last] = splitName(displayName(p));
  let n = 0;
  const num = () => String(++n).padStart(2, "0");
  const bodies = {
    about: (
      <section id="about" className="pl-section pl-about">
        <div className="pl-label">About <span>{num()}</span></div>
        <div className="pl-about-body">
          <p className="pl-lede">{(pr.about || pr.intro).split(".")[0]}.</p>
          <p>{pr.about || pr.intro}</p>
        </div>
      </section>
    ),
    skills: (
      <section id="skills" className="pl-section">
        <div className="pl-label">Skills <span>{num()}</span></div>
        <div className="pl-skills">
          {p.skills.map((s, i) => <span key={i} className="pl-skill">{s.name}</span>)}
        </div>
      </section>
    ),
    projects: (
      <section id="projects" className="pl-section">
        <div className="pl-label">Selected projects <span>{num()}</span></div>
        <div className="pl-projects">
          {p.projects.map((pj, i) => (
            <LinkOut key={i} href={pj.link} className="pl-project">
              <div className="pl-project-top">
                <span className="pl-project-num">{String(i + 1).padStart(2, "0")}</span>
                <span className="pl-project-year">{pj.year || ""}</span>
              </div>
              <h3>{pj.name || "Untitled project"}</h3>
              {pj.tagline && <p className="pl-project-tag">{pj.tagline}</p>}
              <p className="pl-project-desc">{pj.description}</p>
              <div className="pl-project-foot">
                <span>{(pj.tech || []).slice(0, 4).join(" · ")}</span>
                {pj.link && <Icon name="arrowUpRight" size={13} />}
              </div>
            </LinkOut>
          ))}
        </div>
      </section>
    ),
    experience: (
      <section id="experience" className="pl-section">
        <div className="pl-label">Experience <span>{num()}</span></div>
        <div className="pl-timeline">
          {p.experience.map((e, i) => (
            <div key={i} className="pl-tl-row">
              <div className="pl-tl-date">{dateRange(e.start, e.end) || "—"}</div>
              <div className="pl-tl-body">
                <h3>{e.role || "Role"}</h3>
                <p className="pl-tl-org">{e.company}{e.location ? ` · ${e.location}` : ""}</p>
                {e.description && <p className="pl-tl-desc">{e.description}</p>}
                {!!(e.highlights || []).length && (
                  <ul className="pl-bullets">{e.highlights.map((h, j) => <li key={j}>{h}</li>)}</ul>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    ),
    education: (
      <section id="education" className="pl-section">
        <div className="pl-label">Education <span>{num()}</span></div>
        {p.education.map((e, i) => (
          <div key={i} className="pl-edu">
            <h3>{e.degree}</h3>
            <p className="pl-tl-org">{e.school}</p>
            <p className="pl-tl-date">{dateRange(e.start, e.end)}</p>
            {e.details && <p className="pl-tl-desc">{e.details}</p>}
          </div>
        ))}
      </section>
    ),
    certifications: (
      <section id="certifications" className="pl-section">
        <div className="pl-label">Certifications <span>{num()}</span></div>
        {p.certifications.map((c, i) => (
          <div key={i} className="pl-cert">
            <h3>{c.name}</h3>
            <p className="pl-tl-org">{c.issuer}{c.year ? ` · ${c.year}` : ""}</p>
          </div>
        ))}
      </section>
    ),
    achievements: (
      <section id="achievements" className="pl-section">
        <div className="pl-label">Achievements <span>{num()}</span></div>
        <ul className="pl-awards">
          {p.achievements.map((a, i) => (
            <li key={i}>
              <span className="pl-award-year">{a.year || "—"}</span>
              <div>
                <h3>{a.title}</h3>
                {a.detail && <p>{a.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    ),
    publications: (<ExtraSection p={p} type="publications" head={<SectionHead index={num()} label="Publications" />} />),
    research: (<ExtraSection p={p} type="research" head={<SectionHead index={num()} label="Research" />} />),
    leadership: (<ExtraSection p={p} type="leadership" head={<SectionHead index={num()} label="Leadership" />} />),
    extracurricular: (<ExtraSection p={p} type="extracurricular" head={<SectionHead index={num()} label="Activities" />} />),
    contact: (
      <section id="contact" className="pl-contact">
        <p className="pl-label no-num">Contact</p>
        <h2>Let's talk about<br /><em>what you're building.</em></h2>
        {pr.email && <a className="pl-contact-mail" href={`mailto:${pr.email}`}>{pr.email}<Icon name="arrowRight" size={18} /></a>}
        <div className="pl-contact-links">
          {pr.phone && <span>{pr.phone}</span>}
          {pr.location && <span>{pr.location}</span>}
          {pr.links.filter((l) => l.label).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      </section>
    ),
  };

  return (
    <div className="pf-light">
      <header className="pl-header">
        <a href="#top" className="pl-logo">{displayName(p)}</a>
        <nav className="pl-nav">
          {navItems(p).filter((s) => s.id !== "top").map((s) => (
            <a key={s.id} href={`#${s.id}`}>{s.label}</a>
          ))}
        </nav>
        <details className="pf-menu">
          <summary aria-label="Open navigation">Menu</summary>
          <div className="pf-menu-panel">
            {navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
          </div>
        </details>
      </header>

      <main className="pl-main">
        <section id="top" className="pl-hero">
          <p className="pl-kicker">{pr.location || "Available worldwide"} · {pr.title || "Professional"}</p>
          {pr.avatar && <div className="pl-avatar"><img src={pr.avatar} alt={`${displayName(p)} portrait`} /></div>}
          <H className="pl-name">
            {first} {last && <em>{last}</em>}
          </H>
          {pr.intro && <p className="pl-intro">{pr.intro}</p>}
          <div className="pl-hero-foot">
            <div className="pl-links">
              {pr.links.filter((l) => l.label).map((l) => (
                <LinkOut key={l.label} href={linkHref(l)}>{l.label}<Icon name="arrowUpRight" size={11} /></LinkOut>
              ))}
            </div>
            {pr.email && <a className="pl-email" href={`mailto:${pr.email}`}>{pr.email}</a>}
          </div>
        </section>

        {orderedSections(p).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}

        <footer className="pl-footer">
          <span>© {new Date().getFullYear()} {displayName(p)}</span>
          <span>Made with Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}

/* ============================================================
   THEME 3 — CREATIVE DEVELOPER
   ============================================================ */
function CreativeDev({ p, demo = false }) {
  const H = demo ? "h2" : "h1";
  const num = () => "·";
  const pr = p.profile;
  const [first, last] = splitName(displayName(p));
  const ticker = [...p.skills.map((s) => s.name), "OPEN TO WORK", "DESIGN × CODE", "LET'S BUILD"].filter(Boolean);
  const bodies = {
    about: (
      <section id="about" className="pc-section pc-about">
        <span className="pc-label">01 — About</span>
        <p className="pc-about-text">{pr.about || pr.intro}</p>
      </section>
    ),
    projects: (
      <section id="projects" className="pc-section">
        <div className="pc-sec-head">
          <h2>Selected<br />work</h2>
          <span className="pc-label">02 — Projects</span>
        </div>
        <div className="pc-projects">
          {p.projects.map((pj, i) => (
            <LinkOut key={i} href={pj.link} className={`pc-project ${i % 2 ? "flip" : ""}`}>
              <div className="pc-project-visual">
                <span className="pc-project-index">{String(i + 1).padStart(2, "0")}</span>
                <span className="pc-project-year">{pj.year || ""}</span>
              </div>
              <div className="pc-project-body">
                <h3>{pj.name || "Untitled"}</h3>
                {pj.tagline && <p className="pc-project-tag">{pj.tagline}</p>}
                <p className="pc-project-desc">{pj.description}</p>
                <div className="pc-tags">{(pj.tech || []).map((t) => <span key={t}>{t}</span>)}</div>
                {pj.link && <span className="pc-project-link">View project <Icon name="arrowUpRight" size={13} /></span>}
              </div>
            </LinkOut>
          ))}
        </div>
      </section>
    ),
    skills: (
      <section id="skills" className="pc-section">
        <div className="pc-sec-head">
          <h2>Toolkit</h2>
          <span className="pc-label">03 — Skills</span>
        </div>
        <div className="pc-skills">
          {p.skills.map((s, i) => <span key={i} className="pc-skill">{s.name}</span>)}
        </div>
      </section>
    ),
    experience: (
      <section id="experience" className="pc-section">
        <div className="pc-sec-head">
          <h2>Where I've<br />been</h2>
          <span className="pc-label">04 — Experience</span>
        </div>
        <div className="pc-exp">
          {p.experience.map((e, i) => (
            <div key={i} className="pc-exp-row">
              <span className="pc-exp-num">{String(i + 1).padStart(2, "0")}</span>
              <div className="pc-exp-main">
                <h3>{e.role || "Role"}</h3>
                <p className="pc-exp-org">{e.company}{e.location ? ` — ${e.location}` : ""}</p>
              </div>
              <div className="pc-exp-detail">
                <span className="pc-exp-date">{dateRange(e.start, e.end)}</span>
                {e.description && <p>{e.description}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
    ),
    education: (
      <section id="education" className="pc-section">
        <div className="pc-sec-head">
          <h2>Education</h2>
          <span className="pc-label">05 — Learning</span>
        </div>
        {p.education.map((e, i) => (
          <div key={i} className="pc-edu">
            <span className="pc-edu-date">{dateRange(e.start, e.end)}</span>
            <div>
              <h3>{e.degree}</h3>
              <p>{e.school}</p>
              {e.details && <p className="pc-edu-detail">{e.details}</p>}
            </div>
          </div>
        ))}
      </section>
    ),
    certifications: (
      <section id="certifications" className="pc-section">
        <span className="pc-label">06 — Certifications</span>
        <ul className="pc-list">
          {p.certifications.map((c, i) => (
            <li key={i}><span>{c.name}</span><em>{c.issuer} {c.year}</em></li>
          ))}
        </ul>
      </section>
    ),
    achievements: (
      <section id="achievements" className="pc-section">
        <span className="pc-label">07 — Wins</span>
        <ul className="pc-list">
          {p.achievements.map((a, i) => (
            <li key={i}><span>{a.title}</span><em>{a.year}</em></li>
          ))}
        </ul>
      </section>
    ),
    publications: (<ExtraSection p={p} type="publications" head={<SectionHead index={num()} label="Publications" />} />),
    research: (<ExtraSection p={p} type="research" head={<SectionHead index={num()} label="Research" />} />),
    leadership: (<ExtraSection p={p} type="leadership" head={<SectionHead index={num()} label="Leadership" />} />),
    extracurricular: (<ExtraSection p={p} type="extracurricular" head={<SectionHead index={num()} label="Activities" />} />),
    contact: (
      <section id="contact" className="pc-contact">
        <span className="pc-label">08 — Contact</span>
        <h2>Got a project<br />in mind? <span>Let's talk.</span></h2>
        {pr.email && <a className="pc-contact-mail" href={`mailto:${pr.email}`}>{pr.email}</a>}
        <div className="pc-contact-row">
          {pr.phone && <span>{pr.phone}</span>}
          {pr.location && <span>{pr.location}</span>}
          {pr.links.filter((l) => l.label).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
        </div>
      </section>
    ),
  };

  return (
    <div className="pf-creative">
      <header className="pc-header">
        <a href="#top" className="pc-logo">
          <span className="pc-logo-dot" />{displayName(p)}
        </a>
        <nav className="pc-nav">
          {navItems(p).filter((s) => s.id !== "top" && s.id !== "contact").slice(0, 5).map((s) => (
            <a key={s.id} href={`#${s.id}`}>{s.label}</a>
          ))}
        </nav>
        {sectionVisible(p, "contact") && <a href="#contact" className="pc-cta">Say hello <Icon name="arrowUpRight" size={12} /></a>}
        <details className="pf-menu">
          <summary aria-label="Open navigation">Menu</summary>
          <div className="pf-menu-panel">
            {navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
          </div>
        </details>
      </header>

      <div className="pc-ticker">
        <div className="pc-ticker-track">
          {[0, 1].map((k) => (
            <div className="pc-ticker-group" key={k}>
              {ticker.map((t, i) => (
                <span key={i}>{t}<i>✳</i></span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <main className="pc-main">
        <section id="top" className="pc-hero">
          <div className="pc-hero-copy">
            <p className="pc-kicker"><span className="pc-pill">● {pr.location || "Remote"}</span>{pr.title || "Creative developer"}</p>
            {pr.avatar && <div className="pc-avatar"><img src={pr.avatar} alt={`${displayName(p)} portrait`} /></div>}
            <H className="pc-name">
              <span>{first}</span>
              {last && <span className="pc-name-outline">{last}</span>}
            </H>
            {pr.intro && <p className="pc-intro">{pr.intro}</p>}
            <div className="pc-hero-actions">
              {pr.email && <a className="pc-btn" href={`mailto:${pr.email}`}>Start a conversation <Icon name="arrowUpRight" size={14} /></a>}
              <div className="pc-socials">
                {pr.links.filter((l) => l.label).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
              </div>
            </div>
          </div>
          <div className="pc-hero-side">
            <div className="pc-sticker">
              <svg viewBox="0 0 100 100" className="pc-sticker-ring" aria-hidden="true">
                <defs><path id="pcCirc" d="M50,50 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0" /></defs>
                <text><textPath href="#pcCirc">OPEN TO WORK · SHIP IT · OPEN TO WORK · SHIP IT ·</textPath></text>
              </svg>
              <div className="pc-sticker-core">{initials(displayName(p))}</div>
            </div>
            <div className="pc-stat">
              <strong>{projectCount(p)}</strong>
              <span>projects shipped</span>
            </div>
          </div>
        </section>

        {orderedSections(p).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}

        <footer className="pc-footer">
          <span>© {new Date().getFullYear()} {displayName(p)}</span>
          <span>Designed &amp; built with Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}

/* ============================================================
   THEME 4 — CORPORATE PROFESSIONAL
   ============================================================ */
function Corporate({ p, demo = false }) {
  const H = demo ? "h2" : "h1";
  const num = () => "·";
  const pr = p.profile;
  const contacts = [pr.email, pr.phone, pr.location].filter(Boolean);
  const asideTypes = ["skills", "education", "certifications", "contact"];
  const ordered = orderedSections(p);
  const bodies = {
    skills: (
      <section id="skills" className="pco-block">
        <h2>Core Competencies</h2>
        <ul className="pco-skill-list">
          {p.skills.map((s, i) => (
            <li key={i}><span className="pco-skill-dot" />{s.name}</li>
          ))}
        </ul>
      </section>
    ),
    education: (
      <section id="education" className="pco-block">
        <h2>Education</h2>
        {p.education.map((e, i) => (
          <div key={i} className="pco-edu">
            <h3>{e.degree}</h3>
            <p>{e.school}</p>
            <span>{dateRange(e.start, e.end)}</span>
            {e.details && <p className="pco-detail">{e.details}</p>}
          </div>
        ))}
      </section>
    ),
    certifications: (
      <section id="certifications" className="pco-block">
        <h2>Certifications</h2>
        <ul className="pco-cert-list">
          {p.certifications.map((c, i) => (
            <li key={i}>
              <strong>{c.name}</strong>
              <span>{c.issuer}{c.year ? ` · ${c.year}` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
    ),
    publications: (<ExtraSection p={p} type="publications" head={<SectionHead index={num()} label="Publications" />} />),
    research: (<ExtraSection p={p} type="research" head={<SectionHead index={num()} label="Research" />} />),
    leadership: (<ExtraSection p={p} type="leadership" head={<SectionHead index={num()} label="Leadership" />} />),
    extracurricular: (<ExtraSection p={p} type="extracurricular" head={<SectionHead index={num()} label="Activities" />} />),
    contact: (
      <section id="contact" className="pco-block">
        <h2>Contact</h2>
        <ul className="pco-contact-list">
          {pr.email && <li><Icon name="mail" size={13} /><a href={`mailto:${pr.email}`}>{pr.email}</a></li>}
          {pr.phone && <li><Icon name="phone" size={13} /><span>{pr.phone}</span></li>}
          {pr.location && <li><Icon name="pin" size={13} /><span>{pr.location}</span></li>}
        </ul>
      </section>
    ),
    about: (
      <section id="about" className="pco-block pco-profile">
        <h2>Professional Profile</h2>
        <p>{pr.about || pr.intro}</p>
      </section>
    ),
    experience: (
      <section id="experience" className="pco-block">
        <h2>Professional Experience</h2>
        <div className="pco-timeline">
          {p.experience.map((e, i) => (
            <div key={i} className="pco-role">
              <div className="pco-role-head">
                <h3>{e.role || "Role"}</h3>
                <span className="pco-role-date">{dateRange(e.start, e.end)}</span>
              </div>
              <p className="pco-org">{e.company}{e.location ? ` · ${e.location}` : ""}</p>
              {e.description && <p className="pco-desc">{e.description}</p>}
              {!!(e.highlights || []).length && (
                <ul className="pco-bullets">{e.highlights.map((h, j) => <li key={j}>{h}</li>)}</ul>
              )}
            </div>
          ))}
        </div>
      </section>
    ),
    projects: (
      <section id="projects" className="pco-block">
        <h2>Selected Projects</h2>
        <div className="pco-projects">
          {p.projects.map((pj, i) => (
            <div key={i} className="pco-project">
              <div className="pco-project-head">
                <h3>{pj.name || "Project"}</h3>
                <span>{pj.year || ""}</span>
              </div>
              {pj.tagline && <p className="pco-org">{pj.tagline}</p>}
              <p className="pco-desc">{pj.description}</p>
              <p className="pco-tech">{(pj.tech || []).join(" · ")}</p>
              {pj.link && <LinkOut href={pj.link} className="pco-link">View project <Icon name="arrowUpRight" size={11} /></LinkOut>}
            </div>
          ))}
        </div>
      </section>
    ),
    achievements: (
      <section id="achievements" className="pco-block">
        <h2>Achievements &amp; Recognition</h2>
        <ul className="pco-awards">
          {p.achievements.map((a, i) => (
            <li key={i}>
              <span className="pco-award-year">{a.year || ""}</span>
              <div><strong>{a.title}</strong>{a.detail && <p>{a.detail}</p>}</div>
            </li>
          ))}
        </ul>
      </section>
    ),
  };

  return (
    <div className="pf-corp">
      <header className="pco-header" id="top">
        <div className="pco-header-inner">
          <div className="pco-id">
            {pr.avatar && <div className="pco-avatar"><img src={pr.avatar} alt={`${displayName(p)} portrait`} /></div>}
            <div>
              <H>{displayName(p)}</H>
              <p className="pco-title">{pr.title || "Professional"}</p>
            </div>
          </div>
          <ul className="pco-contact">
            {pr.email && <li><Icon name="mail" size={13} />{pr.email}</li>}
            {pr.phone && <li><Icon name="phone" size={13} />{pr.phone}</li>}
            {pr.location && <li><Icon name="pin" size={13} />{pr.location}</li>}
            {pr.links.filter((l) => l.label).slice(0, 3).map((l) => (
              <li key={l.label}><Icon name="link" size={13} /><LinkOut href={linkHref(l)}>{l.label}</LinkOut></li>
            ))}
          </ul>
          <details className="pf-menu">
            <summary aria-label="Open navigation">Menu</summary>
            <div className="pf-menu-panel">
              {navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
            </div>
          </details>
        </div>
      </header>

      <div className="pco-body">
        <aside className="pco-aside">
          {ordered.filter((s) => asideTypes.includes(s.type)).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}
        </aside>

        <main className="pco-main">
          {ordered.filter((s) => !asideTypes.includes(s.type)).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}
        </main>
      </div>

      <footer className="pco-footer">
        <span>{displayName(p)}</span>
        <span>{contacts.slice(0, 2).join("  ·  ")}</span>
      </footer>
    </div>
  );
}

/* ============================================================
   THEME 5 — MODERN GLASS
   ============================================================ */
function ModernGlass({ p, demo = false }) {
  const H = demo ? "h2" : "h1";
  const num = () => "·";
  const pr = p.profile;
  const [first, last] = splitName(displayName(p));
  const bodies = {
    about: (
      <section id="about" className="pg-section">
        <div className="pg-panel pg-about">
          <span className="pg-label">About</span>
          <p>{(pr.about || pr.intro)}</p>
        </div>
      </section>
    ),
    skills: (
      <section id="skills" className="pg-section">
        <div className="pg-sec-head"><h2>Skills &amp; tools</h2><span className="pg-label">{p.skills.length} items</span></div>
        <div className="pg-skills">
          {p.skills.map((s, i) => (
            <span key={i} className="pg-chip">{s.name}{s.category && <em>{s.category}</em>}</span>
          ))}
        </div>
      </section>
    ),
    projects: (
      <section id="projects" className="pg-section">
        <div className="pg-sec-head"><h2>Featured work</h2><span className="pg-label">{projectCount(p)} projects</span></div>
        <div className="pg-projects">
          {p.projects.map((pj, i) => (
            <LinkOut key={i} href={pj.link} className={`pg-project ${i === 0 ? "feature" : ""}`}>
              <div className="pg-project-glow" aria-hidden="true" />
              <span className="pg-project-index">{String(i + 1).padStart(2, "0")}</span>
              <h3>{pj.name || "Untitled"}</h3>
              {pj.tagline && <p className="pg-project-tag">{pj.tagline}</p>}
              <p className="pg-project-desc">{pj.description}</p>
              <div className="pg-tags">{(pj.tech || []).map((t) => <span key={t}>{t}</span>)}</div>
              {pj.link && <span className="pg-project-link">Explore <Icon name="arrowRight" size={13} /></span>}
            </LinkOut>
          ))}
        </div>
      </section>
    ),
    experience: (
      <section id="experience" className="pg-section">
        <div className="pg-sec-head"><h2>Experience</h2></div>
        <div className="pg-panel pg-exp">
          {p.experience.map((e, i) => (
            <div key={i} className="pg-exp-row">
              <div className="pg-exp-meta">
                <span className="pg-exp-date">{dateRange(e.start, e.end)}</span>
                {e.location && <span>{e.location}</span>}
              </div>
              <div className="pg-exp-body">
                <h3>{e.role || "Role"}</h3>
                <p className="pg-exp-org">{e.company}</p>
                {e.description && <p className="pg-exp-desc">{e.description}</p>}
              </div>
            </div>
          ))}
        </div>
      </section>
    ),
    education: (
      <section id="education" className="pg-section">
        <div className="pg-panel">
          <span className="pg-label">Education</span>
          {p.education.map((e, i) => (
            <div key={i} className="pg-edu">
              <h3>{e.degree}</h3>
              <p>{e.school}</p>
              <span>{dateRange(e.start, e.end)}</span>
              {e.details && <p className="pg-small">{e.details}</p>}
            </div>
          ))}
        </div>
      </section>
    ),
    certifications: (
      <section id="certifications" className="pg-section">
        <div className="pg-panel">
          <span className="pg-label">Certifications</span>
          <ul className="pg-cert-list">
            {p.certifications.map((c, i) => (
              <li key={i}><Icon name="award" size={14} /><div><strong>{c.name}</strong><span>{c.issuer} {c.year}</span></div></li>
            ))}
          </ul>
        </div>
      </section>
    ),
    achievements: (
      <section id="achievements" className="pg-section">
        <div className="pg-sec-head"><h2>Achievements</h2></div>
        <div className="pg-awards">
          {p.achievements.map((a, i) => (
            <div key={i} className="pg-panel pg-award">
              <span className="pg-label">{a.year || "—"}</span>
              <h3>{a.title}</h3>
              {a.detail && <p>{a.detail}</p>}
            </div>
          ))}
        </div>
      </section>
    ),
    publications: (<ExtraSection p={p} type="publications" head={<SectionHead index={num()} label="Publications" />} />),
    research: (<ExtraSection p={p} type="research" head={<SectionHead index={num()} label="Research" />} />),
    leadership: (<ExtraSection p={p} type="leadership" head={<SectionHead index={num()} label="Leadership" />} />),
    extracurricular: (<ExtraSection p={p} type="extracurricular" head={<SectionHead index={num()} label="Activities" />} />),
    contact: (
      <section id="contact" className="pg-section">
        <div className="pg-panel pg-contact">
          <span className="pg-label">Contact</span>
          <h2>Let's create something<br /><span>worth sharing.</span></h2>
          {pr.email && <a className="pg-btn pg-btn-lg" href={`mailto:${pr.email}`}>{pr.email}<Icon name="arrowUpRight" size={15} /></a>}
          <div className="pg-contact-row">
            {pr.phone && <span>{pr.phone}</span>}
            {pr.location && <span>{pr.location}</span>}
            {pr.links.filter((l) => l.label).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="pf-glass">
      <div className="pg-bg" aria-hidden="true">
        <span className="pg-orb pg-orb-1" />
        <span className="pg-orb pg-orb-2" />
        <span className="pg-orb pg-orb-3" />
        <span className="pg-grid" />
      </div>

      <header className="pg-header">
        <a href="#top" className="pg-logo"><span className="pg-logo-mark">{initials(displayName(p))}</span>{displayName(p)}</a>
        <nav className="pg-nav">
          {navItems(p).filter((s) => s.id !== "top" && s.id !== "contact").map((s) => (
            <a key={s.id} href={`#${s.id}`}>{s.label}</a>
          ))}
        </nav>
        {sectionVisible(p, "contact") && <a href="#contact" className="pg-btn pg-btn-sm">Get in touch</a>}
        <details className="pf-menu">
          <summary aria-label="Open navigation">Menu</summary>
          <div className="pf-menu-panel">
            {navItems(p).map((item) => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
          </div>
        </details>
      </header>

      <main className="pg-main">
        <section id="top" className="pg-hero">
          <div className="pg-hero-copy">
            <span className="pg-badge"><i />{pr.location || "Open to remote"}</span>
            <H>{first}<br /><span>{last || pr.title}</span></H>
            <p className="pg-title">{pr.title || "Professional"}</p>
            {pr.intro && <p className="pg-intro">{pr.intro}</p>}
            <div className="pg-actions">
              {pr.email && <a className="pg-btn" href={`mailto:${pr.email}`}><Icon name="mail" size={14} />Email me</a>}
              {p.projects[0]?.link && <LinkOut href={p.projects[0].link} className="pg-btn ghost">View latest work <Icon name="arrowUpRight" size={13} /></LinkOut>}
            </div>
          </div>
          <div className="pg-hero-card">
            <div className="pg-avatar">{pr.avatar ? <img src={pr.avatar} alt={`${displayName(p)} portrait`} /> : initials(displayName(p))}</div>
            <div className="pg-card-rows">
              {pr.title && <div><span>Role</span><strong>{pr.title}</strong></div>}
              {pr.location && <div><span>Based</span><strong>{pr.location}</strong></div>}
              {p.skills[0] && <div><span>Focus</span><strong>{p.skills.slice(0, 2).map((s) => s.name).join(", ")}</strong></div>}
              {p.projects.length > 0 && <div><span>Projects</span><strong>{projectCount(p)} shipped</strong></div>}
            </div>
            <div className="pg-card-links">
              {pr.links.filter((l) => l.label).map((l) => <LinkOut key={l.label} href={linkHref(l)}>{l.label}</LinkOut>)}
            </div>
          </div>
        </section>

        {orderedSections(p).map((s) => <Fragment key={s.type}>{bodies[s.type]}</Fragment>)}

        <footer className="pg-footer">
          <span>© {new Date().getFullYear()} {displayName(p)}</span>
          <span>Crafted with Portfolify AI</span>
        </footer>
      </main>
    </div>
  );
}

/* ============================================================
   Dispatcher — applies design tokens per portfolio
   ============================================================ */
const RENDERERS = {
  "minimal-dark": MinimalDark,
  "minimal-light": MinimalLight,
  "creative-dev": CreativeDev,
  corporate: Corporate,
  "modern-glass": ModernGlass,
};

/* The app uses hash routing (#/preview/p/...), so a plain section anchor like
   href="#projects" would be read by the router as the route "projects" and
   show the 404 page. In-page links must scroll without touching the route. */
export function handleSectionAnchor(event) {
  const node = event.target;
  const anchor = node && node.closest ? node.closest("a[href]") : null;
  if (!anchor) return;
  const href = anchor.getAttribute("href") || "";
  if (!href.startsWith("#") || href.startsWith("#/")) return;
  event.preventDefault();
  const raw = href.slice(1);
  if (!raw) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  let id = raw;
  try { id = decodeURIComponent(raw); } catch { /* keep raw */ }
  const target = document.getElementById(id);
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function Portfolio({ p, className = "", demo = false }) {
  if (!p) return null;
  if (p.blueprint?.recipe) ensureReferenceTheme(p);
  const d = resolveDesign(p);
  const style = {
    ...d.tokens,
    "--pf-accent": d.accent,
    "--pf-scale": d.scale,
    ...(d.headingFont ? { "--pf-heading": d.headingFont } : {}),
    ...(d.bodyFont ? { "--pf-body": d.bodyFont } : {}),
    ...(d.radius ? { "--pf-r-sm": d.radius.sm, "--pf-r-md": d.radius.md, "--pf-r-lg": d.radius.lg } : {}),
  };
  const layout = d.layout || p.theme;
  if (layout === "reference" || (layout !== "template" && p.blueprint?.recipe && !p.blueprint?.structureTemplateId && !p.blueprint?.option?.startsWith?.("structure"))) {
    return (
      <div className={`pf-scroll pf-theme-reference ${className}`} style={style} onClick={handleSectionAnchor}>
        <ReferencePortfolio p={p} />
      </div>
    );
  }
  if (layout === "template") {
    return (
      <div className={`pf-scroll pf-theme-template ${className}`} style={style} onClick={handleSectionAnchor}>
        <TemplatePortfolio p={p} />
      </div>
    );
  }
  const Theme = RENDERERS[layout] || MinimalDark;
  return (
    <div className={`pf-scroll pf-theme-${layout} ${className}`} style={style} onClick={handleSectionAnchor}>
      <Theme p={p} demo={demo} />
    </div>
  );
}
