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
  PublicationsEditor,
  ResearchEditor,
  LeadershipEditor,
  ExtracurricularEditor,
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
import TemplateMarketplace from "./TemplateMarketplace.jsx";
import BlueprintPanel from "./BlueprintPanel.jsx";
import { TEMPLATES, CATEGORIES, templateById } from "../lib/templateCatalog.js";
import { composeReferenceTheme, referenceThemeId, REF_PALETTES } from "../lib/referenceDesign.js";
import { validateReferencePortfolio } from "../lib/referenceValidation.js";
import { planPortfolio, sectionsFromPlan, sectionsFromContentAndDesign } from "../lib/structure.js";

const METHODS = [
  { id: "upload", icon: "file", title: "Upload a resume", desc: "A PDF or DOCX resume is read and mapped into structured fields you can review.", foot: "PDF or DOCX · up to 8 MB" },
  { id: "manual", icon: "edit", title: "Enter it manually", desc: "Start from a blank profile and fill in only what you want to show.", foot: "Full control" },
  { id: "reference", icon: "globe", title: "Import a reference", desc: "Analyse a public portfolio you admire — and add your resume so the content fills itself in.", foot: "URL + resume · best of both" },
];

const REVIEW_TABS = [
  { id: "profile", label: "Profile", icon: "user", count: (d) => (d.profile.name ? 1 : 0) },
  { id: "skills", label: "Skills", icon: "spark", count: (d) => d.skills.length },
  { id: "projects", label: "Projects", icon: "grid", count: (d) => d.projects.length },
  { id: "experience", label: "Experience", icon: "briefcase", count: (d) => d.experience.length },
  { id: "education", label: "Education", icon: "cap", count: (d) => d.education.length },
  { id: "certifications", label: "Certifications", icon: "award", count: (d) => d.certifications.length },
  { id: "achievements", label: "Achievements", icon: "trophy", count: (d) => d.achievements.length },
  { id: "more", label: "Research & more", icon: "file", count: (d) => (d.publications || []).length + (d.research || []).length + (d.leadership || []).length + (d.extracurricular || []).length },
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
  const [refOpt, setRefOpt] = useState("reference");
  const [refPalette, setRefPalette] = useState("reference");
  const [refTemplate, setRefTemplate] = useState("tpl-atlas");
  const [showTemplates, setShowTemplates] = useState(false);
  const [templateChosen, setTemplateChosen] = useState(false);
  const appliedRef = useRef("");
  const [gen, setGen] = useState({ active: false, stage: 0 });
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const genRan = useRef(false);

  const steps = useMemo(
    () => [
      { id: "input", label: "Input" },
      ...(method === "reference" ? [{ id: "reference", label: "Reference" }] : []),
      { id: "review", label: "Review" },
      { id: "theme", label: "Template" },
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
    const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
    const isDocx = /\.docx$/i.test(file.name) || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (!isPdf && !isDocx) {
      setError("Upload a PDF or DOCX resume. Legacy .doc files should be saved as .docx or PDF first.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("That resume is larger than 8 MB. Please upload a smaller file.");
      return;
    }
    setExtract({ status: "working", file: { name: file.name, size: file.size }, progress: 8, stage: "Uploading resume" });
    const health = await api.health();
    let result = null;
    let engine = "local";
    let notice = "";
    try {
      if (health.online) {
        setExtract((e) => ({ ...e, progress: 34, stage: "Reading text from the resume" }));
        result = await api.extractResume(file);
        engine = result.engine;
        notice = result.warning || "";
        if (result.profile) {
          setExtract((e) => ({ ...e, progress: 80, stage: "Structuring your information" }));
          mergeExtracted(result.profile, result.contentPlan);
        } else if (result.rawText) {
          mergeExtracted(parseResumeText(result.rawText));
        }
      } else {
        if (isDocx) throw new Error("DOCX resumes need the Portfolify server. Reconnect and try again, or upload a PDF.");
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

  function mergeExtracted(parsed, serverPlan = null) {
    if (!parsed) return;
    setDraft((d) => {
      const next = { ...d, profile: { ...d.profile, ...(parsed.profile || {}) } };
      ["skills", "projects", "experience", "education", "certifications", "achievements", "publications", "research", "leadership", "extracurricular"].forEach((k) => {
        if (Array.isArray(parsed[k]) && parsed[k].length) next[k] = parsed[k];
      });
      if (!next.name || next.name === "Untitled portfolio") {
        next.name = next.profile.name ? `${next.profile.name} — Portfolio` : next.name;
      }
      next.source = method || "upload";
      next.contentPlan = serverPlan || planPortfolio(next);
      next.sections = d.blueprint?.recipe
        ? sectionsFromContentAndDesign(next.contentPlan, d.blueprint, d.sections)
        : sectionsFromPlan(next.contentPlan, d.sections);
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
        <input type="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => handleFile(e.target.files?.[0])} />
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
            <span>Drop your resume PDF or DOCX here, or click to browse</span>
            <span className="rb-hint">PDF or DOCX · up to 8 MB</span>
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
  const [roomsOpen, setRoomsOpen] = useState(false);

  /* Every analysed reference site also drops its palette into the gallery, so
     new portfolio designs keep the library growing. */
  function applyDirection(opts = {}) {
    const result = ref.result;
    const bp = result?.blueprint;
    if (!bp) return;
    const option = opts.option || refOpt;
    const paletteId = opts.paletteId || refPalette;
    const structureTemplateId = option === "structure" ? (opts.structureTemplateId || refTemplate) : "";
    const variant = option === "structure" ? `s-${structureTemplateId}` : option === "palette" ? `p-${paletteId}` : "reference";
    const themeId = `${referenceThemeId(bp)}-${variant}`;
    const built = composeReferenceTheme(bp, result.recipe, {
      themeId,
      paletteId,
      structureTemplateId,
      name: option === "structure" ? `${templateById(structureTemplateId)?.name || "Template"} · reference style` : "Reference design",
    });
    if (!built) return;
    let host = "";
    try { host = new URL(ref.url.startsWith("http") ? ref.url : `https://${ref.url}`).hostname.replace(/^www\./, ""); } catch { host = ""; }
    patch({
      theme: built.themeId,
      blueprint: {
        ...bp,
        recipe: result.recipe,
        themeId: built.themeId,
        paletteId,
        structureTemplateId,
        option,
        name: built.template.name,
        appliedAt: Date.now(),
      },
      sections: sectionsFromContentAndDesign(draft.contentPlan || planPortfolio(draft), bp, draft.sections),
      design: { ...draft.design, accent: "", headingFont: "default", bodyFont: "default", background: "" },
      source: "reference",
      sourceNote: host ? `Inspired by ${host}` : "Inspired by your reference",
    });
    appliedRef.current = `${themeId}|${bp.source_url}`;
    if (opts.capture !== false && appliedRef.current !== `${themeId}|${bp.source_url}|captured`) {
      let captured = "";
      try {
        const a = result.analysis;
        const found = paletteFromSwatches({
          name: `${host || "Reference"} palette`,
          mode: a.mode || (bp.colors.dark ? "dark" : "light"),
          swatches: a.palette || [],
          accent: a.accent,
          source: "Reference site",
        });
        const res = addPalette(found);
        if (!res.duplicate) captured = ` — its palette joined the gallery with ${res.rooms} rooms`;
      } catch { /* capture is best-effort */ }
      appliedRef.current = `${themeId}|${bp.source_url}|captured`;
      toast(`Reference design applied${captured}`, "ok");
    } else {
      toast(option === "structure" ? "Reference palette applied to the template" : option === "palette" ? "New palette applied to the reference layout" : "Reference design applied", "ok");
    }
  }

  /* Apply the analysed reference as soon as it is ready — no template picking required. */
  useEffect(() => {
    if (ref.status !== "done" || method !== "reference") return;
    const key = `${ref.result?.blueprint?.source_url || ref.url}|reference`;
    if (appliedRef.current.startsWith(key)) return;
    applyDirection({ option: "reference", paletteId: "reference", capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref.status, method]);

  const refMode = method === "reference" && !!draft.blueprint?.recipe;
  // Once a marketplace template is applied the reference layout is no longer the
  // output, so reference validation must not block the template workflow.
  const refDesignActive = refMode && themeById(draft.theme)?.layout === "reference" && !draft.blueprint?.structureTemplateId;
  const refValidation = refDesignActive ? validateReferencePortfolio(draft) : null;

  /* ---------- navigation ---------- */
  function next() {
    setError("");
    if (stepId === "input") {
      if (!method) return setError("Choose how you'd like to start.");
      if (method === "upload" && extract.status !== "done") return setError("Upload a PDF or DOCX resume, or choose another starting point.");
      if (method === "manual" && !draft.profile.name.trim()) setReviewTab("profile");
    }
    if (stepId === "reference" && ref.status !== "done") return setError("Analyse a reference URL first, or skip to the next step.");
    if (stepId === "theme" && !themeById(draft.theme)) {
      patch({ theme: "minimal-dark" });
      toast("That theme is no longer available — switched to Minimal Dark", "info");
    }
    if (stepId === "theme" && refDesignActive && refValidation && !refValidation.passed) {
      return setError(`Reference design validation failed: ${refValidation.failures.map((f) => f.label).join(", ")}. Re-apply the reference design or choose a template.`);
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
      const plan = planPortfolio(draft);
      const final = {
        ...draft,
        contentPlan: plan,
        sections: draft.blueprint?.recipe
          ? sectionsFromContentAndDesign(plan, draft.blueprint, draft.sections)
          : sectionsFromPlan(plan, draft.sections),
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
                    <p>PDF or DOCX · up to 8 MB · text-based (not a scan)</p>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => handleFile(e.target.files?.[0])}
                      aria-label="Upload resume PDF or DOCX"
                    />
                  </div>

                  {extract.file && (
                    <div className="file-row">
                      <span className="file-icon">{/\.docx$/i.test(extract.file.name) ? "DOCX" : "PDF"}</span>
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
                <p>We render the page, read its sections, navigation, layout, typography and components — then rebuild that design language around your own content. No template selection needed.</p>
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
                    Rendered in a headless browser when available, with a static HTML fallback. SSRF-guarded, size-capped and time-limited. It never copies code, text, images or branding from the site.
                  </p>
                  {resumePicker("s2")}
                </div>

                <div className="card card-pad" style={{ minHeight: 320 }}>
                  {ref.status === "done" ? (
                    <>
                      <BlueprintPanel result={ref.result} compact />
                      <button className="btn btn-primary btn-block mt-16" onClick={() => applyDirection({ option: "reference", paletteId: "reference" })}>
                        <Icon name="check" size={14} />{draft.source === "reference" ? "Reference design applied — continue" : "Use this design"}
                      </button>
                      <div className="mt-8">
                        <StyleCapture block compact label="Or import a screenshot — its colours join the gallery" />
                      </div>
                      {draft.source === "reference" && <p className="field-hint mt-8" style={{ color: "var(--sage)" }}>Applied to your draft. You can change the palette or structure in the next step.</p>}
                    </>
                  ) : (
                    <div className="empty-state" style={{ padding: "40px 12px" }}>
                      <span className="glyph"><Icon name="globe" size={22} /></span>
                      <h3>{ref.status === "working" ? "Reading the page…" : "No reference analysed yet"}</h3>
                      <p>{ref.status === "working" ? "Rendering the page, scrolling to load content, then measuring sections, layout, type and colour." : "Paste a public portfolio URL on the left. The result is a design blueprint, not a clone."}</p>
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

                  {reviewTab === "more" && (
                    <div className="review-section">
                      <div className="review-section-head"><h3><span className="idx">08</span>Research, publications &amp; leadership</h3><span className="chip">Optional</span></div>
                      <p className="field-hint" style={{ marginBottom: 14 }}>Only add what is true. Empty groups are hidden from your portfolio automatically.</p>
                      <div className="form-stack" style={{ gap: 26 }}>
                        <div><h4 style={{ marginBottom: 8 }}>Publications</h4><PublicationsEditor items={draft.publications || []} onChange={(publications) => patch({ publications })} /></div>
                        <div><h4 style={{ marginBottom: 8 }}>Research</h4><ResearchEditor items={draft.research || []} onChange={(research) => patch({ research })} /></div>
                        <div><h4 style={{ marginBottom: 8 }}>Leadership</h4><LeadershipEditor items={draft.leadership || []} onChange={(leadership) => patch({ leadership })} /></div>
                        <div><h4 style={{ marginBottom: 8 }}>Activities</h4><ExtracurricularEditor items={draft.extracurricular || []} onChange={(extracurricular) => patch({ extracurricular })} /></div>
                      </div>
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
                <span className="eyebrow no-rule">Step {steps.findIndex((s) => s.id === "theme") + 1} · Design</span>
                {refMode && !templateChosen ? (
                  <>
                    <h1>Your <em>reference</em> design.</h1>
                    <p>Your portfolio was generated from the structure of {draft.sourceNote?.replace("Inspired by ", "") || "the reference site"} — layout, section order, typography and colour. Keep it as measured, or adjust the palette or structure below.</p>
                  </>
                ) : (
                  <>
                    <h1>Pick a <em>template.</em></h1>
                    <p>{TEMPLATES.length} professionally designed templates across {CATEGORIES.length} categories — each with its own layout, palette, typography and section order. Preview any one on desktop or mobile, save favourites, then apply it to the details you have already entered.</p>
                  </>
                )}
              </div>

              {refMode && !templateChosen && !showTemplates && ref.result?.blueprint ? (
                <div className="card card-pad ref-design-card" style={{ marginBottom: 24 }}>
                  <div className="row gap-8" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 12 }}>
                    <div>
                      <div className="panel-title">Built from your reference</div>
                      <p className="field-hint">Every section below uses the content you already entered.</p>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowTemplates(true)}>
                      <Icon name="grid" size={13} />Browse templates instead
                    </button>
                  </div>
                  <BlueprintPanel result={ref.result} />
                  <div className="ref-options" role="radiogroup" aria-label="How to use the reference design">
                    <button className={`ref-option ${refOpt === "reference" ? "on" : ""}`} role="radio" aria-checked={refOpt === "reference"} onClick={() => { setRefOpt("reference"); applyDirection({ option: "reference", paletteId: "reference" }); }}>
                      <span className="ref-opt-head"><span className="radio" />Follow the reference layout &amp; styling</span>
                      <span className="field-hint">The measured hero, navigation, section order, type and colours.</span>
                    </button>
                    <div className={`ref-option ${refOpt === "palette" ? "on" : ""}`}>
                      <button className="ref-opt-head" role="radio" aria-checked={refOpt === "palette"} onClick={() => { setRefOpt("palette"); applyDirection({ option: "palette", paletteId: refPalette }); }}>
                        <span className="radio" />Reference layout, different palette
                      </button>
                      <div className="ref-palettes">
                        {REF_PALETTES.map((palette) => (
                          <button
                            key={palette.id}
                            className={`ref-palette ${refPalette === palette.id ? "on" : ""}`}
                            title={palette.label}
                            onClick={() => { setRefPalette(palette.id); setRefOpt("palette"); applyDirection({ option: "palette", paletteId: palette.id }); }}
                          >
                            <i style={{ background: palette.id === "reference" ? draft.blueprint?.colors?.background || "#222" : palette.bg }} />
                            <i style={{ background: palette.id === "reference" ? draft.blueprint?.colors?.accent || "#d7a14a" : palette.accent }} />
                            <span>{palette.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={`ref-option ${refOpt === "structure" ? "on" : ""}`}>
                      <button className="ref-opt-head" role="radio" aria-checked={refOpt === "structure"} onClick={() => { setRefOpt("structure"); applyDirection({ option: "structure", structureTemplateId: refTemplate }); }}>
                        <span className="radio" />Reference style on a Portfolify structure
                      </button>
                      <div className="row gap-8" style={{ marginTop: 8 }}>
                        <select value={refTemplate} aria-label="Template structure" onChange={(e) => { setRefTemplate(e.target.value); setRefOpt("structure"); applyDirection({ option: "structure", structureTemplateId: e.target.value }); }}>
                          {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name} — {t.kicker}</option>)}
                        </select>
                      </div>
                    </div>
                    <button className={`ref-option ${refOpt === "custom" ? "on" : ""}`} role="radio" aria-checked={refOpt === "custom"} onClick={() => { setRefOpt("custom"); applyDirection({ option: "reference", paletteId: "reference" }); }}>
                      <span className="ref-opt-head"><span className="radio" />Customize the generated design</span>
                      <span className="field-hint">Start from the reference layout, then adjust colours, type, background and sections in the editor.</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="card card-pad" id="template-marketplace-card" style={{ marginBottom: 24 }}>
                  {refMode && (
                    <div className="row gap-8" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                      <p className="field-hint">Choosing a template replaces the reference layout — your reference palette and content stay.</p>
                      <button className="btn btn-ghost btn-sm" onClick={() => { setTemplateChosen(false); setShowTemplates(false); applyDirection({ option: "reference", paletteId: "reference", capture: false }); }}>Use reference design</button>
                    </div>
                  )}
                  <TemplateMarketplace value={draft.theme} onChange={(id) => { setTemplateChosen(true); patch({ theme: id }); }} sample={draft} />
                </div>
              )}

              {refDesignActive && refValidation && (
                <div className="card card-pad" style={{ marginBottom: 20, borderColor: refValidation.passed ? "var(--sage-line, var(--line))" : "var(--amber-line)" }}>
                  <div className="row gap-8" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <div className="panel-title" style={{ margin: 0 }}>
                      <Icon name={refValidation.passed ? "check" : "alert"} size={13} style={{ display: "inline", marginRight: 6 }} />
                      Reference design validation · {refValidation.score}%
                    </div>
                    <span className="chip" style={{ height: 22 }}>{refValidation.passed ? "Ready to generate" : "Needs attention"}</span>
                  </div>
                  <div className="ref-validation-grid">
                    {refValidation.checks.map((check) => (
                      <span key={check.id} className={`ref-check ${check.ok ? "ok" : "fail"}`} title={check.detail}>
                        <Icon name={check.ok ? "check" : "alert"} size={10} />{check.label}
                      </span>
                    ))}
                  </div>
                  {!refValidation.passed && (
                    <p className="field-hint mt-8" style={{ color: "var(--amber)" }}>
                      {refValidation.failures.map((f) => `${f.label}${f.detail ? ` (${f.detail})` : ""}`).join(" · ")}. Choose “Use reference design” or switch to a template before generating.
                    </p>
                  )}
                </div>
              )}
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
              <div className="sig-block" id="theme-library" style={{ marginTop: 24 }}>
                <div className="theme-library-head" style={{ marginBottom: 12 }}>
                  <div>
                    <div className="panel-title">Want something even more specific?</div>
                    <p className="field-hint">Beyond the {TEMPLATES.length} templates there are {roomTotal.toLocaleString()} generated rooms — five layout engines recomposed across {PALETTES.length} palettes, {VARIANT_FONTS.length} type systems and {VARIANT_RADII.length} corner styles, plus your own saved and captured palettes.</p>
                  </div>
                  <div className="row gap-8" style={{ alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <StyleCapture compact label="Import a style image" />
                    <button className="btn btn-ghost btn-sm" onClick={surprise}>
                      <Icon name="spark" size={13} />Surprise me
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setRoomsOpen((v) => !v)} aria-expanded={roomsOpen}>
                      <Icon name="grid" size={13} />{roomsOpen ? "Hide" : "Browse"} {roomTotal.toLocaleString()} rooms
                    </button>
                  </div>
                </div>
                {roomsOpen && (
                  <>
                    <ThemeBrowser value={draft.theme} onChange={(id) => patch({ theme: id })} sample={draft} />
                    <div className="theme-grid" style={{ marginTop: 20 }}>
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
                  </>
                )}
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
              {stepId === "review" ? "Choose a template" : stepId === "theme" ? "Generate portfolio" : "Continue"}
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
