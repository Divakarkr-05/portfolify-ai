import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon, Wordmark } from "./Icons.jsx";
import { Portfolio } from "./Portfolio.jsx";
import { Scaled, LazyMount, Modal, navigate, toast, ConfirmDialog, Toggle, copyText, InitialsAvatar } from "./ui.jsx";
import AIAssistant from "./AIAssistant.jsx";
import { useWorkspace, stats as storeStats, deletePortfolio, duplicatePortfolio, loadDemoWorkspace, updateSettings, resetWorkspace, importWorkspace, exportWorkspace, logActivity, savePortfolio, displayName, startBackup, pushBackup, restoreBackup, disconnectBackup, rotateBackup } from "../lib/store.js";
import { THEMES, ACCENTS, themeById, THEME_COUNT, PALETTES, VARIANT_FONTS, VARIANT_RADII } from "../lib/themes.js";
import { useCustomPalettes, useRoomTotal } from "../lib/customPalettes.js";
import { ThemeBrowser } from "./ThemeGallery.jsx";
import { timeAgo, formatDate, auditPortfolio, demoPortfolio, isUrl } from "../lib/profile.js";
import { api } from "../lib/api.js";
import { publishPortfolio, unpublishPortfolio } from "../lib/publishFlow.js";
import Inspiration from "./Inspiration.jsx";
import Quality from "./Quality.jsx";
import SearchVisibility from "./SearchVisibility.jsx";
import { downloadText } from "../lib/publish.js";

const NAV = [
  { group: "Studio", items: [
    { id: "overview", label: "Overview", icon: "grid" },
    { id: "create", label: "Create portfolio", icon: "plus", accent: true },
    { id: "portfolios", label: "My portfolios", icon: "folder", count: (s) => s.total },
    { id: "templates", label: "Templates", icon: "layout" },
    { id: "references", label: "Reference designs", icon: "globe" },
    { id: "inspiration", label: "Inspiration", icon: "layers" },
  ] },
  { group: "Workspace", items: [
    { id: "seo", label: "Search & visibility", icon: "search" },
    { id: "quality", label: "Portfolio score", icon: "shield" },
    { id: "assistant", label: "AI assistant", icon: "wand" },
    { id: "analytics", label: "Analytics", icon: "chart" },
    { id: "settings", label: "Settings", icon: "settings" },
  ] },
];

const PAGE_META = {
  overview: ["Overview", "Your studio at a glance."],
  portfolios: ["My portfolios", "Every draft and published page in this workspace."],
  templates: ["Templates", "Five real layouts. Preview with your own content."],
  references: ["Reference designs", "Analyse a portfolio you admire, then build an original direction."],
  inspiration: ["Inspiration", "The latest real portfolios, matched to a theme you can build with."],
  quality: ["Portfolio score", "Grade your page, match it to a job posting, and share a live badge."],
  seo: ["Search & visibility", "robots.txt, sitemap, canonicals and Search Console setup."],
  assistant: ["AI assistant", "Writing help grounded in your own facts."],
  analytics: ["Analytics", "Real view data for published portfolios."],
  settings: ["Settings", "Workspace, AI connection and data."],
};

function Sidebar({ section, stats, health }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <a href="#/app/overview" onClick={(e) => { e.preventDefault(); navigate("/app/overview"); }} aria-label="Portfolify AI"><Wordmark /></a>
      </div>
      <div className="sidebar-scroll">
        {NAV.map((g) => (
          <div className="nav-group" key={g.group}>
            <div className="nav-group-label">{g.group}</div>
            {g.items.map((it) => (
              <button key={it.id} className={`nav-item ${section === it.id ? "active" : ""}`} onClick={() => navigate(`/app/${it.id}`)} title={it.label}>
                <Icon name={it.icon} size={17} />
                <span>{it.label}</span>
                {it.count && stats.total > 0 && <span className="count">{it.count(stats)}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="nav-group">
          <div className="nav-group-label">Back</div>
          <button className="nav-item" onClick={() => navigate("/")} title="Public site">
            <Icon name="external" size={17} /><span>Public site</span>
          </button>
        </div>
      </div>
      <div className="sidebar-foot">
        <div className="workspace-card">
          <InitialsAvatar name={displayName(useWorkspace().settings)} />
          <div className="ws-text" style={{ minWidth: 0 }}>
            <div className="ws-name truncate">{useWorkspace().settings.workspaceName}</div>
            <div className="ws-sub">Local workspace</div>
          </div>
        </div>
        <div className={`ai-status ${health?.online && health?.ai?.configured ? "online" : ""}`}>
          <span className="dot" />
          <span>{health?.online ? (health.ai?.configured ? `AI · ${health.ai.model}` : "Server · demo AI") : "Standalone · no server"}</span>
        </div>
      </div>
    </aside>
  );
}

function Topbar({ section, health }) {
  return (
    <div className="topbar">
      <div className="crumbs">
        <span>Workspace</span>
        <span className="sep">/</span>
        <span className="cur">{PAGE_META[section]?.[0] || "Overview"}</span>
      </div>
      <div className="topbar-actions">
        <span className={`chip ${health?.online ? (health.ai?.configured ? "published" : "draft") : "demo"}`} style={{ height: 26 }}>
          <span className="dot" />
          {health ? (health.online ? (health.ai.configured ? "AI connected" : "AI in demo mode") : "Offline copy") : "Checking…"}
        </span>
        <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}><Icon name="plus" size={14} />New portfolio</button>
        <InitialsAvatar name="Guest" size={30} />
      </div>
    </div>
  );
}

/* ---------------- portfolio row ---------------- */
function PortfolioRow({ p, onPublish, onUnpublish, onDelete, onDuplicate }) {
  const audit = auditPortfolio(p);
  return (
    <div className="portfolio-row" onClick={() => navigate(`/app/editor/${p.id}`)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && navigate(`/app/editor/${p.id}`)}>
      <div className="portfolio-thumb">
        <Scaled designWidth={1280} fill>
          <Portfolio p={p} />
        </Scaled>
      </div>
      <div className="portfolio-info">
        <div className="name truncate">{p.name}</div>
        <div className="meta">
          <span>{themeById(p.theme).name}</span>
          <span>·</span>
          <span>{timeAgo(p.updatedAt)}</span>
          {p.source === "demo" && <><span>·</span><span className="mono" style={{ fontSize: 10 }}>demo data</span></>}
        </div>
      </div>
      <span className="mono" style={{ fontSize: 10, color: audit.score > 60 ? "var(--sage)" : "var(--mute)" }}>{audit.score}%</span>
      <span className={`chip ${p.status === "published" ? "published" : "draft"}`} title={p.status === "published" ? (p.seo?.index === false ? "Live but hidden from search engines" : "Live and listed in sitemap.xml") : p.status === "unpublished" ? "Removed from public access and sitemap" : "Private draft"}>
        <span className="dot" />{p.status === "published" ? (p.seo?.index === false ? "published · noindex" : "published") : p.status === "unpublished" ? "unpublished" : "draft"}
      </span>
      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
        <button className="mini-icon" title="Open editor" onClick={() => navigate(`/app/editor/${p.id}`)}><Icon name="edit" size={14} /></button>
        <button className="mini-icon" title="Full preview" onClick={() => navigate(`/preview/p/${p.id}`)}><Icon name="eye" size={14} /></button>
        <button className="mini-icon" title={p.status === "published" ? "Unpublish" : "Publish"} onClick={() => (p.status === "published" ? onUnpublish(p) : onPublish(p))}>
          <Icon name={p.status === "published" ? "x" : "rocket"} size={14} />
        </button>
        <button className="mini-icon" title="Duplicate" onClick={() => onDuplicate(p)}><Icon name="copy" size={14} /></button>
        <button className="mini-icon danger" title="Delete" onClick={() => onDelete(p)}><Icon name="trash" size={14} /></button>
      </div>
    </div>
  );
}

/* ---------------- overview ---------------- */
function Overview({ portfolios, stats, activity, onPublish, onUnpublish, onDelete, onDuplicate, onLoadDemo }) {
  const s = useWorkspace().settings;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const recent = [...portfolios].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const latest = recent[0];
  const published = portfolios.filter((p) => p.status === "published").length;

  return (
    <>
      <div className="welcome">
        <div className="welcome-copy">
          <span className="eyebrow no-rule">Your studio</span>
          <h2 style={{ marginTop: 10 }}>{greeting}, <em>{displayName(s)}.</em></h2>
          <p>
            {portfolios.length
              ? `You have ${portfolios.length} portfolio${portfolios.length > 1 ? "s" : ""} in this workspace${published ? `, ${published} live` : ""}. Pick up where you left off, or start a new one from a resume.`
              : "Start from your resume, type it in, or borrow a design direction from a portfolio you admire. Nothing here needs an account."}
          </p>
          <div className="welcome-actions">
            <button className="btn btn-primary" onClick={() => navigate("/app/create")}><Icon name="plus" size={15} />Create new portfolio</button>
            {!portfolios.length && <button className="btn btn-ghost" onClick={onLoadDemo}>Load demonstration workspace</button>}
            {latest && <button className="btn btn-ghost" onClick={() => navigate(`/app/editor/${latest.id}`)}>Continue “{latest.name}” <Icon name="arrowRight" size={14} /></button>}
          </div>
        </div>
        <div className="welcome-visual" aria-hidden="true">
          <div className="stacked">
            <div className="mini-sheet"><div className="ms-bar" style={{ width: "40%" }} /><div className="ms-bar" /><div className="ms-bar" style={{ width: "70%" }} /><div className="ms-bar" style={{ width: "55%" }} /></div>
            <div className="mini-sheet"><div className="ms-bar" style={{ width: "55%" }} /><div className="ms-bar" /><div className="ms-bar" style={{ width: "80%" }} /><div className="ms-bar" style={{ width: "40%" }} /></div>
            <div className="mini-sheet"><div className="ms-bar hi" /><div className="ms-bar" /><div className="ms-bar" style={{ width: "75%" }} /><div className="ms-bar" style={{ width: "60%" }} /></div>
          </div>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="label"><Icon name="folder" size={13} />Total portfolios</div>
          <div className="value">{String(stats.total).padStart(2, "0")}</div>
          <div className="sub">{stats.total ? `${stats.projects} projects across all portfolios` : "No portfolios yet"}</div>
        </div>
        <div className="stat">
          <div className="label"><Icon name="globe" size={13} />Published</div>
          <div className="value" style={{ color: stats.published ? "var(--sage)" : undefined }}>{String(stats.published).padStart(2, "0")}</div>
          <div className="sub">{stats.published ? "Live and shareable" : "Publish to get a real link"}</div>
        </div>
        <div className="stat">
          <div className="label"><Icon name="edit" size={13} />Drafts</div>
          <div className="value">{String(stats.drafts).padStart(2, "0")}</div>
          <div className="sub">{stats.drafts ? "Saved in this browser" : "Nothing in progress"}</div>
        </div>
      </div>

      <div className="dash-grid">
        <div>
          <div className="section-title">
            <h3>Recent projects</h3>
            {portfolios.length > 0 && <button className="link" onClick={() => navigate("/app/portfolios")}>View all <Icon name="arrowRight" size={12} /></button>}
          </div>
          {recent.length ? (
            recent.map((p) => (
              <PortfolioRow key={p.id} p={p} onPublish={onPublish} onUnpublish={onUnpublish} onDelete={onDelete} onDuplicate={onDuplicate} />
            ))
          ) : (
            <div className="card">
              <div className="empty-state">
                <span className="glyph"><Icon name="folder" size={22} /></span>
                <h3>No portfolios yet</h3>
                <p>Your first portfolio starts with a PDF. Upload a resume and the wizard handles the rest — or load the demonstration workspace to explore.</p>
                <div className="row gap-8">
                  <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>Create portfolio</button>
                  <button className="btn btn-ghost btn-sm" onClick={onLoadDemo}>Load demo data</button>
                </div>
              </div>
            </div>
          )}

          <div className="section-title" style={{ marginTop: 26 }}>
            <h3>Quick actions</h3>
          </div>
          <div className="quick-grid">
            {[
              { icon: "file", label: "Upload a resume", sub: "AI extraction", go: "/app/create" },
              { icon: "edit", label: "Start manually", sub: "Blank profile", go: "/app/create" },
              { icon: "layout", label: "Browse templates", sub: "5 layouts", go: "/app/templates" },
              { icon: "wand", label: "Ask the assistant", sub: "Rewrite copy", go: "/app/assistant" },
            ].map((q) => (
              <button className="quick-action" key={q.label} onClick={() => navigate(q.go)}>
                <span className="q-icon"><Icon name={q.icon} size={14} /></span>
                <span>
                  <span className="q-label" style={{ display: "block" }}>{q.label}</span>
                  <span className="q-sub">{q.sub}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="section-title"><h3>Recent activity</h3></div>
          <div className="card card-pad" style={{ padding: "6px 18px" }}>
            {activity.length ? (
              <div className="activity-list">
                {activity.slice(0, 8).map((a) => (
                  <div className={`activity-item ${a.type}`} key={a.id}>
                    <span className="activity-dot">
                      <Icon name={a.type === "publish" ? "globe" : a.type === "create" ? "plus" : a.type === "export" ? "download" : a.type === "delete" ? "trash" : "edit"} size={12} />
                    </span>
                    <div className="activity-body">
                      <div className="txt">{a.text}</div>
                      <div className="when">{timeAgo(a.ts)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state" style={{ padding: "32px 12px" }}>
                <p>Activity appears here as you create, edit and publish portfolios.</p>
              </div>
            )}
          </div>

          <div className="card card-pad mt-16" style={{ background: "rgba(233,169,63,0.04)", borderColor: "var(--amber-line)" }}>
            <div className="panel-title" style={{ fontSize: 13 }}><span>Portfolio checklist</span><Icon name="spark" size={14} style={{ color: "var(--amber)" }} /></div>
            <p className="field-hint mt-8">
              {latest ? (
                <>“{latest.name}” is {auditPortfolio(latest).score}% complete. {auditPortfolio(latest).missing.length ? `Still missing: ${auditPortfolio(latest).missing.slice(0, 2).map((m) => m.label.toLowerCase()).join(", ")}.` : "Every core field is filled."}</>
              ) : (
                "Recruiters look for three things: a clear title, one strong project, and a way to contact you. Start there."
              )}
            </p>
            {latest && <button className="btn btn-ghost btn-sm mt-12" onClick={() => navigate(`/app/editor/${latest.id}`)}>Open editor <Icon name="arrowRight" size={13} /></button>}
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------- portfolios ---------------- */
function Portfolios({ portfolios, onPublish, onUnpublish, onDelete, onDuplicate, onLoadDemo }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const list = portfolios
    .filter((p) => (filter === "all" ? true : filter === "draft" ? p.status !== "published" : p.status === "published"))
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.profile.name || "").toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{PAGE_META.portfolios[0]}</h1>
          <p>{PAGE_META.portfolios[1]}</p>
        </div>
        <div className="page-actions">
          <div className="field" style={{ width: 220 }}>
            <div style={{ position: "relative" }}>
              <Icon name="search" size={14} style={{ position: "absolute", left: 11, top: 13, color: "var(--mute)" }} />
              <input className="input" style={{ paddingLeft: 32, minHeight: 40 }} placeholder="Search portfolios" value={q} onInput={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}><Icon name="plus" size={14} />New portfolio</button>
        </div>
      </div>

      <div className="filter-row">
        <div className="segmented">
          {[["all", `All (${portfolios.length})`], ["published", `Published (${portfolios.filter((p) => p.status === "published").length})`], ["draft", `Drafts (${portfolios.filter((p) => p.status !== "published").length})`]].map(([v, l]) => (
            <button key={v} className={filter === v ? "active" : ""} onClick={() => setFilter(v)}>{l}</button>
          ))}
        </div>
      </div>

      {list.length ? (
        list.map((p) => <PortfolioRow key={p.id} p={p} onPublish={onPublish} onUnpublish={onUnpublish} onDelete={onDelete} onDuplicate={onDuplicate} />)
      ) : (
        <div className="card">
          <div className="empty-state">
            <span className="glyph"><Icon name={q ? "search" : "folder"} size={22} /></span>
            <h3>{q ? "No matches" : portfolios.length ? "Nothing in this filter" : "Your portfolio shelf is empty"}</h3>
            <p>{q ? `No portfolio matches “${q}”.` : portfolios.length ? "Switch the filter to see your other portfolios." : "Create one from a resume, or load the demonstration workspace to see how a finished portfolio looks."}</p>
            <div className="row gap-8">
              <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>Create portfolio</button>
              {!portfolios.length && <button className="btn btn-ghost btn-sm" onClick={onLoadDemo}>Load demo data</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- templates ---------------- */
function Templates({ portfolios, onUse }) {
  const [theme, setTheme] = useState(THEMES[0].id);
  const [modal, setModal] = useState(null);
  const { palettes: customPalettes } = useCustomPalettes();
  const customCount = customPalettes.length;
  const roomTotal = useRoomTotal(THEMES.length + THEME_COUNT);
  const demo = useMemo(() => demoPortfolio(theme), [theme]);
  // Prefer a real portfolio from the workspace so the grid previews your own
  // content; fall back to the demonstration profile when none exists yet.
  const sample = portfolios?.[0] || null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Templates</h1>
          <p>Preview each layout with demonstration content, then apply it to a new portfolio.</p>
        </div>
        <div className="page-actions">
          <span className="chip demo">Demonstration content</span>
        </div>
      </div>

      <div className="tpl-page-grid">
        {THEMES.map((t, i) => (
          <article className={`tpl-card-lg ${theme === t.id ? "selected" : ""}`} key={t.id}>
            <div className="tpl-thumb" style={{ cursor: "pointer" }} onClick={() => setTheme(t.id)}>
              <div className="tpl-thumb-art" inert>
                <LazyMount style={{ position: "absolute", inset: 0 }}>
                  <Scaled designWidth={1280} fill>
                    <Portfolio p={{ ...demo, theme: t.id }} />
                  </Scaled>
                </LazyMount>
              </div>
              <span className="tpl-badge chip">{t.mode === "dark" ? "Dark" : "Light"}</span>
            </div>
            <div className="tpl-body">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h3>{t.name}</h3>
                <span className="mono" style={{ fontSize: 10, color: "var(--mute-2)" }}>0{i + 1}</span>
              </div>
              <p>{t.description}</p>
              <div className="tpl-swatches">{t.swatches.map((c) => <i key={c} style={{ background: c }} />)}</div>
              <div className="tpl-actions">
                <button className="btn btn-primary btn-sm" onClick={() => onUse(t.id)}>Use template</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal(t.id)}><Icon name="eye" size={13} />Preview</button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="card card-pad mt-24">
        <div className="theme-library-head">
          <div>
            <div className="panel-title">Theme library</div>
            <p className="field-hint">Every layout recomposed across {PALETTES.length + customCount} palettes, {VARIANT_FONTS.length} type systems and {VARIANT_RADII.length} corner styles — every card is a live render, pick one and start from it.</p>
          </div>
          <span className="count">{roomTotal.toLocaleString()} themes</span>
        </div>
        <ThemeBrowser value={theme} onChange={setTheme} limit={18} showSignature sample={sample} />
        <div className="row gap-8 mt-16" style={{ justifyContent: "flex-end" }}>
          <button className="btn btn-primary btn-sm" onClick={() => onUse(theme)}>Start from {themeById(theme).name} <Icon name="arrowRight" size={13} /></button>
        </div>
      </div>
      <div className="card card-pad mt-24">
        <div className="row gap-12" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <div className="panel-title">Already have a portfolio?</div>
            <p className="field-hint">Switch layouts any time from the editor's Design tab — content stays intact.</p>
          </div>
          {portfolios[0] ? (
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/app/editor/${portfolios[0].id}`)}>Open “{portfolios[0].name}” <Icon name="arrowRight" size={13} /></button>
          ) : (
            <span className="field-hint">No portfolios yet.</span>
          )}
        </div>
      </div>

      {modal && (
        <Modal title={THEMES.find((t) => t.id === modal).name} subtitle="Demonstration content — full-page live preview" wide onClose={() => setModal(null)}
          footer={<>
            <button className="btn btn-ghost btn-sm" onClick={() => setModal(null)}>Close</button>
            <button className="btn btn-primary btn-sm" onClick={() => onUse(modal)}>Use this template <Icon name="arrowRight" size={13} /></button>
          </>}>
          <div style={{ border: "1px solid var(--line-2)", borderRadius: 10, overflow: "hidden" }}>
            <div className="preview-toolbar"><span className="url"><Icon name="lock" size={11} />portfolify.ai/p/your-name</span><span className="chip" style={{ height: 22 }}>{THEMES.find((t) => t.id === modal).tagline}</span></div>
            <div style={{ position: "relative", height: "60vh" }}>
              <Scaled designWidth={1280}><Portfolio p={{ ...demo, theme: modal }} /></Scaled>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------------- references ---------------- */
function References() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState({ status: "idle" });
  const [health, setHealth] = useState(null);

  useEffect(() => { api.health().then(setHealth); }, []);

  async function analyze() {
    const v = url.trim();
    if (!v) return;
    if (!/^https?:\/\//i.test(v)) {
      setUrl(`https://${v}`);
    }
    setState({ status: "working" });
    try {
      const res = await api.analyzeReference(/^https?:\/\//i.test(v) ? v : `https://${v}`);
      setState({ status: "done", res });
    } catch (err) {
      setState({ status: "error", error: err.message });
    }
  }

  function useDirection() {
    const a = state.res?.analysis;
    if (!a) return;
    const fontMap = { serif: "serif", mono: "mono", sans: "sans", display: "display" };
    const payload = {
      theme: a.theme_suggestion,
      design: { accent: a.accent || "", headingFont: fontMap[a.heading_font] || "default", radius: a.radius === "soft" ? "soft" : "sharp", scale: 1 },
      url: state.res.facts.final_url,
    };
    sessionStorage.setItem("pf.lastReference", JSON.stringify(payload));
    navigate("/app/create?ref=1");
  }

  const a = state.res?.analysis;
  const f = state.res?.facts;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reference designs</h1>
          <p>Measure a public portfolio's layout, palette and type — then get an original direction.</p>
        </div>
        <span className={`chip ${health?.online ? "" : "demo"}`}><span className="dot" />{health?.online ? (health.ai.configured ? "Server + AI ready" : "Server ready · AI demo") : "Needs the app server"}</span>
      </div>

      <div className="ref-layout">
        <div className="ref-url-box">
          <div className="field">
            <label>Portfolio URL</label>
            <input className="input" placeholder="https://brittanychiang.com" value={url} onInput={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && analyze()} />
            <span className="field-hint">Only public HTTP(S) pages. Internal, private and loopback addresses are rejected before any request is made.</span>
          </div>
          <div className="ref-examples">
            {["brittanychiang.com", "leerob.io", "joshwcomeau.com"].map((u) => (
              <button key={u} className="ref-example" onClick={() => setUrl(`https://${u}`)}>{u}</button>
            ))}
          </div>
          <button className="btn btn-primary btn-block mt-16" onClick={analyze} disabled={state.status === "working" || !url.trim()}>
            {state.status === "working" ? <><span className="spinner dark" />Analysing page…</> : <><Icon name="search" size={14} />Analyse reference</>}
          </button>

          {state.status === "error" && (
            <div className="demo-banner mt-16" style={{ borderColor: "rgba(217,115,95,0.4)" }}>
              <Icon name="alert" size={16} />
              <span><strong>Couldn't analyse that page.</strong> {state.error} Try another URL, or pick a template directly.</span>
            </div>
          )}

          <div className="analysis-block">
            <h4>What we read</h4>
            <div className="kv-row"><span>Page title</span><span>{f?.title ? f.title.slice(0, 28) : "—"}</span></div>
            <div className="kv-row"><span>Sections detected</span><span>{f?.sections ?? "—"}</span></div>
            <div className="kv-row"><span>Navigation links</span><span>{f?.nav_links ?? "—"}</span></div>
            <div className="kv-row"><span>Colour mode</span><span>{f ? (f.dark ? "Dark" : "Light") : "—"}</span></div>
            <div className="kv-row"><span>Page layout</span><span>{f?.page_layout ? ({ split: "Split page", "content-aside": "Content + aside", single: "Single column" }[f.page_layout] || f.page_layout) : "—"}</span></div>
            <div className="kv-row"><span>Typeface</span><span>{f ? (f.heading_font || "System font") : "—"}</span></div>
            <div className="kv-row"><span>Components</span><span>{f ? `${f.cards ?? 0} cards · ${f.buttons ?? 0} buttons` : "—"}</span></div>
            <div className="kv-row"><span>Images on page</span><span>{f?.images ?? "—"}</span></div>
          </div>
          <p className="field-hint mt-12">Pages are rendered in a sandboxed browser (about 10–25 seconds); static fetches time out after 12 seconds and are capped at 1.5 MB. Copy, branding and assets are never reused.</p>
        </div>

        <div className="card card-pad" style={{ minHeight: 380 }}>
          {state.status === "done" ? (
            <>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <div className="panel-title">Design brief</div>
                  <p className="field-hint">{f.title || f.final_url}</p>
                </div>
                <span className={`chip ${state.res.engine === "ai" ? "ai" : "local"}`}>{state.res.engine === "ai" ? "AI synthesis" : "Local heuristics"}</span>
              </div>
              <div className="analysis-block">
                <h4>Mood</h4>
                <p className="small" style={{ color: "var(--paper-2)" }}>{a.mood}</p>
                <p className="field-hint mt-8">{a.summary}</p>
              </div>
              <div className="analysis-block">
                <h4>Palette</h4>
                <div className="palette-row">{(a.palette || []).slice(0, 6).map((c) => <span className="palette-chip" key={c} style={{ background: c }}>{c}</span>)}</div>
              </div>
              <div className="analysis-block">
                <h4>Direction</h4>
                <div className="kv-row"><span>Layout</span><span>{a.layout}</span></div>
                <div className="kv-row"><span>Heading type</span><span>{a.heading_font}</span></div>
                <div className="kv-row"><span>Density</span><span>{a.density}</span></div>
                <div className="kv-row"><span>Theme</span><span>{themeById(a.theme_suggestion)?.name || a.theme_suggestion}</span></div>
                <div className="kv-row"><span>Accent</span><span>{a.accent}</span></div>
              </div>
              <button className="btn btn-primary btn-block mt-16" onClick={useDirection}><Icon name="plus" size={14} />Start a portfolio with this direction</button>
              {a.notes && <p className="field-hint mt-12">{a.notes}</p>}
            </>
          ) : (
            <div className="empty-state" style={{ paddingTop: 70 }}>
              <span className="glyph"><Icon name={state.status === "working" ? "clock" : "globe"} size={22} /></span>
              <h3>{state.status === "working" ? "Reading the page…" : "Nothing analysed yet"}</h3>
              <p>{state.status === "working" ? "Extracting colours, fonts, navigation and section structure." : "Paste a public portfolio URL to get a design brief you can start from. The result is a direction, never a clone."}</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------- analytics ---------------- */
function demoSeries(seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const out = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    out.push({ date: d.toISOString().slice(0, 10), views: Math.round(6 + rnd() * 18 + (13 - i) * 0.8) });
  }
  return out;
}

function BarChart({ data, label }) {
  const max = Math.max(1, ...data.map((d) => d.views));
  return (
    <div className="bar-chart" role="img" aria-label={label}>
      {data.map((d) => (
        <div className="bar-col" key={d.date}>
          <span className="bar-tooltip">{d.views} views · {new Date(d.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <div className={`bar ${d.views ? "" : "empty"}`} style={{ height: `${(d.views / max) * 100}%` }} />
          <span className="x-label">{new Date(d.date).getDate()}</span>
        </div>
      ))}
    </div>
  );
}

function Analytics({ portfolios }) {
  const published = portfolios.filter((p) => p.status === "published" && p.slug);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!published.length) return;
      setLoading(true);
      try {
        const results = await Promise.all(published.map((p) => api.analytics(p.slug).then((r) => ({ ...r, portfolio: p })).catch(() => null)));
        if (cancelled) return;
        const ok = results.filter(Boolean);
        if (!ok.length) throw new Error("offline");
        const daily = Array.from({ length: 14 }, (_, i) => {
          const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10);
          return { date: d, views: ok.reduce((a, r) => a + (r.daily.find((x) => x.date === d)?.views || 0), 0) };
        });
        const sources = {};
        ok.forEach((r) => r.sources.forEach((s) => { sources[s.name] = (sources[s.name] || 0) + s.count; }));
        setData({ total: ok.reduce((a, r) => a + r.views, 0), daily, sources: Object.entries(sources).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count), items: ok });
        setDemo(false);
      } catch {
        if (!cancelled) {
          setData({ total: demoSeries().reduce((a, d) => a + d.views, 0), daily: demoSeries(), sources: [{ name: "linkedin.com", count: 34 }, { name: "Direct", count: 21 }, { name: "github.com", count: 12 }, { name: "x.com", count: 6 }], items: [] });
          setDemo(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [published.map((p) => p.slug).join(",")]);

  const maxSource = Math.max(1, ...(data?.sources || []).map((s) => s.count));
  const recentActivity = useWorkspace().activity.filter((a) => a.type === "publish").slice(0, 5);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p>Views are counted by the app server when someone opens a published portfolio.</p>
        </div>
        <div className="page-actions">
          {published.length > 0 && !demo && <span className="chip published"><span className="dot" />Live data</span>}
          {demo && <span className="chip demo">Demonstration data</span>}
        </div>
      </div>

      {!published.length ? (
        <div className="card">
          <div className="empty-state">
            <span className="glyph"><Icon name="chart" size={22} /></span>
            <h3>No published portfolios yet</h3>
            <p>Analytics only exist once a portfolio is live — every number here would be invented otherwise. Publish a portfolio, then share the link and watch real views arrive.</p>
            <div className="row gap-8">
              {portfolios[0] ? <button className="btn btn-primary btn-sm" onClick={() => navigate(`/app/editor/${portfolios[0].id}`)}>Publish a portfolio</button> : <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>Create a portfolio</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => { setData({ total: demoSeries().reduce((a, d) => a + d.views, 0), daily: demoSeries(), sources: [{ name: "linkedin.com", count: 34 }, { name: "Direct", count: 21 }, { name: "github.com", count: 12 }, { name: "x.com", count: 6 }], items: [] }); setDemo(true); }}>
                Show a demonstration dashboard
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {demo && (
            <div className="demo-banner">
              <Icon name="info" size={16} />
              <span><strong>Demonstration data.</strong> The analytics service didn't respond (is the app server running?), so the numbers below are sample data for layout preview — not real views.</span>
            </div>
          )}
          {loading && !data && <div className="skeleton" style={{ height: 120, marginBottom: 16 }} />}
          {data && (
            <>
              <div className="analytics-hero">
                <div className="stat">
                  <div className="label"><Icon name="eye" size={13} />Total views</div>
                  <div className="value">{data.total}</div>
                  <div className="sub">Across {published.length} published portfolio{published.length > 1 ? "s" : ""}</div>
                </div>
                <div className="stat">
                  <div className="label"><Icon name="chart" size={13} />Last 14 days</div>
                  <div className="value">{data.daily.reduce((a, d) => a + d.views, 0)}</div>
                  <div className="sub">Peak day: {Math.max(...data.daily.map((d) => d.views))} views</div>
                </div>
                <div className="stat">
                  <div className="label"><Icon name="globe" size={13} />Published pages</div>
                  <div className="value">{published.length}</div>
                  <div className="sub">{published[0]?.publishedUrl ? "Live now" : "Status from local record"}</div>
                </div>
                <div className="stat">
                  <div className="label"><Icon name="link" size={13} />Top source</div>
                  <div className="value" style={{ fontSize: 26, lineHeight: 1.3, paddingTop: 8 }}>{data.sources[0]?.name || "—"}</div>
                  <div className="sub">{data.sources[0] ? `${data.sources[0].count} visits` : "No referrers yet"}</div>
                </div>
              </div>

              <div className="chart-card">
                <div className="chart-head">
                  <div>
                    <h3>Visitor trend</h3>
                    <p className="sub">Daily page views · last 14 days{demo ? " · demonstration data" : ""}</p>
                  </div>
                  <div className="legend"><span><i style={{ background: "var(--amber)" }} />Views</span></div>
                </div>
                <BarChart data={data.daily} label="Daily portfolio views for the last 14 days" />
              </div>

              <div className="dash-grid">
                <div className="chart-card" style={{ marginTop: 0 }}>
                  <div className="chart-head"><div><h3>Published portfolios</h3><p className="sub">View counts per page{demo ? " · demonstration" : ""}</p></div></div>
                  {(data.items.length ? data.items : published.map((p) => ({ slug: p.slug, portfolio: p, views: 0 }))).map((r) => (
                    <div className="rank-row" key={r.slug}>
                      <div className="portfolio-thumb" style={{ width: 46, height: 32 }}>
                        <Scaled designWidth={1280} fill><Portfolio p={r.portfolio} /></Scaled>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600 }} className="truncate">{r.portfolio?.name}</div>
                        <div className="field-hint">/p/{r.slug}</div>
                      </div>
                      <span className="mono" style={{ fontSize: 12 }}>{r.views}</span>
                      {!demo && r.portfolio?.publishedUrl && (
                        <button className="mini-icon" onClick={() => window.open(r.portfolio.publishedUrl, "_blank", "noopener")} aria-label="Open"><Icon name="external" size={13} /></button>
                      )}
                    </div>
                  ))}
                </div>

                <div>
                  <div className="chart-card" style={{ marginTop: 0 }}>
                    <div className="chart-head"><div><h3>Traffic sources</h3><p className="sub">Where visitors arrive from</p></div></div>
                    {data.sources.length ? data.sources.map((s) => (
                      <div key={s.name} style={{ padding: "8px 0" }}>
                        <div className="row" style={{ justifyContent: "space-between", fontSize: 12 }}>
                          <span className="truncate" style={{ color: "var(--paper-2)" }}>{s.name}</span>
                          <span className="mono" style={{ fontSize: 11, color: "var(--mute)" }}>{s.count}</span>
                        </div>
                        <div style={{ height: 4, background: "rgba(244,240,232,0.06)", borderRadius: 2, marginTop: 6 }}>
                          <div className="rank-bar" style={{ width: `${(s.count / maxSource) * 100}%` }} />
                        </div>
                      </div>
                    )) : <p className="field-hint">No referrer data recorded yet.</p>}
                  </div>

                  <div className="chart-card">
                    <div className="chart-head"><div><h3>Popular projects</h3></div></div>
                    <p className="field-hint">
                      Project-level clicks aren't instrumented yet, so no ranking is shown rather than a fabricated one. Adding per-link tracking is the next step for this screen.
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

/* ---------------- settings ---------------- */
function Settings({ health, onReset, onRefreshHealth }) {
  const ws = useWorkspace();
  const s = ws.settings;
  const fileRef = useRef(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [restoreCode, setRestoreCode] = useState("");
  const [themeLibrary, setThemeLibrary] = useState(false);

  const [aiCheck, setAiCheck] = useState(null);
  const [checkingAI, setCheckingAI] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  async function refreshHealth() {
    setRefreshing(true);
    try {
      const next = await onRefreshHealth?.();
      if (next) toast(next.online ? "Server status refreshed" : "The app server is still unreachable", next.online ? "ok" : "err");
    } finally {
      setRefreshing(false);
    }
  }
  async function testAI() {
    setCheckingAI(true);
    setAiCheck(null);
    try {
      const res = await api.checkAI();
      setAiCheck(res);
      toast(res.ok ? `AI replied in ${res.latencyMs} ms` : (res.error || "AI check failed"), res.ok ? "ok" : "err");
    } catch (err) {
      setAiCheck({ ok: false, error: err.message || "AI check failed" });
      toast(err.message || "AI check failed", "err");
    } finally {
      setCheckingAI(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>This workspace lives in your browser. No account, no server-side profile.</p>
        </div>
      </div>

      <div className="settings-grid">
        <div className="settings-nav">
          {["Workspace", "AI connection", "Data", "Backup & sync", "About"].map((x, i) => (
            <button key={x} className={i === 0 ? "active" : ""} onClick={() => document.getElementById(`set-${i}`)?.scrollTo?.({ top: 0 })}>{x}</button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="settings-panel" id="set-0">
            <h3>Workspace</h3>
            <p>Names used across the dashboard and in greetings.</p>
            <div className="grid-2 mt-16">
              <div className="field">
                <label>Workspace name</label>
                <input className="input" value={s.workspaceName} onInput={(e) => updateSettings({ workspaceName: e.target.value })} />
              </div>
              <div className="field">
                <label>Your name (optional)</label>
                <input className="input" placeholder="Guest" value={s.ownerName === "Guest" ? "" : s.ownerName} onInput={(e) => updateSettings({ ownerName: e.target.value || "Guest" })} />
              </div>
            </div>
            <div className="setting-row mt-16">
              <div>
                <div className="s-label">Default theme for new portfolios</div>
                <div className="s-desc">Applied when you start a portfolio without choosing a template.</div>
              </div>
              <div className="row gap-8" style={{ alignItems: "center" }}>
                <select className="select" style={{ width: 210 }} value={s.defaultTheme} onChange={(e) => updateSettings({ defaultTheme: e.target.value })}>
                  {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  {themeById(s.defaultTheme) && !THEMES.some((t) => t.id === s.defaultTheme) && (
                    <option value={s.defaultTheme}>{themeById(s.defaultTheme).name}</option>
                  )}
                </select>
                <button className="btn btn-ghost btn-sm" onClick={() => setThemeLibrary(true)}>
                  All {(THEMES.length + THEME_COUNT).toLocaleString()} rooms
                </button>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Sample data banner</div>
                <div className="s-desc">Show a notice when a portfolio contains labelled demonstration content.</div>
              </div>
              <Toggle on={s.showSampleBanner} onChange={(v) => updateSettings({ showSampleBanner: v })} label="Sample data banner" />
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Reduce motion</div>
                <div className="s-desc">Stops theme animations and transitions across the app and previews.</div>
              </div>
              <Toggle on={s.reducedMotion} onChange={(v) => updateSettings({ reducedMotion: v })} label="Reduce motion" />
            </div>
          </section>

          <section className="settings-panel" id="set-1">
            <h3>AI connection</h3>
            <p>The AI provider is configured on the server, never in this browser. Keys are read from server environment variables.</p>
            <div className="setting-row mt-16">
              <div>
                <div className="s-label">Service status</div>
                <div className="s-desc">{health == null ? "Checking server status…" : health.online ? `Backend online · ${health.storage} storage` : "The app server isn't reachable from this page."}</div>
              </div>
              <div className="row gap-8" style={{ alignItems: "center" }}>
                <span className={`chip ${health?.ai?.configured ? "published" : "draft"}`}><span className="dot" />{health == null ? "Checking" : health.online ? (health.ai?.configured ? "Connected" : "Demo mode") : "Offline"}</span>
                <button className="btn btn-ghost btn-xs" disabled={refreshing || !onRefreshHealth} onClick={refreshHealth}>{refreshing ? "Checking…" : "Retry"}</button>
              </div>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Model</div>
                <div className="s-desc">Used for resume extraction, reference synthesis and writing assistance.</div>
              </div>
              <span className="mono" style={{ fontSize: 12, color: "var(--paper-2)" }}>{health?.ai?.model || "—"}</span>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Live model check</div>
                <div className="s-desc">
                  {aiCheck
                    ? aiCheck.ok
                      ? `Verified · ${aiCheck.model} replied in ${aiCheck.latencyMs} ms: “${aiCheck.reply || "OK"}”`
                      : `Not verified · ${aiCheck.error || "The provider did not answer."}`
                    : "Makes one tiny real model call. A configured key alone is not proof that the provider is reachable."}
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" disabled={checkingAI || !health?.online} onClick={testAI}>
                {checkingAI ? "Testing…" : "Test connection"}
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Assistant behaviour</div>
                <div className="s-desc">When the model is unavailable, the assistant labels its output “Demo” and uses templates instead. It never claims to have called a model.</div>
              </div>
              <span className="chip local">Honest fallback</span>
            </div>
          </section>

          <section className="settings-panel" id="set-2">
            <h3>Data</h3>
            <p>Everything in this workspace is stored locally in this browser. Publishing and an optional workspace backup are the only actions that store content on a server.</p>
            <div className="setting-row mt-16">
              <div>
                <div className="s-label">Export workspace</div>
                <div className="s-desc">Download all portfolios and activity as JSON.</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => { downloadText("portfolify-workspace.json", exportWorkspace(), "application/json"); toast("Workspace exported"); }}>
                <Icon name="download" size={13} />Export JSON
              </button>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Import workspace</div>
                <div className="s-desc">Replace the current workspace with a previously exported file.</div>
              </div>
              <>
                <input ref={fileRef} type="file" accept="application/json" style={{ display: "none" }} onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const n = importWorkspace(await f.text());
                    toast(`Imported ${n} portfolio${n === 1 ? "" : "s"}`, "ok");
                  } catch (err) {
                    toast(err.message || "That file couldn't be imported", "err");
                  }
                }} />
                <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}><Icon name="upload" size={13} />Import JSON</button>
              </>
            </div>
            <div className="setting-row">
              <div>
                <div className="s-label">Reset workspace</div>
                <div className="s-desc">Deletes every portfolio and activity entry from this browser. Published pages stay on the server until unpublished.</div>
              </div>
              <button className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}><Icon name="trash" size={13} />Reset</button>
            </div>
          </section>

          <section className="settings-panel" id="set-3">
            <h3>Backup &amp; sync</h3>
            <p>Optional. A sync code backs this workspace up to the server so you can restore it on another device — no email or password needed. Anyone with the code can read the backup, so treat it like a password.</p>
            {s.syncCode ? (
              <>
                <div className="setting-row mt-16">
                  <div style={{ minWidth: 0 }}>
                    <div className="s-label">Your sync code</div>
                    <div className="mono" style={{ fontSize: 14, letterSpacing: "0.06em", marginTop: 6, wordBreak: "break-all" }}>{s.syncCode}</div>
                    <div className="s-desc">Last backup: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString() : "never"}</div>
                  </div>
                  <div className="row gap-8">
                    <button className="btn btn-ghost btn-sm" onClick={() => { copyText(s.syncCode); toast("Sync code copied", "ok"); }}><Icon name="copy" size={13} />Copy</button>
                    <button className="btn btn-primary btn-sm" onClick={async () => {
                      const res = await pushBackup();
                      toast(res ? "Workspace backed up" : "Backup failed — is the server reachable?", res ? "ok" : "err");
                    }}>Back up now</button>
                    <button className="btn btn-ghost btn-sm" onClick={async () => {
                      try {
                        const next = await rotateBackup();
                        copyText(next);
                        toast(`Sync code rotated — the old code no longer works. New code: ${next}`, "ok");
                      } catch (err) {
                        toast(err.message || "Could not rotate the sync code", "err");
                      }
                    }}>Rotate</button>
                  </div>
                </div>
                <div className="setting-row">
                  <div>
                    <div className="s-label">Automatic backup</div>
                    <div className="s-desc">Sends a copy a few seconds after every change.</div>
                  </div>
                  <Toggle on={s.autoBackup} onChange={(v) => updateSettings({ autoBackup: v })} label="Automatic backup" />
                </div>
                <div className="setting-row">
                  <div>
                    <div className="s-label">Stop using this code</div>
                    <div className="s-desc">Disconnects this browser and deletes the server copy.</div>
                  </div>
                  <button className="btn btn-danger btn-sm" onClick={async () => {
                    const code = s.syncCode;
                    if (!code) return;
                    try {
                      await api.deleteBackup(code);
                      disconnectBackup();
                      toast("Backup disconnected and deleted", "info");
                    } catch (err) {
                      // Keep the code locally if the server copy could not be
                      // deleted, otherwise the user would lose the only way to
                      // revoke it.
                      toast(err.message || "Could not delete the server backup; the sync code was kept", "err");
                    }
                  }}>Disconnect</button>
                </div>
              </>
            ) : (
              <div className="setting-row mt-16">
                <div>
                  <div className="s-label">Create a sync code</div>
                  <div className="s-desc">Stores this workspace on the server under a private code you can type on any device.</div>
                </div>
                <button className="btn btn-primary btn-sm" onClick={async () => {
                  try {
                    const code = await startBackup();
                    toast(`Backup created · code ${code}`, "ok");
                  } catch (err) {
                    toast(err.message || "Could not create a backup", "err");
                  }
                }}>Create code</button>
              </div>
            )}
            <div className="setting-row">
              <div>
                <div className="s-label">Restore from a sync code</div>
                <div className="s-desc">Replaces this browser's workspace with the backed-up copy.</div>
              </div>
              <div className="row gap-8">
                <input className="input" style={{ width: 200 }} placeholder="Paste sync code" value={restoreCode} onInput={(e) => setRestoreCode(e.target.value.trim())} />
                <button className="btn btn-ghost btn-sm" disabled={restoreCode.length < 8} onClick={async () => {
                  try {
                    const n = await restoreBackup(restoreCode);
                    setRestoreCode("");
                    toast(`Restored ${n} portfolio${n === 1 ? "" : "s"}`, "ok");
                  } catch (err) {
                    toast(err.message || "That code didn't work", "err");
                  }
                }}>Restore</button>
              </div>
            </div>
            <p className="field-hint mt-16">Backups contain drafts and the edit keys for published links. Deleting the backup does not affect published pages.</p>
          </section>

          <section className="settings-panel" id="set-4">
            <h3>About this build</h3>
            <p>Portfolify AI · MVP · {new Date().getFullYear()}</p>
            <div className="mt-16" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {[
                ["Frontend", "Preact + hand-written CSS, bundled with esbuild"],
                ["Backend", "FastAPI · PyMuPDF · httpx + BeautifulSoup"],
                ["AI", "OpenAI-compatible provider, server-side only"],
                ["Storage", "IndexedDB drafts · MySQL for published pages"],
              ].map(([k, v]) => (
                <div key={k} className="card card-pad" style={{ padding: 16 }}>
                  <div className="mono" style={{ fontSize: 9.5, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--mute)" }}>{k}</div>
                  <div style={{ fontSize: 12.5, marginTop: 6, color: "var(--paper-2)" }}>{v}</div>
                </div>
              ))}
            </div>
            <p className="field-hint mt-16">
              No accounts, OTP or user management in this MVP — as specified. Integrations (auth, Postgres, object storage) are isolated behind the API layer for a later version.
            </p>
          </section>
        </div>
      </div>

      {themeLibrary && (
        <Modal title="Default theme" subtitle={`${(THEMES.length + THEME_COUNT).toLocaleString()} rooms · pick a default for new portfolios`} wide onClose={() => setThemeLibrary(false)}
          footer={<button className="btn btn-ghost btn-sm" onClick={() => setThemeLibrary(false)}>Done</button>}>
          <ThemeBrowser value={s.defaultTheme} onChange={(id) => updateSettings({ defaultTheme: id })} />
        </Modal>
      )}
      {confirmReset && (
        <ConfirmDialog
          title="Reset the whole workspace?"
          body="Every portfolio draft, published record and activity entry stored in this browser will be removed. This cannot be undone."
          confirmLabel="Reset workspace"
          onClose={() => setConfirmReset(false)}
          onConfirm={() => { resetWorkspace(); onReset?.(); toast("Workspace reset", "info"); }}
        />
      )}
    </>
  );
}

/* ---------------- assistant page ---------------- */
function AssistantPage({ portfolios }) {
  const [selected, setSelected] = useState(portfolios[0]?.id || "");
  const p = portfolios.find((x) => x.id === selected);
  const [draft, setDraft] = useState(p);

  useEffect(() => setDraft(p), [selected]);

  function apply(task, value) {
    if (!draft) return;
    let next = { ...draft };
    if (task === "headline") next.profile = { ...draft.profile, title: value.replace(/^["“]|["”]$/g, "").slice(0, 120) };
    else if (task === "about") next.profile = { ...draft.profile, about: value };
    else if (task === "summary") next.profile = { ...draft.profile, intro: value };
    else if (task === "project" && draft.projects[0]) next.projects = draft.projects.map((x, i) => (i === 0 ? { ...x, description: value } : x));
    else if (task === "experience" && draft.experience[0]) next.experience = draft.experience.map((x, i) => (i === 0 ? { ...x, description: value } : x));
    setDraft(next);
    savePortfolio(next);
    logActivity("edit", `Applied an assistant suggestion to “${next.name}”`);
    toast("Saved to “" + next.name + "”");
  }

  if (!portfolios.length) {
    return (
      <>
        <div className="page-head"><div><h1>AI assistant</h1><p>Writing help grounded in your own facts.</p></div></div>
        <div className="card">
          <div className="empty-state">
            <span className="glyph"><Icon name="wand" size={22} /></span>
            <h3>The assistant needs a portfolio to work from</h3>
            <p>Create a portfolio first — then the assistant can help with headlines, About sections, project rewrites and gap analysis.</p>
            <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>Create a portfolio</button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>AI assistant</h1>
          <p>Suggestions are grounded in the facts of the selected portfolio. Accept, edit or ignore them.</p>
        </div>
        <div className="page-actions">
          <select className="select" style={{ width: 250 }} value={selected} onChange={(e) => setSelected(e.target.value)}>
            {portfolios.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.25fr 0.75fr", gap: 16, alignItems: "start" }}>
        <AIAssistant open portfolio={draft || p} onApply={apply} mode="page" />
        <div className="card card-pad">
          <div className="panel-title">Working from</div>
          <div className="row gap-12 mt-12">
            <InitialsAvatar name={draft?.profile.name} size={38} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{draft?.profile.name || "Unnamed"}</div>
              <div className="field-hint">{draft?.profile.title || "No title yet"}</div>
            </div>
          </div>
          <div className="analysis-block">
            <h4>What it can see</h4>
            <div className="kv-row"><span>Skills</span><span>{draft?.skills.length}</span></div>
            <div className="kv-row"><span>Projects</span><span>{draft?.projects.length}</span></div>
            <div className="kv-row"><span>Experience</span><span>{draft?.experience.length}</span></div>
            <div className="kv-row"><span>Completeness</span><span>{auditPortfolio(draft || p).score}%</span></div>
          </div>
          <p className="field-hint mt-16">Accepted suggestions are saved to the portfolio immediately. Continue editing in the live editor for colour and layout changes.</p>
          <button className="btn btn-ghost btn-sm btn-block mt-12" onClick={() => navigate(`/app/editor/${p.id}`)}>Open in editor <Icon name="arrowRight" size={13} /></button>
        </div>
      </div>
    </>
  );
}

/* ---------------- shell ---------------- */
export default function Dashboard({ section }) {
  const ws = useWorkspace();
  const stats = storeStats();
  const [health, setHealth] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const meta = PAGE_META[section] || PAGE_META.overview;

  useEffect(() => {
    api.health(true).then(setHealth);
    const t = setInterval(() => api.health(true).then(setHealth), 45000);
    return () => clearInterval(t);
  }, [section]);

  async function publish(p) {
    try {
      const { res, slug, usedNewAddress } = await publishPortfolio(p, { ...p, status: "published" });
      savePortfolio({ ...p, slug, editKey: res.editKey || p.editKey, status: "published", publishedUrl: res.url, publishedAt: p.publishedAt || Date.now(), lastPublish: Date.now() }, { touch: false });
      logActivity("publish", `Published “${p.name}”`, p.id);
      toast(usedNewAddress ? "That address was taken — published to a new link" : "Published — link copied to your clipboard", usedNewAddress ? "info" : "ok");
      copyText(res.url);
    } catch (err) {
      toast(err.message || "Publishing needs the app server", "err");
    }
  }

  async function unpublish(p) {
    try {
      await unpublishPortfolio(p);
      savePortfolio({ ...p, status: "unpublished", publishedUrl: "" }, { touch: false });
      logActivity("unpublish", `Unpublished “${p.name}”`, p.id);
      toast("Portfolio unpublished", "info");
    } catch (err) {
      toast(err.message || "Could not unpublish", "err");
    }
  }

  function duplicate(p) {
    const copy = duplicatePortfolio(p.id);
    if (copy) toast(`Duplicated as “${copy.name}”`);
  }

  function loadDemo() {
    loadDemoWorkspace();
    toast("Demonstration workspace loaded — every sample field is labelled", "ok");
  }

  const handlers = {
    onPublish: publish,
    onUnpublish: unpublish,
    onDelete: (p) => setConfirm(p),
    onDuplicate: duplicate,
    onLoadDemo: loadDemo,
  };

  return (
    <div className="app">
      <Sidebar section={section} stats={stats} health={health} />
      <div className="app-main">
        <Topbar section={section} health={health} />
        <main className="app-content">
          <div className="app-content-inner">
            {section === "overview" && <Overview portfolios={ws.portfolios} stats={stats} activity={ws.activity} {...handlers} />}
            {section === "portfolios" && <Portfolios portfolios={ws.portfolios} {...handlers} />}
            {section === "templates" && <Templates portfolios={ws.portfolios} onUse={(theme) => navigate(`/app/create?theme=${theme}`)} />}
            {section === "references" && <References />}
          {section === "inspiration" && <Inspiration onUse={(theme) => navigate(`/app/create?theme=${theme}`)} />}
            {section === "analytics" && <Analytics portfolios={ws.portfolios} />}
            {section === "settings" && <Settings health={health} onRefreshHealth={async () => { const next = await api.health(true); setHealth(next); return next; }} />}
            {section === "assistant" && <AssistantPage portfolios={ws.portfolios} />}
            {section === "quality" && <Quality />}
            {section === "seo" && <SearchVisibility />}
            {!["overview", "portfolios", "templates", "references", "analytics", "settings", "assistant", "quality", "seo"].includes(section) && (
              <div className="card"><div className="empty-state"><h3>{meta[0]}</h3><p>{meta[1]}</p><button className="btn btn-primary btn-sm" onClick={() => navigate("/app/overview")}>Back to overview</button></div></div>
            )}
          </div>
        </main>
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Delete “${confirm.name}”?`}
          body={confirm.status === "published" || confirm.status === "unpublished" ? "This permanently deletes the published page, so its link stops working and the URL is removed from sitemap.xml, and removes the draft from this browser." : "This removes the private draft from this browser. It was never published, so nothing was publicly accessible. This cannot be undone."}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm.slug) {
              try {
                await api.deletePublished(confirm.slug, confirm.editKey);
              } catch (err) {
                if (err.status !== 404) toast(`Local copy removed, but the published page could not be deleted: ${err.message}`, "err");
              }
            }
            deletePortfolio(confirm.id);
            toast("Portfolio deleted", "info");
          }}
        />
      )}
    </div>
  );
}
