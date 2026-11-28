import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon, Wordmark } from "./Icons.jsx";
import { Portfolio } from "./Portfolio.jsx";
import { Scaled, navigate, toast } from "./ui.jsx";
import {
  ProfileFields,
  LinksEditor,
  SkillsEditor,
  ProjectsEditor,
  ExperienceEditor,
  EducationEditor,
  CertificationsEditor,
  AchievementsEditor,
  PhotoField,
  CertificatesPanel,
} from "./Editors.jsx";
import { emptyPortfolio, emptyProfile, auditPortfolio, isEmail, slugify, SECTION_DEFS } from "../lib/profile.js";
import { THEMES, ACCENTS, themeById, THEME_COUNT, ALL_THEMES, PALETTES, VARIANT_FONTS, VARIANT_RADII } from "../lib/themes.js";
import { ThemeBrowser } from "./ThemeGallery.jsx";
import { api, extractPdfTextLocal } from "../lib/api.js";
import { parseResumeText } from "../lib/localAI.js";
import { createPortfolio } from "../lib/store.js";
import { addPalette, paletteFromSwatches, useRoomTotal } from "../lib/customPalettes.js";
import StyleCapture from "./StyleCapture.jsx";

const METHODS = [
  { id: "upload", icon: "file", title: "Upload a resume", desc: "A PDF resume is read and mapped into structured fields you can review.", foot: "PDF · up to 8 MB" },
  { id: "manual", icon: "edit", title: "Enter it manually", desc: "Start from a blank profile and fill in only what you want to show.", foot: "Full control" },
  { id: "reference", icon: "globe", title: "Import a reference", desc: "Analyse a public portfolio you admire — and add your resume so the content fills itself in.", foot: "URL + PDF · best of both" },
];

const REVIEW_TABS = [
  { id: "profile", label: "Profile", icon: "user", count: (d) => (d.profile.name ? 1 : 0) },
  { id: "skills", label: "Skills", icon: "spark", count: (d) => d.skills.length },
  { id: "projects", label: "Projects", icon: "grid", count: (d) => d.projects.length },
  { id: "experience", label: "Experience", icon: "briefcase", count: (d) => d.experience.length },
  { id: "education", label: "Education", icon: "cap", count: (d) => d.education.length },
  { id: "certifications", label: "Certifications", icon: "award", count: (d) => d.certifications.length },
  { id: "achievements", label: "Achievements", icon: "trophy", count: (d) => d.achievements.length },
];

const inkOn = (hex) => {
  const h = (hex || "#000").replace("#", "");
  if (h.length < 6) return "#fff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#1a1a1a" : "#f5f2ea";
};
function Stepper({ steps, current }) {
  return (
    <div className="wizard-steps" aria-label="Progress">
      {steps.map((s, i) => (
        <>
          {i > 0 && <span className="wz-sep" key={`sep${i}`} />}
          <span key={s.id} className={`wz-step ${i === current ? "active" : i < current ? "done" : ""}`}>
            <span className="n">{i < current ? <Icon name="check" size={9} /> : i + 1}</span>
            <span className="lbl">{s.label}</span>
          </span>
        </>
      ))}
    </div>
  );
}

export default function Wizard({ initialTheme }) {
  const [step, setStep] = useState(0);
  const [method, setMethod] = useState(null);
  const [draft, setDraft] = useState(() => ({ ...emptyPortfolio(initialTheme || "minimal-dark") }));
  const [extract, setExtract] = useState({ status: "idle" });
  const [drag, setDrag] = useState(false);
  const [reviewTab, setReviewTab] = useState("profile");
  const [ref, setRef] = useState({ status: "idle", url: "" });
  const [gen, setGen] = useState({ active: false, stage: 0 });
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const genRan = useRef(false);

  const steps = useMemo(
    () => [
      { id: "input", label: "Input" },
      ...(method === "reference" ? [{ id: "reference", label: "Reference" }] : []),
      { id: "review", label: "Review" },
      { id: "theme", label: "Theme" },
      { id: "generate", label: "Generate" },
    ],
    [method]
  );
  const stepId = steps[step]?.id;
  const audit = useMemo(() => auditPortfolio(draft), [draft]);

  const patch = (p) => setDraft((d) => ({ ...d, ...p }));
  const surprise = () => {
    const pool = ALL_THEMES.filter((t) => t.id !== draft.theme);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) { patch({ theme: pick.id }); toast(`Surprise: ${pick.name}`, "ok"); }
  };
  const patchProfile = (profile) => setDraft((d) => ({ ...d, profile }));

  /* ---------- upload ---------- */
  async function handleFile(file) {
    setError("");
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setError("Only PDF files are supported. Export your resume as a PDF and try again.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("That PDF is larger than 8 MB. Please upload a smaller file.");
      return;
    }
    setExtract({ status: "working", file: { name: file.name, size: file.size }, progress: 8, stage: "Uploading PDF" });
    const health = await api.health();
    let result = null;
    let engine = "local";
    let notice = "";
    try {
      if (health.online) {
        setExtract((e) => ({ ...e, progress: 34, stage: "Reading text from the PDF" }));
        result = await api.extractResume(file);
        engine = result.engine;
        notice = result.warning || "";
        if (result.engine === "ai" && result.profile) {
          setExtract((e) => ({ ...e, progress: 80, stage: "Structuring your information" }));
          mergeExtracted(result.profile);
        } else if (result.rawText) {
          mergeExtracted(parseResumeText(result.rawText));
        }
      } else {
        setExtract((e) => ({ ...e, progress: 30, stage: "Reading the PDF in your browser" }));
        const { text, pages } = await extractPdfTextLocal(file);
        result = { pages };
        mergeExtracted(parseResumeText(text));
        notice = "The backend isn't reachable, so the PDF was read locally in your browser and parsed with the local parser.";
      }
      setExtract({ status: "done", engine, notice, file: { name: file.name, size: file.size }, pages: result?.pages || 0 });
      toast(engine === "ai" ? "Resume extracted — review every field before continuing" : "Resume parsed locally — review every field", "ok");
    } catch (err) {
      setExtract({ status: "error", file: { name: file.name, size: file.size }, error: err.message });
      setError(err.message);
    }
  }

  function mergeExtracted(parsed) {
    if (!parsed) return;
    setDraft((d) => {
      const next = { ...d, profile: { ...d.profile, ...(parsed.profile || {}) } };
      ["skills", "projects", "experience", "education", "certifications", "achievements"].forEach((k) => {
        if (Array.isArray(parsed[k]) && parsed[k].length) next[k] = parsed[k];
      });
      if (!next.name || next.name === "Untitled portfolio") {
        next.name = next.profile.name ? `${next.profile.name} — Portfolio` : next.name;
      }
      next.source = method || "upload";
      return next;
    });
  }

  /* compact resume picker, shared by the reference panels */
  const resumePicker = (id) => (
    <div className="resume-boost" key={id}>
      <div className="rb-head">
        <span className="rb-ico"><Icon name="file" size={15} /></span>
        <div>
          <strong>Add your resume — we'll fill in the content</strong>
          <span className="field-hint">The reference sets the look; the PDF fills in your name, skills, projects and experience. Optional: you can still type or edit everything in the review step.</span>
        </div>
      </div>
      <label
        className={`rb-drop ${drag ? "drag" : ""} ${extract.status === "done" ? "done" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handleFile(e.dataTransfer.files?.[0]); }}
      >
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => handleFile(e.target.files?.[0])} />
        {extract.status === "working" ? (
          <>
            <span className="spinner" />
            <span>{extract.stage || "Reading your resume"}…</span>
          </>
        ) : extract.status === "done" ? (
          <>
            <Icon name="check" size={14} />
            <span>{extract.file?.name} · extracted{extract.engine === "ai" ? " (AI)" : " (local parser)"}</span>
            <span className="rb-replace">Replace</span>
          </>
        ) : extract.status === "error" ? (
          <>
            <Icon name="alert" size={14} />
            <span>{extract.error} — try another PDF</span>
          </>
        ) : (
          <>
            <Icon name="upload" size={14} />
            <span>Drop your resume PDF here, or click to browse</span>
            <span className="rb-hint">PDF · up to 8 MB</span>
          </>
        )}
      </label>
    </div>
  );
  /* ---------- reference ---------- */
  async function analyze() {
    const url = ref.url.trim();
    if (!url) return;
    setRef((r) => ({ ...r, status: "working", error: "" }));
    try {
      const res = await api.analyzeReference(url);
      setRef({ status: "done", url, result: res });
      toast(`Reference analysed (${res.engine === "ai" ? "AI synthesis" : "local heuristics"})`, "ok");
    } catch (err) {
      setRef({ status: "error", url, error: err.message });
    }
  }

  const roomTotal = useRoomTotal(THEMES.length + THEME_COUNT);

  /* Every analysed reference site also drops its palette into the gallery, so
     new portfolio designs keep the library growing. */
  function applyDirection() {
    const a = ref.result?.analysis;
    if (!a) return;
    let host = "";
    try { host = new URL(ref.url.startsWith("http") ? ref.url : `https://${ref.url}`).hostname.replace(/^www\./, ""); } catch { host = ""; }
    const fontMap = { serif: "serif", mono: "mono", sans: "sans", display: "display" };
    patch({
      theme: a.theme_suggestion || draft.theme,
      design: { ...draft.design, accent: a.accent || "", headingFont: fontMap[a.heading_font] || "default", radius: a.radius === "soft" ? "soft" : a.radius === "sharp" ? "sharp" : "default" },
      source: "reference",
      sourceNote: host ? `Inspired by ${host}` : "Inspired by your reference",
    });
    let captured = "";
    try {
      const found = paletteFromSwatches({
        name: `${host || "Reference"} palette`,
        mode: a.mode || themeById(a.theme_suggestion || draft.theme)?.mode || "dark",
        swatches: a.palette || [],
        accent: a.accent,
        source: "Reference site",
      });
      const res = addPalette(found);
      if (!res.duplicate) captured = ` — its palette joined the gallery with ${res.rooms} rooms`;
    } catch { /* capture is best-effort */ }
    toast(`Design direction applied${captured}`, "ok");
  }

  /* ---------- navigation ---------- */
  function next() {
    setError("");
    if (stepId === "input") {
      if (!method) return setError("Choose how you'd like to start.");
      if (method === "upload" && extract.status !== "done") return setError("Upload a PDF resume, or choose another starting point.");
      if (method === "manual" && !draft.profile.name.trim()) setReviewTab("profile");
    }
    if (stepId === "reference" && ref.status !== "done") return setError("Analyse a reference URL first, or skip to the next step.");
    if (stepId === "theme" && !themeById(draft.theme)) {
      patch({ theme: "minimal-dark" });
      toast("That theme is no longer available — switched to Minimal Dark", "info");
    }
    if (stepId === "review") {
      if (!draft.profile.name.trim()) {
        setReviewTab("profile");
        return setError("Your full name is required — every theme uses it as the headline.");
      }
      if (draft.profile.email && !isEmail(draft.profile.email)) {
        setReviewTab("profile");
        return setError("That email address doesn't look valid.");
      }
    }
    setStep((s) => Math.min(s + 1, steps.length - 1));
    window.scrollTo({ top: 0 });
  }

  function back() {
    setError("");
    setStep((s) => Math.max(s - 1, 0));
    window.scrollTo({ top: 0 });
  }

  function skipReference() {
    setStep((s) => s + 1);
  }

  /* ---------- generate ---------- */
  useEffect(() => {
    if (stepId !== "generate" || genRan.current) return;
    genRan.current = true;
    setGen({ active: true, stage: 0 });
    const timers = [
      setTimeout(() => setGen({ active: true, stage: 1 }), 650),
      setTimeout(() => setGen({ active: true, stage: 2 }), 1350),
      setTimeout(() => setGen({ active: true, stage: 3 }), 2050),
    ];
    const done = setTimeout(() => {
      const final = {
        ...draft,
        theme: themeById(draft.theme) ? draft.theme : "minimal-dark",
        name: draft.name && draft.name !== "Untitled portfolio" ? draft.name : `${draft.profile.name || "My"} — Portfolio`,
        slug: `${slugify(draft.profile.name || draft.name)}-${Math.random().toString(36).slice(2, 6)}`,
        source: method || "manual",
      };
      const created = createPortfolio(final, { type: "create", text: `Created “${final.name}” from ${method === "upload" ? "a resume" : method === "reference" ? "a reference direction" : "manual entry"}` });
      navigate(`/app/editor/${created.id}`);
      toast("Portfolio generated — this is your live editor", "ok");
    }, 3000);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(done);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId]);

  const progressPct = extract.status === "working" ? Math.min(92, (extract.progress || 8) + 6) : extract.status === "done" ? 100 : 0;

  return (
    <div className="wizard">
      <div className="wizard-top">
        <a href="#/app/overview" onClick={(e) => { e.preventDefault(); navigate("/app/overview"); }} aria-label="Back to dashboard"><Wordmark /></a>
        <Stepper steps={steps} current={step} />
        <button className="btn btn-quiet btn-sm" onClick={() => navigate("/app/overview")}>
          Exit <Icon name="x" size={13} />
        </button>
      </div>

      <div className="wizard-body">
        <div className={`wizard-inner ${stepId === "theme" ? "wide" : ""}`}>
          {/* ---------------- STEP 1: INPUT ---------------- */}
          {stepId === "input" && (
            <>
              <div className="wizard-title">
                <span className="eyebrow no-rule">Step 1 · Input</span>
                <h1>How would you like to <em>start?</em></h1>
                <p>Three ways in. All of them end in the same editable portfolio.</p>
              </div>

              <div className="method-grid">
                {METHODS.map((m) => (
                  <button
                    key={m.id}
                    className={`method-card ${method === m.id ? "selected" : ""}`}
                    onClick={() => { setMethod(m.id); setError(""); }}
                    aria-pressed={method === m.id}
                  >
                    <span className="m-icon"><Icon name={m.icon} size={19} /></span>
                    <h3>{m.title}</h3>
                    <p>{m.desc}</p>
                    <span className="m-foot">{m.foot}<span className="check">{method === m.id && <Icon name="check" size={11} />}</span></span>
                  </button>
                ))}
              </div>

              {method === "upload" && (
                <div style={{ marginTop: 24 }}>
                  <div
                    className={`dropzone ${drag ? "drag" : ""}`}
                    onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                    onDragLeave={() => setDrag(false)}
                    onDrop={(e) => { e.preventDefault(); setDrag(false); handleFile(e.dataTransfer.files?.[0]); }}
                    onClick={() => fileRef.current?.click()}
                  >
                    <div className="dz-icon"><Icon name="upload" size={22} /></div>
                    <h3>{extract.status === "working" ? "Reading your resume…" : "Drop your resume here, or click to browse"}</h3>
                    <p>PDF only · up to 8 MB · text-based (not a scan)</p>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => handleFile(e.target.files?.[0])}
                      aria-label="Upload resume PDF"
                    />
                  </div>

                  {extract.file && (
                    <div className="file-row">
                      <span className="file-icon">PDF</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="fname truncate">{extract.file.name}</div>
                        <div className="fmeta">
                          {(extract.file.size / 1024).toFixed(0)} KB
                          {extract.pages ? ` · ${extract.pages} page${extract.pages > 1 ? "s" : ""}` : ""}
                          {extract.status === "done" ? " · extracted" : ""}
                        </div>
                        {extract.status === "working" && (
                          <>
                            <div className="progress"><div className="fill" style={{ width: `${progressPct}%` }} /></div>
                            <div className="fmeta" style={{ marginTop: 6 }}>{extract.stage}</div>
                          </>
                        )}
                      </div>
                      {extract.status === "done" && (
                        <span className={`chip ${extract.engine === "ai" ? "ai" : "local"}`}>
                          {extract.engine === "ai" ? "AI extraction" : "Local parser"}
                        </span>
                      )}
                      {extract.status === "error" && <span className="chip" style={{ color: "var(--clay)" }}>Failed</span>}
                    </div>
                  )}

                  {extract.status === "done" && (
                    <div className="demo-banner" style={{ marginTop: 14 }}>
                      <Icon name={extract.engine === "ai" ? "check" : "info"} size={16} />
                      <span>
                        <strong>{extract.engine === "ai" ? "Extraction complete." : "Parsed with the local parser."}</strong>{" "}
                        {extract.engine === "ai"
                          ? "A language model mapped your resume into fields. Nothing was invented — check every field in the next step and fix anything that's off."
                          : extract.notice || "No AI model was used. Fields were parsed with rules, so expect to fix a few things in the next step."}
                      </span>
                    </div>
                  )}

                  {extract.status !== "done" && (
                    <p className="field-hint" style={{ marginTop: 12 }}>
                      No resume handy? Choose <strong>Enter it manually</strong> above — or open the dashboard and load the labelled demonstration workspace.
                    </p>
                  )}
                </div>
              )}

              {method === "manual" && (
                <div className="card card-pad" style={{ marginTop: 24 }}>
                  <div className="grid-2">
                    <div className="field">
                      <label>Full name *</label>
                      <input className="input" placeholder="Your name" value={draft.profile.name} onInput={(e) => patchProfile({ ...draft.profile, name: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>Professional title</label>
                      <input className="input" placeholder="e.g. Frontend developer" value={draft.profile.title} onInput={(e) => patchProfile({ ...draft.profile, title: e.target.value })} />
                    </div>
                  </div>
                  <p className="field-hint" style={{ marginTop: 12 }}>You'll fill in the rest of your details in the review step. Everything is optional except your name.</p>
                </div>
              )}

              {method === "reference" && (
                <div className="card card-pad" style={{ marginTop: 24 }}>
                  <div className="field">
                    <label>Reference portfolio URL</label>
                    <input className="input" placeholder="https://brittanychiang.com" value={draft.profile.name ? ref.url : ref.url} onInput={(e) => setRef({ ...ref, url: e.target.value, status: "idle" })} onKeyDown={(e) => e.key === "Enter" && analyze()} />
                  </div>
                  <div className="ref-examples">
                    {["https://brittanychiang.com", "https://leerob.io", "https://www.joshwcomeau.com"].map((u) => (
                      <button key={u} className="ref-example" onClick={() => { setRef({ ...ref, url: u, status: "idle" }); }}>{u.replace("https://", "")}</button>
                    ))}
                  </div>
                  <p className="field-hint" style={{ marginTop: 12 }}>
                    You'll analyse this site on the next step, then choose a theme. Only public pages can be read — internal and private addresses are blocked.
                  </p>
                  {resumePicker("s1")}
                </div>
              )}
              <div className="card card-pad wizard-photo">
                <PhotoField profile={draft.profile} onChange={patchProfile} />
              </div>
            </>
          )}

          {/* ---------------- REFERENCE ---------------- */}
          {stepId === "reference" && (
            <>
              <div className="wizard-title">
                <span className="eyebrow no-rule">Step 2 · Reference</span>
                <h1>Borrow the <em>logic,</em> not the design.</h1>
                <p>We measure layout, palette, type and rhythm — then propose an original direction.</p>
              </div>
              <div className="ref-layout">
                <div className="ref-url-box">
                  <div className="field">
                    <label>Portfolio URL</label>
                    <input className="input" value={ref.url} placeholder="https://example.com" onInput={(e) => setRef({ ...ref, url: e.target.value, status: ref.status === "error" ? "idle" : ref.status })} onKeyDown={(e) => e.key === "Enter" && analyze()} />
                  </div>
                  <div className="ref-examples">
                    {["brittanychiang.com", "leerob.io", "joshwcomeau.com"].map((u) => (
                      <button key={u} className="ref-example" onClick={() => setRef({ ...ref, url: `https://${u}`, status: "idle" })}>{u}</button>
                    ))}
                  </div>
                  <button className="btn btn-primary btn-sm btn-block mt-16" onClick={analyze} disabled={ref.status === "working" || !ref.url.trim()}>
                    {ref.status === "working" ? <><span className="spinner dark" />Analysing…</> : <><Icon name="search" size={14} />Analyse reference</>}
                  </button>
                  {ref.status === "error" && (
                    <div className="field-error mt-12" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                      <Icon name="alert" size={14} />
                      <span>
                        {/failed to fetch|networkerror|load failed/i.test(ref.error || "")
                          ? "Couldn't reach the analysis service. Check your internet connection — or, if you're opening an old downloaded copy, use the hosted version at portfolify-ytqmy3en.manus.space."
                          : ref.error} — you can skip this step and pick a theme directly.
                      </span>
                    </div>
                  )}
                  <p className="field-hint mt-16">
                    The analyser fetches only the page HTML with a short timeout and a size cap. It never copies code, copy or assets from the site.
                  </p>
                  {resumePicker("s2")}
                </div>

                <div className="card card-pad" style={{ minHeight: 320 }}>
                  {ref.status === "done" ? (
                    <>
                      <div className="row gap-8" style={{ justifyContent: "space-between" }}>
                        <div>
                          <div className="panel-title">Design read</div>
                          <p className="field-hint">{ref.result.facts.title || ref.result.facts.final_url}</p>
                        </div>
                        <span className={`chip ${ref.result.engine === "ai" ? "ai" : "local"}`}>{ref.result.engine === "ai" ? "AI synthesis" : "Local heuristics"}</span>
                      </div>
                      <div className="analysis-block">
                        <h4>Mood</h4>
                        <p className="small" style={{ color: "var(--paper-2)" }}>{ref.result.analysis.mood}</p>
                        <p className="field-hint" style={{ marginTop: 4 }}>{ref.result.analysis.summary}</p>
                      </div>
                      <div className="analysis-block">
                        <h4>Palette</h4>
                        <div className="palette-row">
                          {(ref.result.analysis.palette || []).slice(0, 6).map((c) => (
                            <span
                              className="palette-chip"
                              key={c}
                              style={{ background: c, color: inkOn(c) }}
                              title={c}
                            >{c}</span>
                          ))}
                        </div>
                      </div>
                      <div className="analysis-block">
                        <h4>Structure</h4>
                        <div className="kv-row"><span>Layout</span><span>{ref.result.analysis.layout}</span></div>
                        <div className="kv-row"><span>Typography</span><span>{ref.result.analysis.heading_font} headings</span></div>
                        <div className="kv-row"><span>Sections detected</span><span>{ref.result.facts.sections}</span></div>
                        <div className="kv-row"><span>Navigation links</span><span>{ref.result.facts.nav_links}</span></div>
                        <div className="kv-row"><span>Surface</span><span>{ref.result.facts.dark ? "Dark" : "Light"}</span></div>
                        <div className="kv-row"><span>Suggested theme</span><span>{THEMES.find((t) => t.id === ref.result.analysis.theme_suggestion)?.name}</span></div>
                      </div>
                      <button className="btn btn-primary btn-block mt-16" onClick={applyDirection}>
                        <Icon name="palette" size={14} />Apply this direction
                      </button>
                      <div className="mt-8">
                        <StyleCapture block compact label="Or import a screenshot — its colours join the gallery" />
                      </div>
                      {draft.source === "reference" && <p className="field-hint mt-8" style={{ color: "var(--sage)" }}>Direction applied to your draft.</p>}
                    </>
                  ) : (
                    <div className="empty-state" style={{ padding: "40px 12px" }}>
                      <span className="glyph"><Icon name="globe" size={22} /></span>
                      <h3>{ref.status === "working" ? "Reading the page…" : "No reference analysed yet"}</h3>
                      <p>{ref.status === "working" ? "Measuring colours, fonts, navigation and section rhythm." : "Paste a public portfolio URL on the left. The result is a design brief, not a clone."}</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ---------------- REVIEW ---------------- */}
          {stepId === "review" && (
            <>
              <div className="wizard-title">
                <span className="eyebrow no-rule">Step {steps.findIndex((s) => s.id === "review") + 1} · Review</span>
                <h1>Check every <em>fact.</em></h1>
                <p>This is your content. Edit, add or remove anything — the themes will use exactly what you leave here.</p>
              </div>

              <div className="review-layout">
                <div className="review-nav">
                  {REVIEW_TABS.map((t) => (
                    <button key={t.id} className={reviewTab === t.id ? "active" : ""} onClick={() => setReviewTab(t.id)}>
                      <Icon name={t.icon} size={14} />{t.label}
                      {t.count(draft) > 0 ? <span className="ok" /> : <span className="miss" />}
                    </button>
                  ))}
                  <div className="divider" style={{ margin: "8px 0" }} />
                  <button onClick={() => setReviewTab("links")}>
                    <Icon name="link" size={14} />Links
                    {draft.profile.links.length > 0 ? <span className="ok" /> : <span className="miss" />}
                  </button>
                  <div style={{ padding: "12px 10px 4px" }}>
                    <div className="row" style={{ justifyContent: "space-between", fontSize: 11 }}>
                      <span className="muted">Completeness</span>
                      <span className="mono" style={{ color: audit.score > 60 ? "var(--sage)" : "var(--amber)" }}>{audit.score}%</span>
                    </div>
                    <div className="progress" style={{ marginTop: 6 }}><div className="fill" style={{ width: `${audit.score}%`, background: audit.score > 60 ? "var(--sage)" : "var(--amber)" }} /></div>
                  </div>
                </div>

                <div>
                  {draft.source === "demo" && (
                    <div className="demo-banner"><Icon name="info" size={16} /><span><strong>Demonstration data.</strong> This is sample content for trying the flow — replace it with your own details.</span></div>
                  )}

                  {reviewTab === "profile" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">01</span>Profile</h3><span className="chip demo">Required: name</span></div>
                      <div className="profile-columns">
                        <ProfileFields profile={draft.profile} onChange={patchProfile} />
                        <CertificatesPanel items={draft.certifications} onChange={(certifications) => patch({ certifications })} />
                      </div>
                    </div>
                  )}

                  {reviewTab === "links" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">08</span>Social &amp; professional links</h3></div>
                      <LinksEditor links={draft.profile.links} onChange={(links) => patchProfile({ ...draft.profile, links })} />
                    </div>
                  )}

                  {reviewTab === "skills" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">02</span>Skills</h3><span className="chip">{draft.skills.length} items</span></div>
                      <SkillsEditor items={draft.skills} onChange={(skills) => patch({ skills })} />
                    </div>
                  )}

                  {reviewTab === "projects" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">03</span>Projects</h3><span className="chip">{draft.projects.length} items</span></div>
                      <ProjectsEditor items={draft.projects} onChange={(projects) => patch({ projects })} />
                    </div>
                  )}

                  {reviewTab === "experience" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">04</span>Work &amp; internships</h3><span className="chip">{draft.experience.length} items</span></div>
                      <ExperienceEditor items={draft.experience} onChange={(experience) => patch({ experience })} />
                    </div>
                  )}

                  {reviewTab === "education" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">05</span>Education</h3><span className="chip">{draft.education.length} items</span></div>
                      <EducationEditor items={draft.education} onChange={(education) => patch({ education })} />
                    </div>
                  )}

                  {reviewTab === "certifications" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">06</span>Certifications</h3><span className="chip">{draft.certifications.length} items</span></div>
                      <CertificationsEditor items={draft.certifications} onChange={(certifications) => patch({ certifications })} />
                    </div>
                  )}

                  {reviewTab === "achievements" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">07</span>Achievements</h3><span className="chip">{draft.achievements.length} items</span></div>
                      <AchievementsEditor items={draft.achievements} onChange={(achievements) => patch({ achievements })} />
                    </div>
                  )}

                  {audit.missing.length > 0 && (
                    <div className="card card-pad" style={{ background: "rgba(233,169,63,0.04)", borderColor: "var(--amber-line)" }}>
                      <div className="panel-title" style={{ fontSize: 13 }}><span><Icon name="info" size={13} style={{ display: "inline", marginRight: 6 }} />Still missing</span></div>
                      <p className="field-hint" style={{ marginTop: 6 }}>
                        {audit.missing.map((m) => m.label).join(" · ")}. Sections without content are hidden automatically — nothing is invented to fill them.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ---------------- THEME ---------------- */}
          {stepId === "theme" && (
            <>
              <div className="wizard-title">
                <span className="eyebrow no-rule">Step {steps.findIndex((s) => s.id === "theme") + 1} · Theme</span>
                <h1>Choose a <em>room.</em></h1>
                <p>{roomTotal.toLocaleString()} rooms — five hand-built layout engines recomposed across {PALETTES.length} palettes, {VARIANT_FONTS.length} type systems and {VARIANT_RADII.length} corner styles. Search, filter, pick any one.</p>
              </div>

              <div className="card card-pad" id="theme-library" style={{ marginBottom: 24 }}>
                <div className="theme-library-head">
                  <div>
                    <div className="panel-title">Browse all {roomTotal.toLocaleString()} rooms</div>
                    <p className="field-hint">Search by palette, typography, corners or layout. Every card is a real, selectable room — {THEME_COUNT.toLocaleString()} generated rooms plus the five signature originals.</p>
                  </div>
                  <div className="row gap-8" style={{ alignItems: "center" }}>
                    <span className="count">{roomTotal.toLocaleString()} rooms</span>
                    <StyleCapture compact label="Import a style image" />
                    <button className="btn btn-ghost btn-sm" onClick={surprise}>
                      <Icon name="spark" size={13} />Surprise me
                    </button>
                  </div>
                </div>
                <ThemeBrowser value={draft.theme} onChange={(id) => patch({ theme: id })} sample={draft} />
              </div>

              <div className="sig-block">
                <div className="theme-library-head" style={{ marginBottom: 12 }}>
                  <div>
                    <div className="panel-title">The five signature layouts</div>
                    <p className="field-hint">Hand-built originals. Each one is recomposed into {Math.round(THEME_COUNT / THEMES.length).toLocaleString()} rooms — {THEME_COUNT.toLocaleString()} generated rooms in all, every one of them browsable in the library above.</p>
                  </div>
                  <div className="row gap-8" style={{ alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <span className="count">{PALETTES.length} palettes</span>
                    <span className="count">{VARIANT_FONTS.length} type systems</span>
                    <span className="count">{VARIANT_RADII.length} corner styles</span>
                    <button className="btn btn-ghost btn-sm" onClick={() => document.getElementById("theme-library")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                      <Icon name="grid" size={13} />Browse all {(THEMES.length + THEME_COUNT).toLocaleString()}
                    </button>
                  </div>
                </div>
                <div className="theme-grid">
                  {THEMES.map((t, i) => (
                    <div
                      key={t.id}
                      className={`theme-pick ${draft.theme === t.id ? "selected" : ""}`}
                      onClick={() => patch({ theme: t.id })}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && patch({ theme: t.id })}
                      aria-pressed={draft.theme === t.id}
                    >
                      <span className="sel-mark"><Icon name="check" size={12} /></span>
                      <div className="tp-thumb">
                        <Scaled designWidth={1280} fill>
                          <Portfolio p={{ ...draft, theme: t.id }} />
                        </Scaled>
                      </div>
                      <div className="tp-meta">
                        <h4>0{i + 1} · {t.name}</h4>
                        <p>{t.tagline}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 260px", gap: 20, alignItems: "start" }}>
                <div className="preview-stage">
                  <div className="preview-toolbar">
                    <span className="url"><Icon name="lock" size={11} />preview · {themeById(draft.theme).name}</span>
                    <span className="chip" style={{ height: 22 }}>Live render</span>
                  </div>
                  <div style={{ position: "relative", height: "58vh", minHeight: 380 }}>
                    <Scaled designWidth={1280}>
                      <Portfolio p={draft} />
                    </Scaled>
                  </div>
                </div>
                <div className="card card-pad">
                  <div className="panel-title">Quick adjustments</div>
                  <div className="design-row mt-16">
                    <label>Accent colour</label>
                    <div className="swatches">
                      {ACCENTS.slice(0, 6).map((c) => (
                        <button
                          key={c}
                          className={`swatch ${draft.design.accent === c ? "active" : ""}`}
                          style={{ background: c }}
                          onClick={() => patch({ design: { ...draft.design, accent: c } })}
                          aria-label={`Accent ${c}`}
                        />
                      ))}
                      <span className="swatch custom" title="Custom colour">
                        <input type="color" value={draft.design.accent || "#e9a93f"} onInput={(e) => patch({ design: { ...draft.design, accent: e.target.value } })} />
                      </span>
                    </div>
                  </div>
                  <div className="design-row">
                    <label>Corner treatment</label>
                    <div className="segmented">
                      {[["default", "Theme"], ["sharp", "Sharp"], ["soft", "Soft"]].map(([v, l]) => (
                        <button key={v} className={draft.design.radius === v ? "active" : ""} onClick={() => patch({ design: { ...draft.design, radius: v } })}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <div className="design-row">
                    <label>Text scale</label>
                    <div className="segmented">
                      {[[0.9, "S"], [1, "M"], [1.1, "L"]].map(([v, l]) => (
                        <button key={l} className={draft.design.scale === v ? "active" : ""} onClick={() => patch({ design: { ...draft.design, scale: v } })}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <hr className="hairline" />
                  <p className="field-hint mt-12">{themeById(draft.theme).description || themeById(draft.theme).tagline}</p>
                  {draft.source === "reference" && (
                    <p className="field-hint mt-12" style={{ color: "var(--amber)" }}><Icon name="globe" size={11} style={{ display: "inline" }} /> {draft.sourceNote} — original design, not a copy.</p>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ---------------- GENERATE ---------------- */}
          {stepId === "generate" && (
            <div className="gen-stage">
              <div className="gen-orbit">
                <span className="ring" /><span className="ring" />
                <span className="spin-wrap"><span className="sat" /></span>
                <span className="ring" />
                <span className="core"><Icon name="spark" size={18} /></span>
              </div>
              <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: 40, letterSpacing: "-0.02em" }}>
                Composing your <em className="serif-italic" style={{ color: "var(--amber)" }}>portfolio…</em>
              </h1>
              <p className="muted small" style={{ marginTop: 8 }}>{draft.profile.name} · {themeById(draft.theme).name}</p>
              <div className="gen-steps">
                {[
                  "Reading your reviewed details",
                  "Arranging sections in your chosen order",
                  `Applying the ${themeById(draft.theme).name} layout`,
                  "Opening the live editor",
                ].map((label, i) => (
                  <div key={label} className={`gen-step ${gen.stage > i ? "done" : gen.stage === i ? "active" : ""}`}>
                    <span className="g-dot">{gen.stage > i ? <Icon name="check" size={9} /> : gen.stage === i ? <span className="spinner" style={{ width: 9, height: 9, borderWidth: 1.5 }} /> : null}</span>
                    {label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="field-error" style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", marginTop: 20 }}>
              <Icon name="alert" size={14} />{error}
            </div>
          )}
        </div>
      </div>

      {stepId !== "generate" && (
        <div className="wizard-foot">
          <div className="wizard-foot-inner">
            <button className="btn btn-ghost" onClick={step === 0 ? () => navigate("/app/overview") : back}>
              <Icon name="arrowLeft" size={15} />{step === 0 ? "Cancel" : "Back"}
            </button>
            <div className="spacer" />
            {stepId === "reference" && (
              <button className="btn btn-quiet" onClick={skipReference}>Skip this step</button>
            )}
            <span className="field-hint" style={{ marginRight: 6 }}>
              {stepId === "review" ? `${draft.profile.name || "No name yet"} · ${draft.projects.length} project${draft.projects.length === 1 ? "" : "s"} · ${draft.skills.length} skills` : ""}
            </span>
            <button className="btn btn-primary" onClick={next}>
              {stepId === "review" ? "Choose a theme" : stepId === "theme" ? "Generate portfolio" : "Continue"}
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
