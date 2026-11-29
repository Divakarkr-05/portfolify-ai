import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { render } from "preact";
import { Icon } from "./Icons.jsx";
import { Portfolio } from "./Portfolio.jsx";
import { Scaled, Modal, navigate, toast, copyText, ConfirmDialog, Toggle } from "./ui.jsx";
import {
  ProfileFields,
  LinksEditor,
  SkillsEditor,
  ProjectsEditor,
  ExperienceEditor,
  EducationEditor,
  CertificationsEditor,
  AchievementsEditor,
  PublicationsEditor,
  ResearchEditor,
  LeadershipEditor,
  ExtracurricularEditor,
  CertificatesPanel,
} from "./Editors.jsx";
import { getPortfolio, savePortfolio, logActivity, deletePortfolio, useWorkspace } from "../lib/store.js";
import { THEMES, ACCENTS, FONT_STACKS, BACKGROUND_PRESETS, themeById, THEME_COUNT, randomVariant } from "../lib/themes.js";
import { ThemeBrowser, ThemeGalleryModal } from "./ThemeGallery.jsx";
import SeoPanel from "./SeoPanel.jsx";
import StyleCapture from "./StyleCapture.jsx";
import { useRoomTotal } from "../lib/customPalettes.js";
import { auditPortfolio, SECTION_DEFS, uid } from "../lib/profile.js";
import { seoDefaults, seoLengthStatus } from "../lib/seo.js";
import { api } from "../lib/api.js";
import { publishPortfolio, unpublishPortfolio } from "../lib/publishFlow.js";
import { exportPortfolioHtml } from "../lib/publish.js";
import AIAssistant from "./AIAssistant.jsx";

const CONTENT_GROUPS = [
  { id: "profile", label: "Profile", icon: "user" },
  { id: "links", label: "Links", icon: "link" },
  { id: "skills", label: "Skills", icon: "spark" },
  { id: "projects", label: "Projects", icon: "grid" },
  { id: "experience", label: "Experience", icon: "briefcase" },
  { id: "education", label: "Education", icon: "cap" },
  { id: "certifications", label: "Certifications", icon: "award" },
  { id: "achievements", label: "Achievements", icon: "trophy" },
  { id: "publications", label: "Publications", icon: "file" },
  { id: "research", label: "Research", icon: "search" },
  { id: "leadership", label: "Leadership", icon: "user" },
  { id: "extracurricular", label: "Activities", icon: "spark" },
  { id: "search", label: "Search & sharing", icon: "search" },
];

/* Renders the live portfolio inside a real 390px-wide browsing context, so
   @media queries evaluate at the phone viewport instead of the desktop one. */
function MobileFrame({ children }) {
  const ref = useRef(null);
  const [doc, setDoc] = useState(null);
  useEffect(() => {
    const frame = ref.current;
    const d = frame.contentDocument;
    d.open();
    d.write('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /><style>html,body{margin:0;padding:0;background:#000;}#root{min-height:100vh;}</style></head><body><div id="root"></div></body></html>');
    d.close();
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
      const copy = node.cloneNode(true);
      if (copy.tagName === "LINK") copy.href = node.href;
      d.head.appendChild(copy);
    });
    setDoc(d);
  }, []);
  useEffect(() => {
    if (doc) render(children, doc.getElementById("root"));
  }, [doc, children]);
  return <iframe ref={ref} className="mobile-preview-frame" title="Mobile portfolio preview" />;
}

function useDebouncedSave(portfolio, setSaveState) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveState("saving");
    const t = setTimeout(() => {
      const saved = savePortfolio(portfolio);
      setSaveState("saved");
      // keep a published copy in sync
      if (saved.status === "published" && saved.slug) {
        api.publish(saved.slug, saved, saved.editKey).catch(() => {
          /* server unavailable — the local draft is still saved */
        });
      }
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolio]);
}

export default function Editor({ id, onExit }) {
  useWorkspace();
  const existing = getPortfolio(id);
  const [p, setP] = useState(existing);
  const roomTotal = useRoomTotal(THEMES.length + THEME_COUNT);
  const [tab, setTab] = useState("content");
  const [open, setOpen] = useState({ profile: true, projects: false });
  const [device, setDevice] = useState("desktop");
  const [saveState, setSaveState] = useState("saved");
  const [aiOpen, setAiOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);
  const [dragId, setDragId] = useState(null);
  const [pub, setPub] = useState({ status: existing?.status === "published" ? "published" : "idle", url: existing?.publishedUrl || "", error: "" });
  const [health, setHealth] = useState(null);
  const [pdfState, setPdfState] = useState("idle");

  useEffect(() => {
    api.health().then(setHealth);
  }, []);

  useDebouncedSave(p, setSaveState);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (p) {
          savePortfolio(p);
          setSaveState("saved");
          toast("Draft saved to this browser");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p]);

  if (!existing || !p) {
    return (
      <div className="app" style={{ display: "grid", placeItems: "center" }}>
        <div className="empty-state">
          <span className="glyph"><Icon name="folder" /></span>
          <h3>This portfolio doesn't exist</h3>
          <p>It may have been deleted, or the link is out of date.</p>
          <button className="btn btn-primary btn-sm" onClick={onExit}>Back to dashboard</button>
        </div>
      </div>
    );
  }

  const update = (patch, snapshot = true) => {
    if (snapshot) {
      setHistory((h) => [...h.slice(-29), p]);
      setFuture([]);
    }
    setP({ ...p, ...patch });
  };

  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [p, ...f].slice(0, 30));
    setP(prev);
    toast("Reverted one step", "info");
  };

  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-29), p]);
    setP(next);
    toast("Restored one step", "info");
  };

  const resetDesign = () => {
    setHistory((h) => [...h.slice(-29), p]);
    setFuture([]);
    setP({ ...p, design: { accent: "", headingFont: "default", radius: "default", density: "default", scale: 1 } });
    toast("Design reset to the theme defaults", "info");
  };

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (key === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const audit = auditPortfolio(p);

  const applySuggestion = (task, value) => {
    setHistory((h) => [...h.slice(-29), p]);
    setFuture([]);
    if (task === "headline") setP({ ...p, profile: { ...p.profile, title: value.replace(/^["“]|["”]$/g, "").slice(0, 120) } });
    else if (task === "about") setP({ ...p, profile: { ...p.profile, about: value } });
    else if (task === "summary") setP({ ...p, profile: { ...p.profile, intro: value } });
    else if (task === "project" && p.projects[0]) {
      const cleaned = value.split("\n").filter((l) => !l.startsWith("(") && !/^rationale/i.test(l)).join("\n").replace(/^(Improved|Version:?)\s*/i, "").trim();
      setP({ ...p, projects: p.projects.map((x, i) => (i === 0 ? { ...x, description: cleaned || x.description } : x)) });
    } else if (task === "experience" && p.experience[0]) {
      setP({ ...p, experience: p.experience.map((x, i) => (i === 0 ? { ...x, description: value.split("\n\n")[0].slice(0, 800) } : x)) });
    }
  };

  async function doPublish() {
    setPub((x) => ({ ...x, status: "working", error: "" }));
    try {
      const { res, slug, usedNewAddress } = await publishPortfolio(p, {
        ...p,
        status: "published",
        publishedAt: Date.now(),
        publishedUrl: "",
      });
      const next = { ...p, slug, editKey: res.editKey || p.editKey, status: "published", publishedUrl: res.url, publishedAt: p.publishedAt || Date.now(), lastPublish: Date.now() };
      setP(next);
      savePortfolio(next, { touch: false });
      setPub({ status: "published", url: res.url, error: "" });
      logActivity("publish", `Published “${next.name}” to ${res.url}`);
      toast(usedNewAddress ? "That address was taken — published to a new link" : "Published — the link is live", usedNewAddress ? "info" : "ok");
    } catch (err) {
      setPub({ status: "error", url: "", error: err.message });
    }
  }

  async function doUnpublish() {
    setPub((x) => ({ ...x, status: "working" }));
    try {
      await unpublishPortfolio(p);
      const next = { ...p, status: "unpublished", publishedUrl: "" };
      setP(next);
      savePortfolio(next, { touch: false });
      setPub({ status: "idle", url: "", error: "" });
      logActivity("unpublish", `Unpublished “${next.name}”`);
      toast("Portfolio unpublished — the link now shows an 'unpublished' page", "info");
    } catch (err) {
      setPub({ status: "error", error: err.message });
    }
  }

  async function doExport() {
    try {
      await exportPortfolioHtml(p);
      toast("Standalone HTML downloaded — open it anywhere", "ok");
      logActivity("export", `Exported “${p.name}” as a standalone page`);
    } catch (err) {
      toast(err.message || "Export failed", "err");
    }
  }

  async function doExportPdf() {
    setPdfState("working");
    try {
      const blob = await api.exportPdf(p);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(p.name || "portfolio").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "portfolio"}-resume.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast("PDF résumé downloaded", "ok");
      logActivity("export", `Exported “${p.name}” as a PDF résumé`);
    } catch (err) {
      toast(err.message || "PDF export failed — try Export HTML instead", "err");
    } finally {
      setPdfState("idle");
    }
  }

  function addSection(def) {
    update({ sections: [...p.sections, { id: uid("sec"), type: def.type, label: def.label, visible: true }] });
    toast(`“${def.label}” section added`, "ok");
  }

  function removeSection(id) {
    const s = p.sections.find((x) => x.id === id);
    update({ sections: p.sections.filter((x) => x.id !== id) });
    toast(`“${s?.label || "Section"}” removed — undo with Ctrl+Z`, "info");
  }

  function moveSection(idx, dir) {
    const sections = [...p.sections];
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    [sections[idx], sections[target]] = [sections[target], sections[idx]];
    update({ sections });
  }

  function onDropSection(targetId) {
    if (!dragId || dragId === targetId) return;
    const sections = [...p.sections];
    const from = sections.findIndex((s) => s.id === dragId);
    const to = sections.findIndex((s) => s.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = sections.splice(from, 1);
    sections.splice(to, 0, moved);
    update({ sections });
    setDragId(null);
  }

  const themeName = themeById(p.theme).name;
  const [gallery, setGallery] = useState(false);
  const hiddenCount = p.sections.filter((s) => !s.visible).length;

  return (
    <div className="editor">
      <header className="editor-top">
        <button className="icon-btn bordered" onClick={onExit} title="Back to dashboard" aria-label="Back to dashboard"><Icon name="arrowLeft" size={16} /></button>
        <div className="editor-name">
          <input
            value={p.name}
            aria-label="Portfolio name"
            onInput={(e) => update({ name: e.target.value }, false)}
          />
          <span className={`chip ${p.status === "published" ? "published" : "draft"}`} style={{ height: 22 }} title={p.status === "unpublished" ? "Removed from public access and sitemap" : p.status === "published" ? "Live and listed in sitemap.xml" : "Private — not on the public web"}>
            <span className="dot" />{p.status === "published" ? (p.seo?.index === false ? "Published · noindex" : "Published · indexed") : p.status === "unpublished" ? "Unpublished" : "Draft · private"}
          </span>
        </div>
        <span className={`save-state ${saveState}`}><span className="dot" />{saveState === "saving" ? "Saving…" : "Saved locally"}</span>

        <div className="spacer" />

        <div className="segmented" style={{ marginRight: 4 }}>
          <button className={device === "desktop" ? "active" : ""} onClick={() => setDevice("desktop")} title="Desktop preview"><Icon name="monitor" size={14} />Desktop</button>
          <button className={device === "tablet" ? "active" : ""} onClick={() => setDevice("tablet")} title="Tablet preview"><Icon name="tablet" size={14} />Tablet</button>
          <button className={device === "mobile" ? "active" : ""} onClick={() => setDevice("mobile")} title="Mobile preview"><Icon name="mobile" size={14} />Mobile</button>
        </div>
        <button className="icon-btn bordered" onClick={undo} disabled={!history.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" size={16} /></button>
        <button className="icon-btn bordered" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" size={16} /></button>
        <button className="icon-btn bordered" onClick={() => navigate(`/preview/p/${p.id}`)} title="Open full-page preview" aria-label="Full preview"><Icon name="eye" size={16} /></button>
        <button className="icon-btn bordered" onClick={doExportPdf} disabled={pdfState === "working"} title="Export a PDF résumé" aria-label="Export PDF"><Icon name="file" size={16} /></button>
        <button className="btn btn-ghost btn-sm" onClick={doExport}><Icon name="download" size={14} />Export HTML</button>
        <button className="btn btn-primary btn-sm" onClick={() => setPublishOpen(true)}>
          <Icon name={p.status === "published" ? "refresh" : "rocket"} size={14} />
          {p.status === "published" ? "Update live" : p.status === "unpublished" ? "Publish again" : "Publish"}
        </button>
      </header>

      <div className="editor-body">
        <aside className="editor-panel">
          <div className="editor-tabs" role="tablist">
            <button role="tab" className={`editor-tab ${tab === "content" ? "active" : ""}`} onClick={() => setTab("content")}><Icon name="edit" size={13} />Content</button>
            <button role="tab" className={`editor-tab ${tab === "design" ? "active" : ""}`} onClick={() => setTab("design")}><Icon name="palette" size={13} />Design</button>
            <button role="tab" className={`editor-tab ${tab === "sections" ? "active" : ""}`} onClick={() => setTab("sections")}><Icon name="layers" size={13} />Sections</button>
          </div>

          <div className="editor-panel-body">
            {tab === "content" && (
              <div>
                <div className="row gap-8" style={{ marginBottom: 14, justifyContent: "space-between" }}>
                  <span className="field-hint">Changes save automatically.</span>
                  <span className="chip" style={{ height: 22 }}>{audit.score}% complete</span>
                </div>
                {CONTENT_GROUPS.map((g) => {
                  const isOpen = open[g.id];
                  const counts = { profile: 1, links: p.profile.links.length, skills: p.skills.length, projects: p.projects.length, experience: p.experience.length, education: p.education.length, certifications: p.certifications.length, achievements: p.achievements.length, publications: (p.publications || []).length, research: (p.research || []).length, leadership: (p.leadership || []).length, extracurricular: (p.extracurricular || []).length, search: p.seo?.index === false ? "noindex" : "index" };
                  return (
                    <div className={`acc-group ${isOpen ? "open" : ""}`} key={g.id}>
                      <button className="acc-head" onClick={() => setOpen({ ...open, [g.id]: !isOpen })} aria-expanded={isOpen}>
                        <span className="g-icon"><Icon name={g.icon} size={12} /></span>
                        {g.label}
                        <span className="mono" style={{ fontSize: 10, color: "var(--mute-2)", marginLeft: "auto" }}>{counts[g.id]}</span>
                        <span className="chev"><Icon name="chevronRight" size={13} /></span>
                      </button>
                      {isOpen && (
                        <div className="acc-body">
                          {g.id === "profile" && (
                            <div className="profile-columns">
                              <ProfileFields profile={p.profile} onChange={(profile) => update({ profile }, false)} />
                              <CertificatesPanel items={p.certifications} onChange={(certifications) => update({ certifications }, false)} />
                            </div>
                          )}
                          {g.id === "links" && <LinksEditor links={p.profile.links} onChange={(links) => update({ profile: { ...p.profile, links } }, false)} />}
                          {g.id === "skills" && <SkillsEditor items={p.skills} onChange={(skills) => update({ skills }, false)} />}
                          {g.id === "projects" && <ProjectsEditor items={p.projects} onChange={(projects) => update({ projects })} />}
                          {g.id === "experience" && <ExperienceEditor items={p.experience} onChange={(experience) => update({ experience })} />}
                          {g.id === "education" && <EducationEditor items={p.education} onChange={(education) => update({ education })} />}
                          {g.id === "certifications" && <CertificationsEditor items={p.certifications} onChange={(certifications) => update({ certifications }, false)} />}
                          {g.id === "achievements" && <AchievementsEditor items={p.achievements} onChange={(achievements) => update({ achievements })} />}
                          {g.id === "publications" && <PublicationsEditor items={p.publications || []} onChange={(publications) => update({ publications })} />}
                          {g.id === "research" && <ResearchEditor items={p.research || []} onChange={(research) => update({ research })} />}
                          {g.id === "leadership" && <LeadershipEditor items={p.leadership || []} onChange={(leadership) => update({ leadership })} />}
                          {g.id === "extracurricular" && <ExtracurricularEditor items={p.extracurricular || []} onChange={(extracurricular) => update({ extracurricular })} />}
                          {g.id === "search" && <SeoPanel p={p} update={update} onOpenPublish={() => setPublishOpen(true)} />}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button className="btn btn-ghost btn-sm btn-block mt-12" onClick={() => setAiOpen(true)}>
                  <Icon name="wand" size={14} />Ask the AI assistant for help
                </button>
              </div>
            )}

            {tab === "design" && (
              <div>
                <div className="design-row">
                  <div className="theme-library-head" style={{ marginBottom: 10 }}>
                    <label style={{ margin: 0 }}>Theme</label>
                    <span className="count">{roomTotal.toLocaleString()} themes</span>
                  </div>
                  <div className="row gap-8" style={{ marginBottom: 12, flexWrap: "wrap" }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setGallery(true)}><Icon name="grid" size={13} />Browse library</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => update({ theme: randomVariant(p.theme).id })}><Icon name="sparkle" size={13} />Surprise me</button>
                    <StyleCapture compact label="Capture style from image" />
                    <span className="field-hint" style={{ marginLeft: "auto", alignSelf: "center" }}>{themeById(p.theme).name}</span>
                  </div>
                  <ThemeBrowser value={p.theme} onChange={(id) => update({ theme: id })} onPreview={(id) => update({ theme: id })} limit={8} showSignature compact sample={p} />
                </div>

                <div className="design-row">
                  <label>Accent colour</label>
                  <div className="swatches">
                    {ACCENTS.map((c) => (
                      <button key={c} className={`swatch ${p.design.accent === c ? "active" : ""}`} style={{ background: c }} onClick={() => update({ design: { ...p.design, accent: c } })} aria-label={`Accent ${c}`} />
                    ))}
                    <span className="swatch custom" title="Custom colour">
                      <input type="color" value={p.design.accent || "#e9a93f"} onInput={(e) => update({ design: { ...p.design, accent: e.target.value } }, false)} aria-label="Custom accent colour" />
                    </span>
                  </div>
                </div>

                <div className="design-row">
                  <label>Heading typeface</label>
                  <div className="font-options">
                    {Object.entries(FONT_STACKS).map(([key, f]) => (
                      <div key={key} className={`font-option ${p.design.headingFont === key ? "active" : ""}`} onClick={() => update({ design: { ...p.design, headingFont: key } })} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && update({ design: { ...p.design, headingFont: key } })}>
                        <span className="f-name" style={{ fontFamily: f ? f.css : "inherit" }}>{f ? f.label : "Theme default"}</span>
                        <span className="f-meta">{f ? f.meta : "As designed"}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="design-row">
                  <label>Body typeface</label>
                  <select
                    value={p.design.bodyFont || "default"}
                    aria-label="Body typeface"
                    onChange={(e) => update({ design: { ...p.design, bodyFont: e.target.value } })}
                    style={{ width: "100%" }}
                  >
                    {Object.entries(FONT_STACKS).map(([key, f]) => (
                      <option key={key} value={key}>{f ? `${f.label} — ${f.meta}` : "Theme default"}</option>
                    ))}
                  </select>
                </div>

                <div className="design-row">
                  <label>Background</label>
                  <div className="swatches">
                    {BACKGROUND_PRESETS.map((b) => (
                      <button
                        key={b.id || "theme"}
                        className={`swatch ${(p.design.background || "") === (b.color || "") ? "active" : ""} ${!b.color ? "theme-swatch" : ""}`}
                        style={b.color ? { background: b.color } : undefined}
                        onClick={() => update({ design: { ...p.design, background: b.color || "" } })}
                        title={b.label}
                        aria-label={`Background ${b.label}`}
                      />
                    ))}
                    <span className="swatch custom" title="Custom background colour">
                      <input type="color" value={p.design.background || "#101014"} onInput={(e) => update({ design: { ...p.design, background: e.target.value } }, false)} aria-label="Custom background colour" />
                    </span>
                  </div>
                  <span className="field-hint">Text colours adapt automatically to light or dark backgrounds.</span>
                </div>

                <div className="design-row">
                  <label>Corner radius</label>
                  <div className="segmented">
                    {[["default", "Theme"], ["sharp", "Sharp"], ["soft", "Soft"]].map(([v, l]) => (
                      <button key={v} className={p.design.radius === v ? "active" : ""} onClick={() => update({ design: { ...p.design, radius: v } })}>{l}</button>
                    ))}
                  </div>
                </div>

                <div className="design-row">
                  <label>Text scale</label>
                  <div className="segmented">
                    {[[0.9, "S"], [1, "M"], [1.1, "L"]].map(([v, l]) => (
                      <button key={l} className={p.design.scale === v ? "active" : ""} onClick={() => update({ design: { ...p.design, scale: v } })}>{l}</button>
                    ))}
                  </div>
                </div>

                <button className="btn btn-ghost btn-sm btn-block" onClick={resetDesign}><Icon name="refresh" size={13} />Reset to theme defaults</button>
              </div>
            )}

            {tab === "sections" && (
              <div>
                <p className="field-hint" style={{ marginBottom: 12 }}>
                  Drag to reorder, or use the arrows. Hidden sections stay in your data — they're just not rendered.
                </p>
                {p.sections.map((s, i) => (
                  <div
                    key={s.id}
                    className={`section-list-item ${!s.visible ? "hidden-section" : ""} ${dragId === s.id ? "dragging" : ""}`}
                    draggable
                    onDragStart={() => setDragId(s.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => onDropSection(s.id)}
                    onDragEnd={() => setDragId(null)}
                  >
                    <span className="drag" title="Drag to reorder"><Icon name="grip" size={13} /></span>
                    <span className="s-name">{s.label || SECTION_DEFS.find((d) => d.type === s.type)?.label || s.type}</span>
                    <button className="mini-icon" onClick={() => update({ sections: p.sections.map((x) => (x.id === s.id ? { ...x, visible: !x.visible } : x)) })} title={s.visible ? "Hide section" : "Show section"} aria-label={s.visible ? "Hide section" : "Show section"}>
                      <Icon name={s.visible ? "eye" : "x"} size={13} />
                    </button>
                    <button className="mini-icon" onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label="Move up"><Icon name="chevronDown" size={13} style={{ transform: "rotate(180deg)" }} /></button>
                    <button className="mini-icon" onClick={() => moveSection(i, 1)} disabled={i === p.sections.length - 1} aria-label="Move down"><Icon name="chevronDown" size={13} /></button>
                    <button className="mini-icon remove" onClick={() => removeSection(s.id)} title="Remove section" aria-label={`Remove ${s.label || s.type} section`}><Icon name="trash" size={12} /></button>
                  </div>
                ))}
                <div className="divider" style={{ margin: "14px 0" }} />
                <div className="field-hint" style={{ marginBottom: 8 }}>Add a section back to the page:</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {p.sections.filter((s) => !s.visible).map((s) => (
                    <button key={s.id} className="chip" style={{ cursor: "pointer" }} onClick={() => update({ sections: p.sections.map((x) => (x.id === s.id ? { ...x, visible: true } : x)) })}>
                      <Icon name="plus" size={11} />{s.label}
                    </button>
                  ))}
                  {!hiddenCount && <span className="field-hint">All sections are visible.</span>}
                </div>
                {(() => {
                  const used = new Set(p.sections.map((s) => s.type));
                  const missing = SECTION_DEFS.filter((d) => !used.has(d.type));
                  if (!missing.length) return null;
                  return (
                    <>
                      <div className="field-hint" style={{ margin: "14px 0 8px" }}>Add a new section:</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {missing.map((d) => (
                          <button key={d.type} className="chip" style={{ cursor: "pointer" }} onClick={() => addSection(d)}>
                            <Icon name={d.icon} size={11} />{d.label}
                          </button>
                        ))}
                      </div>
                    </>
                  );
                })()}
                <button className="btn btn-quiet btn-sm btn-block mt-24" onClick={() => setDeleteOpen(true)} style={{ color: "var(--clay)" }}>
                  <Icon name="trash" size={13} />Delete this portfolio
                </button>
              </div>
            )}
          </div>
        </aside>

        <div className="editor-canvas">
          <div className="canvas-toolbar">
            <span className="chip"><span className="dot" style={{ background: "var(--amber)" }} />{themeName}</span>
            <span className="chip">{device === "desktop" ? "1280px desktop" : device === "tablet" ? "834px tablet" : "390px mobile"}</span>
            <span className="chip demo">{device === "mobile" ? "Responsive preview" : "Live preview"}</span>
          </div>
          <div className={`canvas-frame ${device}`}>
            {device === "mobile" ? (
              <MobileFrame>
                <Portfolio p={p} />
              </MobileFrame>
            ) : (
              <Scaled designWidth={device === "tablet" ? 834 : 1280}>
                <Portfolio p={p} />
              </Scaled>
            )}
          </div>
        </div>
      </div>

      <button className="ai-fab" onClick={() => setAiOpen(true)}><Icon name="wand" size={16} />AI assist</button>

      {gallery && <ThemeGalleryModal value={p.theme} onChange={(id) => update({ theme: id })} onClose={() => setGallery(false)} />}
      <AIAssistant open={aiOpen} onClose={() => setAiOpen(false)} portfolio={p} onApply={applySuggestion} />

      {unpublishOpen && (
        <ConfirmDialog
          title="Unpublish this portfolio?"
          body={`The link ${p.publishedUrl || "to your live page"} will stop showing your portfolio and display an "unpublished" notice instead. Your draft stays here and you can publish again at any time.`}
          confirmLabel="Unpublish"
          onConfirm={doUnpublish}
          onClose={() => setUnpublishOpen(false)}
        />
      )}

      {publishOpen && (
        <Modal
          title={p.status === "published" ? "Update published portfolio" : "Publish portfolio"}
          subtitle={p.status === "published" ? "Changes are pushed to your live link immediately." : "This creates a real, shareable page on this server."}
          icon="rocket"
          onClose={() => setPublishOpen(false)}
          footer={
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => setPublishOpen(false)}>Close</button>
              {p.status === "published" && (
                <button className="btn btn-danger btn-sm" onClick={() => setUnpublishOpen(true)} disabled={pub.status === "working"}>Unpublish</button>
              )}
              <button className="btn btn-primary btn-sm" onClick={doPublish} disabled={pub.status === "working"}>
                {pub.status === "working" ? <><span className="spinner dark" />Publishing…</> : <><Icon name="rocket" size={14} />{p.status === "published" ? "Update live page" : "Publish now"}</>}
              </button>
            </>
          }
        >
          <div className="publish-steps">
            {[
              { ok: !!p.profile.name, label: "Name and title present", warn: "Add your name — it's the page headline." },
              { ok: p.projects.length > 0 || p.experience.length > 0, label: "At least one project or role", warn: "The page will publish, but will look sparse without work." },
              { ok: !!p.profile.email, label: "Contact email present", warn: "Add an email so visitors can reach you." },
              { ok: !!p.slug, label: "Address available", warn: "An address will be generated from your name." },
              { ok: !!(p.seo?.title || p.profile.title), label: "Search title ready", warn: "Add a professional title so the search result isn't generic." },
            ].map((c) => (
              <div className={`publish-check ${c.ok ? "ok" : "warn"}`} key={c.label}>
                <span className="pc-icon"><Icon name={c.ok ? "check" : "alert"} size={10} /></span>
                <span>{c.ok ? c.label : c.warn}</span>
              </div>
            ))}
          </div>

          <div className="publish-visibility">
            <div className="pv-head">Choose how this page is shared</div>
            <label className={`pv-option ${p.seo?.index !== false ? "active" : ""}`}>
              <input type="radio" name="visibility" checked={p.seo?.index !== false} onChange={() => update({ seo: { ...(p.seo || {}), index: true } }, false)} />
              <div>
                <strong>Publish publicly and allow Google to index it</strong>
                <span>Anyone with the link can view it, it is listed in sitemap.xml, and search engines may show it in results. I confirm the details on this page are accurate and mine to share.</span>
              </div>
            </label>
            <label className={`pv-option ${p.seo?.index === false ? "active" : ""}`}>
              <input type="radio" name="visibility" checked={p.seo?.index === false} onChange={() => update({ seo: { ...(p.seo || {}), index: false } }, false)} />
              <div>
                <strong>Publish with a private link (hidden from search)</strong>
                <span>The page works for people you send the link to, but sends <code>noindex</code> and is excluded from sitemap.xml. You can switch this later.</span>
              </div>
            </label>
            <p className="field-hint" style={{ marginTop: 6 }}>
              A <strong>draft</strong> stays private until you press publish. <strong>Unpublishing</strong> later removes the page from public access and the sitemap and returns HTTP 410 to the old link.
            </p>
          </div>

          {p.status === "unpublished" && (
            <div className="demo-banner mt-12">
              <Icon name="info" size={14} />
              <span>This portfolio is currently unpublished. Publishing again restores the same address.</span>
            </div>
          )}

          {pub.status === "published" && pub.url && (
            <>
              <div className="publish-url">
                <Icon name="globe" size={14} style={{ color: "var(--amber)" }} />
                <span>{pub.url}</span>
                <button className="icon-btn" onClick={async () => { (await copyText(pub.url)) ? toast("Link copied") : toast("Copy failed", "err"); }} aria-label="Copy link"><Icon name="copy" size={14} /></button>
                <button className="icon-btn" onClick={() => window.open(pub.url, "_blank", "noopener")} aria-label="Open published page"><Icon name="external" size={14} /></button>
              </div>
              <p className="field-hint mt-8">Views on this page are counted on the Analytics screen. Unpublishing keeps your draft here.</p>
            </>
          )}

          {pub.status === "error" && (
            <div className="demo-banner mt-16" style={{ borderColor: "rgba(217,115,95,0.4)" }}>
              <Icon name="alert" size={16} />
              <span>
                <strong>Publishing needs the app server.</strong> {pub.error}{" "}
                {health && !health.online ? "You're viewing a standalone copy of the app — use Export HTML to download a page that works anywhere." : ""}
              </span>
            </div>
          )}

          <div className="divider" style={{ margin: "20px 0 16px" }} />
          <div className="row gap-12" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Don't want to publish yet?</div>
              <p className="field-hint">Export a standalone HTML file you fully own.</p>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={doExport}><Icon name="download" size={14} />Export HTML</button>
          </div>
        </Modal>
      )}

      {deleteOpen && (
        <ConfirmDialog
          title={`Delete “${p.name}”?`}
          body={p.status === "published" || p.status === "unpublished" ? "This removes the portfolio from this browser and permanently deletes the published page, so the link stops working and the URL leaves sitemap.xml." : "This removes the private draft from this browser. It was never published, so nothing was ever publicly accessible."}
          onClose={() => setDeleteOpen(false)}
          onConfirm={async () => {
            if (p.slug) {
              try {
                await api.deletePublished(p.slug, p.editKey);
              } catch (err) {
                if (err.status !== 404) toast(`Local copy removed, but the published page could not be deleted: ${err.message}`, "err");
              }
            }
            deletePortfolio(p.id);
            toast("Portfolio deleted", "info");
            onExit();
          }}
        />
      )}
    </div>
  );
}
