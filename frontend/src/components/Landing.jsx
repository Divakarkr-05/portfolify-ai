import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Portfolio } from "./Portfolio.jsx";
import { Icon, Wordmark } from "./Icons.jsx";
import { LazyMount, Scaled, navigate, useReveal } from "./ui.jsx";
import { THEMES, THEME_COUNT, themeById, ALL_THEMES, PALETTES, VARIANT_FONTS, VARIANT_RADII } from "../lib/themes.js";
import { useRoomTotal } from "../lib/customPalettes.js";
import { ThemeCard } from "./ThemeGallery.jsx";
import { demoPortfolio } from "../lib/profile.js";

const DEMO = demoPortfolio();

function scrollToId(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - 70;
  window.scrollTo({ top, behavior: "smooth" });
}

function BrowserFrame({ p, children, url = "portfolify.ai/p/your-name", tall = false }) {
  return (
    <div className="browser-card" style={tall ? { position: "relative", width: "100%", inset: "auto", transform: "none" } : undefined}>
      <div className="browser-bar">
        <i /><i /><i />
        <div className="url"><Icon name="lock" size={8} />{url}</div>
      </div>
      <div className="browser-view">
        {children || (
          <Scaled designWidth={1280} fill>
            <Portfolio p={p} demo />
          </Scaled>
        )}
      </div>
    </div>
  );
}

const FAQS = [
  {
    q: "Do I need to create an account?",
    a: "No. Portfolify AI is built for speed: you can start immediately, and your work is saved in this browser's local storage. Accounts and cloud sync are on the roadmap, not in this version.",
  },
  {
    q: "How does the resume extraction work?",
    a: "Upload a PDF and the server reads its text, then a language model maps it into structured fields: name, skills, projects, experience, education and links. It is instructed to use only what appears in your resume. Every field stays editable, and you review everything before anything is generated.",
  },
  {
    q: "Will it invent experience I don't have?",
    a: "No. The extraction prompt forbids invented employers, dates, metrics or awards, and the writing assistant works from the facts in your portfolio. When something is missing, it stays blank and editable rather than being filled with fiction.",
  },
  {
    q: "Are the five themes really different?",
    a: "Yes — they are five separate layouts, not recolours. Each has its own structure, type system and interaction model, from a developer-focused dark layout to a formal two-column corporate design and a glassmorphic gradient layout.",
  },
  {
    q: "What happens when I publish?",
    a: "Publishing sends your portfolio to the server, which stores it and returns a live, shareable link. You can update it, unpublish it, or export a standalone HTML file that works without any server at all.",
  },
  {
    q: "Can I use a reference website?",
    a: "Paste a public portfolio URL and the analyser measures its layout, palette, typography and section structure, then proposes an original design direction inspired by it. It never copies copy, branding or assets — and private or internal addresses are blocked.",
  },
  {
    q: "Does the AI assistant need a special setup?",
    a: "The server connects to an AI provider through its own credentials, which never reach your browser. If no provider is configured, the assistant clearly switches to a labelled demo mode with template-based suggestions instead of pretending to be a model.",
  },
];

function HeroVisual() {
  return (
    <div className="transform" aria-hidden="true">
      <div className="transform-stage">
        <div className="doc-card">
          <div className="doc-scan" />
          <div className="doc-label"><span>RESUME.PDF</span><span>1 / 1</span></div>
          <div className="doc-name">Aarav Mehta</div>
          <div className="doc-role">Full-stack developer</div>
          <div className="doc-rule" />
          <div className="doc-line dark w60" />
          <div className="doc-line w92" /><div className="doc-line w80" /><div className="doc-line w45" />
          <div className="doc-rule" />
          <div className="doc-line dark w45" />
          <div className="doc-line w92" /><div className="doc-line w80" />
          <div className="doc-skill">
            <i className="on" /><i className="on" /><i /><i /><i className="on" /><i />
          </div>
          <div className="doc-line w60" style={{ marginTop: "9px" }} />
        </div>

        <div className="beam" />

        <div className="browser-card">
          <div className="browser-bar">
            <i /><i /><i />
            <div className="url"><Icon name="lock" size={8} />portfolify.ai/p/aarav-mehta</div>
          </div>
          <div className="browser-view">
            <Scaled designWidth={1280} fill>
              <Portfolio p={DEMO} demo />
            </Scaled>
          </div>
        </div>

        <div className="float-chip c1"><Icon name="wand" size={13} />14 fields extracted</div>
        <div className="float-chip c3"><Icon name="palette" size={13} />Minimal Dark</div>
        <div className="float-chip c2"><Icon name="globe" size={13} />Published · live</div>
      </div>
    </div>
  );
}

export default function Landing() {
  const [stuck, setStuck] = useState(false);
  const [tab, setTab] = useState(THEMES[0].id);
  const [q, setQ] = useState("");
  const roomTotal = useRoomTotal(THEMES.length + THEME_COUNT);
  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return ALL_THEMES.slice(0, 12);
    return ALL_THEMES.filter((t) => {
      const hay = `${t.name} ${t.tagline} ${(t.tags || []).join(" ")}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 12);
  }, [q]);
  const [openFaq, setOpenFaq] = useState(0);
  useReveal();

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const active = THEMES.find((t) => t.id === tab);

  return (
    <div className="site">
      <div className="site-glow" />
      <header className={`site-nav ${stuck ? "stuck" : ""}`}>
        <div className="container site-nav-inner">
          <a href="#/" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-label="Portfolify AI home">
            <Wordmark />
          </a>
          <nav className="site-nav-links">
            <a href="#product" onClick={(e) => { e.preventDefault(); scrollToId("product"); }}>Product</a>
            <a href="#how" onClick={(e) => { e.preventDefault(); scrollToId("how"); }}>How it works</a>
            <a href="#templates" onClick={(e) => { e.preventDefault(); scrollToId("templates"); }}>Templates</a>
            <a href="#/app/inspiration" onClick={(e) => { e.preventDefault(); navigate("/app/inspiration"); }}>Inspiration</a>
            <a href="#faq" onClick={(e) => { e.preventDefault(); scrollToId("faq"); }}>FAQ</a>
          </nav>
          <div className="site-nav-actions">
            <button className="btn btn-quiet btn-sm" onClick={() => navigate("/app/overview")}>Open workspace</button>
            <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>Get Started <Icon name="arrowRight" size={14} /></button>
          </div>
        </div>
      </header>

      <section className="hero container">
        <div className="hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">AI portfolio studio</span>
            <h1>
              <span className="line">Your Portfolio.</span>
              <span className="line"><em>Built by AI.</em></span>
              <span className="line">Ready to Impress.</span>
            </h1>
            <p className="hero-sub">
              Transform your resume, experience and ideas into a stunning professional portfolio in minutes. No coding required.
            </p>
            <div className="hero-actions">
              <button className="btn btn-primary btn-lg" onClick={() => navigate("/app/create")}>
                Get Started <Icon name="arrowRight" size={16} />
              </button>
              <button className="btn btn-ghost btn-lg" onClick={() => scrollToId("templates")}>
                Explore Templates
              </button>
            </div>
            <div className="hero-trust">
              <span><Icon name="check" size={13} />No sign-up</span>
              <span><Icon name="check" size={13} />Works with your PDF</span>
              <span><Icon name="check" size={13} />Export or publish anytime</span>
            </div>
          </div>
          <HeroVisual />
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[0, 1].map((k) => (
            <div key={k} style={{ display: "flex", gap: "44px" }}>
              {["Resume PDF in", "14 structured fields out", "Five real layouts", "Live editor", "Shareable link", "Standalone export", "No code"].map((t) => (
                <span className="marquee-item" key={t + k}>{t}</span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ---------- product demo ---------- */}
      <section className="section container" id="product">
        <div className="section-head reveal">
          <div>
            <span className="eyebrow">Product demonstration</span>
            <h2>One resume.<br />Five different <em>rooms.</em></h2>
          </div>
          <p>
            The same extracted content, rendered live by each theme. Switch between them below — every layout is a real, working template, not a screenshot.
          </p>
        </div>

        <div className="demo-card reveal">
          <div className="demo-toolbar">
            <div className="demo-tabs" role="tablist" aria-label="Portfolio themes">
              {THEMES.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
            <div className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/preview/${tab}`)}>
              Open full preview <Icon name="external" size={13} />
            </button>
          </div>
          <div className="demo-stage">
            <div className="browser-view">
              <Scaled designWidth={1280} fill>
                <Portfolio p={{ ...DEMO, theme: tab }} demo />
              </Scaled>
            </div>
          </div>
          <div className="demo-foot">
            <span className="chip"><span className="dot" />{active.mode === "dark" ? "Dark" : "Light"} theme</span>
            <span>{active.tagline} — {active.description}</span>
            <div className="spacer" />
            <span className="mono" style={{ fontSize: 10.5 }}>Demonstration data</span>
          </div>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section className="section container" id="how">
        <div className="section-head reveal">
          <div>
            <span className="eyebrow">How it works</span>
            <h2>From PDF to <em>published</em><br />in four moves.</h2>
          </div>
          <p>A guided wizard handles the extraction, the layout decision and the first draft. You stay in control of every word.</p>
        </div>
        <div className="steps-grid reveal">
          {[
            { n: "01", t: "Bring your story", d: "Upload a resume PDF, type it in manually, or start from a reference site you admire. Each path leads to the same structured profile.", bars: [22, 40, 30, 52, 36, 48] },
            { n: "02", t: "Review the extraction", d: "Name, skills, projects, experience, education, links — pulled into editable fields. Nothing is invented; gaps stay blank for you to fill.", bars: [44, 28, 50, 34, 58, 42] },
            { n: "03", t: "Choose a room", d: "Preview five genuinely different layouts with your own content before committing. Change your mind later in one click.", bars: [30, 52, 38, 60, 44, 30] },
            { n: "04", t: "Edit, publish, share", d: "Fine-tune copy and colour in the live editor, then publish to a real URL or export a standalone HTML file.", bars: [50, 36, 54, 28, 46, 58] },
          ].map((s) => (
            <div className="step" key={s.n}>
              <span className="step-num">{s.n}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <div className="step-visual">
                {s.bars.map((h, i) => <span className="bar" key={i} style={{ height: `${h}px` }} />)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- features ---------- */}
      <section className="section container">
        <div className="section-head reveal">
          <div>
            <span className="eyebrow">Capabilities</span>
            <h2>Everything a portfolio<br />needs. <em>Nothing it doesn't.</em></h2>
          </div>
          <p>Built as a real product workflow — extraction, design, editing, delivery — not a demo with dead buttons.</p>
        </div>

        <div className="bento reveal">
          <div className="bento-cell b-a">
            <div className="f-icon"><Icon name="wand" /></div>
            <h3>Resume intelligence that respects your facts</h3>
            <p>PDF text is read server-side and mapped into 14 structured fields by a language model instructed never to invent experience. Every field is yours to edit before generation.</p>
            <div className="extract-demo">
              <div className="extract-pane">
                <div><span className="k">EXPERIENCE →</span></div>
                <div><span className="v">SWE Intern · Zephyr Labs</span></div>
                <div><span className="v">May – Jul 2026</span></div>
                <div><span className="k">SKILLS →</span></div>
                <div><span className="v">TypeScript, React,</span></div>
                <div><span className="v">FastAPI, PostgreSQL</span></div>
              </div>
              <span className="extract-arrow"><Icon name="arrowRight" /></span>
              <div className="extract-pane">
                <div><span className="k">role:</span> <span className="v amber">"SWE Intern"</span></div>
                <div><span className="k">company:</span> <span className="v amber">"Zephyr Labs"</span></div>
                <div><span className="k">start:</span> <span className="v amber">"May 2026"</span></div>
                <div><span className="k">end:</span> <span className="v amber">"Jul 2026"</span></div>
                <div><span className="k">skills[3]:</span> <span className="v amber">array</span></div>
              </div>
            </div>
          </div>

          <div className="bento-cell b-b">
            <div className="f-icon"><Icon name="palette" /></div>
            <h3>Five real layouts</h3>
            <p>Separate structures, not recolours.</p>
            <div className="token-row">
              {["#0c0c0d", "#f2f04e", "#faf7f0", "#13294b", "#8f7cf6"].map((c) => (
                <span className="token-swatch" key={c} style={{ background: c }} />
              ))}
            </div>
          </div>

          <div className="bento-cell b-c">
            <div className="f-icon"><Icon name="layout" /></div>
            <h3>Live editor</h3>
            <p>Edit text, colour, type and section order while the preview updates beside you. Desktop and mobile views included.</p>
          </div>

          <div className="bento-cell b-d">
            <div className="f-icon"><Icon name="globe" /></div>
            <h3>Real publishing</h3>
            <p>Published portfolios get a live URL you can share — not a mock link.</p>
            <div className="mini-url"><Icon name="lock" size={12} /><span>…/p/your-name</span><span className="cur" /></div>
          </div>

          <div className="bento-cell b-e">
            <div className="f-icon"><Icon name="spark" /></div>
            <h3>AI writing assistant</h3>
            <p>Headlines, About sections, project rewrites and gap analysis — suggestions you accept, reject or edit.</p>
            <div className="spark-line">
              <svg viewBox="0 0 200 54" preserveAspectRatio="none">
                <path d="M2 44 L24 38 L46 41 L68 26 L90 30 L112 16 L134 22 L156 10 L178 14 L198 4" />
              </svg>
            </div>
          </div>

          <div className="bento-cell b-f">
            <div className="f-icon"><Icon name="link" /></div>
            <h3>Reference-inspired design</h3>
            <p>Paste a public portfolio URL. The analyser measures palette, typography, navigation and section rhythm, then proposes an original direction. Private addresses are blocked.</p>
          </div>

          <div className="bento-cell b-g">
            <div className="f-icon"><Icon name="shield" /></div>
            <h3>Yours to take</h3>
            <p>Work is stored in your browser until you publish. Export a standalone HTML file, or the whole workspace as JSON.</p>
          </div>
          <div className="bento-cell b-h">
            <div className="bento-split">
              <div>
                <div className="f-icon"><Icon name="star" /></div>
                <h3>A score you can act on</h3>
                <p>
                  Every portfolio is graded out of 100 across story, proof, credentials, contact and structure — with the exact fixes
                  that recover the most points. Paste a job posting to see which requirements you already cover, which you do not,
                  and the words to add only where they are true.
                </p>
              </div>
              <div className="landing-score-demo" aria-hidden="true">
                <div className="score-ring good" style={{ width: 118, height: 118 }}>
                  <svg width="118" height="118" viewBox="0 0 118 118">
                    <circle cx="59" cy="59" r="50" className="score-track" strokeWidth="9" fill="none" />
                    <circle cx="59" cy="59" r="50" className="score-arc" strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray="308 314" transform="rotate(-90 59 59)" />
                  </svg>
                  <div className="score-center"><strong>98</strong><span>grade A+</span></div>
                </div>
                <div className="landing-badge">
                  <span className="lb-label">portfolio score</span><span className="lb-value">98/100</span>
                </div>
                <div className="landing-qr">QR</div>
              </div>
            </div>
          </div>
        </div>

        <div className="theme-explorer reveal" id="theme-search">
          <div className="section-head" style={{ marginBottom: 18 }}>
            <div>
              <span className="eyebrow">Theme search</span>
              <h2 style={{ fontSize: 44 }}>Find your <em>exact</em> look.</h2>
            </div>
            <p>Search by palette, typeface, corner style or layout. Every result is a real theme — open it to walk through it live.</p>
          </div>
          <div className="landing-search">
            <Icon name="search" size={18} />
            <input
              value={q}
              onInput={(e) => setQ(e.target.value)}
              placeholder={`Search ${roomTotal.toLocaleString()} themes — try "ember serif", "glass", "mono sharp"`}
              aria-label="Search themes"
            />
            {q ? <button className="tg-clear" onClick={() => setQ("")} aria-label="Clear search">×</button> : <span className="hint">{roomTotal.toLocaleString()} themes</span>}
          </div>
          <div className="theme-results">
            {results.map((t) => (
              <ThemeCard key={t.id} t={t} onSelect={(id) => navigate(`/preview/${id}`)} />
            ))}
          </div>
          {!results.length && (
            <p className="muted" style={{ textAlign: "center", padding: "24px 0" }}>No theme matches "{q}". Try a palette name like <em>ocean</em>, <em>lilac</em> or <em>ember</em>.</p>
          )}
          <div style={{ textAlign: "center", marginTop: 20 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate("/app/templates")}>Browse the full library <Icon name="arrowRight" size={13} /></button>
          </div>
        </div>
      </section>

      {/* ---------- templates ---------- */}
      <section className="section container" id="templates">
        <div className="section-head reveal">
          <div>
            <span className="eyebrow">Templates</span>
            <h2>Choose the room<br />that sounds like <em>you.</em></h2>
          </div>
          <p>Every card below is rendered from the same demonstration profile, live. Behind them: <strong>{roomTotal.toLocaleString()} themes</strong> — each layout recomposed with {PALETTES.length} palettes, {VARIANT_FONTS.length} type systems and {VARIANT_RADII.length} corner styles. Hover to look closer; open to walk through it.</p>
        </div>
        <div className="tpl-grid reveal">
          {THEMES.map((t, i) => (
            <article className={`tpl-card ${i < 2 ? "wide" : ""}`} key={t.id}>
              <button
                type="button"
                className="tpl-thumb tpl-thumb-btn"
                aria-label={`Open preview of the ${t.name} theme`}
                onClick={() => navigate(`/preview/${t.id}`)}
              >
                {/* the miniature is decorative: inert keeps its links out of the tab order */}
                <div className="tpl-thumb-art" inert>
                  <LazyMount style={{ position: "absolute", inset: 0 }}>
                    <Scaled designWidth={1280} fill>
                      <Portfolio p={{ ...DEMO, theme: t.id }} demo />
                    </Scaled>
                  </LazyMount>
                </div>
                <span className="tpl-thumb-overlay">
                  <span className="btn btn-light btn-xs">Open preview <Icon name="arrowUpRight" size={12} /></span>
                </span>
              </button>
              <div className="tpl-meta">
                <div>
                  <h3>{t.name}</h3>
                  <p>{t.best}</p>
                  <div className="tpl-swatches">
                    {t.swatches.map((c) => <i key={c} style={{ background: c }} />)}
                  </div>
                </div>
                <span className="num">0{i + 1}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- benefits ---------- */}
      <section className="section container">
        <div className="benefits reveal">
          <div className="benefit">
            <div className="who">For students &amp; graduates</div>
            <h3>Your coursework,<br />taken seriously.</h3>
            <ul>
              <li><Icon name="check" size={15} />Turn class projects and internships into case studies that read like work, not homework.</li>
              <li><Icon name="check" size={15} />The light and corporate themes were designed for first recruiters — scannable in under a minute.</li>
              <li><Icon name="check" size={15} />Start with nothing but a PDF. The wizard asks only for what is missing.</li>
            </ul>
            <p className="b-foot">No domain, no hosting, no build tools to learn.</p>
          </div>
          <div className="benefit">
            <div className="who">For professionals &amp; freelancers</div>
            <h3>A portfolio that keeps<br />up with your work.</h3>
            <ul>
              <li><Icon name="check" size={15} />Edit a project or switch layouts without rebuilding the site by hand.</li>
              <li><Icon name="check" size={15} />The AI assistant tightens descriptions while keeping every fact and figure yours.</li>
              <li><Icon name="check" size={15} />Publish to a live link, or export HTML you fully own and host anywhere.</li>
            </ul>
            <p className="b-foot">Built for people whose portfolio is a working document.</p>
          </div>
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section className="section container narrow" id="faq">
        <div className="section-head reveal" style={{ marginBottom: 30 }}>
          <div>
            <span className="eyebrow">FAQ</span>
            <h2>Questions, <em>answered.</em></h2>
          </div>
        </div>
        <div className="faq reveal">
          {FAQS.map((f, i) => (
            <div className={`faq-item ${openFaq === i ? "open" : ""}`} key={f.q}>
              <button className="faq-q" aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? -1 : i)}>
                {f.q}
                <span className="plus"><Icon name="plus" size={13} /></span>
              </button>
              <div className="faq-a"><div className="faq-a-inner">{f.a}</div></div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- cta ---------- */}
      <section className="section container" style={{ paddingTop: 20 }}>
        <div className="cta-band reveal">
          <h2>Your experience deserves<br />a better <em>front door.</em></h2>
          <p>Start with the resume you already have. Finish with a portfolio you can send today.</p>
          <div className="cta-actions">
            <button className="btn btn-primary btn-lg" onClick={() => navigate("/app/create")}>Create my portfolio <Icon name="arrowRight" size={16} /></button>
            <button className="btn btn-ghost btn-lg" onClick={() => navigate("/preview/minimal-dark")}>See a live example</button>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand">
              <Wordmark />
              <p>Your experience. Your story. Your portfolio. Powered by AI — and by you.</p>
            </div>
            <div className="footer-col">
              <h4>Product</h4>
              <button onClick={() => navigate("/app/create")}>Create a portfolio</button>
              <button onClick={() => navigate("/app/templates")}>Templates</button>
              <button onClick={() => navigate("/app/references")}>Reference analysis</button>
              <button onClick={() => navigate("/app/analytics")}>Analytics</button>
            </div>
            <div className="footer-col">
              <h4>Learn</h4>
              <a href="#how" onClick={(e) => { e.preventDefault(); scrollToId("how"); }}>How it works</a>
              <a href="#faq" onClick={(e) => { e.preventDefault(); scrollToId("faq"); }}>FAQ</a>
              <a href="#product" onClick={(e) => { e.preventDefault(); scrollToId("product"); }}>Product demo</a>
            </div>
            <div className="footer-col">
              <h4>Workspace</h4>
              <button onClick={() => navigate("/app/overview")}>Dashboard</button>
              <button onClick={() => navigate("/app/settings")}>Settings</button>
              <button onClick={() => navigate("/app/assistant")}>AI assistant</button>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Portfolify AI · A portfolio studio MVP</span>
            <span>Built with care. Demonstration content is labelled wherever it appears.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
