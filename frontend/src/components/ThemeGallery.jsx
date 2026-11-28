import { useEffect, useMemo, useState } from "preact/hooks";
import { THEMES, VARIANT_THEMES, THEME_COUNT, FEATURED_VARIANTS, FACETS, themeById } from "../lib/themes.js";
import { Portfolio } from "./Portfolio.jsx";
import { Modal, Scaled } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { demoPortfolio } from "../lib/profile.js";

const PAGE = 24;

/* Lightweight swatch card: palette, type and geometry at a glance */
export function ThemeCard({ t, active, onSelect, onPreview, size = "md" }) {
  const pal = t.palette || { bg: t.swatches[0], ink: t.swatches[2], accent: t.swatches[1] };
  const radius = t.radius ? t.radius.md : "10px";
  const font = t.font ? t.font.css : t.headingFont === "Newsreader" ? '"Newsreader", serif' : '"Space Grotesk", sans-serif';
  return (
    <div
      className={`tg-card tg-${size} ${active ? "active" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={() => onSelect?.(t.id)}
      onKeyDown={(e) => e.key === "Enter" && onSelect?.(t.id)}
      title={`${t.name} — ${t.tagline}`}
    >
      <div className="tg-thumb" style={{ background: pal.bg, color: pal.ink }}>
        <div className="tg-thumb-inner">
          <span className="tg-kicker" style={{ color: pal.accent }}>{t.signature ? "Signature" : t.palette?.name}</span>
          <span className="tg-title" style={{ fontFamily: font }}>Aa</span>
          <span className="tg-bar" style={{ background: pal.ink, opacity: 0.75, width: "72%" }} />
          <span className="tg-bar" style={{ background: pal.ink, opacity: 0.35, width: "54%" }} />
          <span className="tg-pill" style={{ background: pal.accent, borderRadius: radius }} />
        </div>
        {onPreview && (
          <button className="tg-eye" onClick={(e) => { e.stopPropagation(); onPreview(t.id); }} aria-label={`Preview ${t.name}`}>
            <Icon name="eye" size={13} />
          </button>
        )}
        {active && <span className="tg-check"><Icon name="check" size={11} /></span>}
      </div>
      <div className="tg-meta">
        <div className="tg-name">{t.name}</div>
        <div className="tg-sub">{t.font ? t.font.short : t.headingFont}{t.radius ? ` · ${t.radius.label}` : ""}</div>
      </div>
    </div>
  );
}

function matches(t, q) {
  if (!q) return true;
  const hay = `${t.name} ${t.tagline} ${(t.tags || []).join(" ")} ${t.layout || ""}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

export function ThemeBrowser({ value, onChange, onPreview, limit, showSignature = true, compact = false }) {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("all");
  const [engine, setEngine] = useState("all");
  const [font, setFont] = useState("all");
  const [radius, setRadius] = useState("all");
  const [shown, setShown] = useState(PAGE);

  const pool = useMemo(() => (showSignature ? [...THEMES, ...VARIANT_THEMES] : VARIANT_THEMES), [showSignature]);
  const results = useMemo(() => {
    const list = pool.filter((t) =>
      (mode === "all" || t.mode === mode) &&
      (engine === "all" || (t.layout || t.id) === engine) &&
      (font === "all" || t.font?.id === font) &&
      (radius === "all" || t.radius?.id === radius) &&
      matches(t, q)
    );
    return list;
  }, [pool, q, mode, engine, font, radius]);

  useEffect(() => { setShown(PAGE); }, [q, mode, engine, font, radius]);

  const visible = limit ? results.slice(0, limit) : results.slice(0, shown);
  const active = value;

  return (
    <div className={`tg-browser ${compact ? "tg-compact" : ""}`}>
      <div className="tg-toolbar">
        <div className="tg-search">
          <Icon name="search" size={14} />
          <input value={q} onInput={(e) => setQ(e.target.value)} placeholder={`Search ${pool.length.toLocaleString()} themes — try “ember serif” or “glass”`} aria-label="Search themes" />
          {q && <button className="tg-clear" onClick={() => setQ("")} aria-label="Clear search">×</button>}
        </div>
        <div className="tg-filters">
          {["all", "dark", "light"].map((m) => (
            <button key={m} className={`tg-chip ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>{m === "all" ? "All" : m === "dark" ? "Dark" : "Light"}</button>
          ))}
          <select value={engine} onChange={(e) => setEngine(e.target.value)} aria-label="Layout">
            <option value="all">Any layout</option>
            {FACETS.engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <select value={font} onChange={(e) => setFont(e.target.value)} aria-label="Typography">
            <option value="all">Any type</option>
            {FACETS.fonts.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <select value={radius} onChange={(e) => setRadius(e.target.value)} aria-label="Corners">
            <option value="all">Any corners</option>
            {FACETS.radii.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
      </div>
      <div className="tg-count">
        <span>{results.length.toLocaleString()} theme{results.length === 1 ? "" : "s"}</span>
        {value && <span className="tg-current">Current · {themeById(value).name}</span>}
      </div>
      {visible.length === 0 ? (
        <div className="empty-state" style={{ padding: "40px 0" }}>
          <p className="muted">No theme matches those filters.</p>
          <button className="btn btn-ghost btn-sm mt-12" onClick={() => { setQ(""); setMode("all"); setEngine("all"); setFont("all"); setRadius("all"); }}>Reset filters</button>
        </div>
      ) : (
        <div className="tg-grid">
          {visible.map((t) => (
            <ThemeCard key={t.id} t={t} active={active === t.id} onSelect={onChange} onPreview={onPreview} />
          ))}
        </div>
      )}
      {!limit && results.length > shown && (
        <div className="tg-more">
          <button className="btn btn-ghost btn-sm" onClick={() => setShown((n) => n + PAGE * 2)}>Show more · {results.length - shown} left</button>
        </div>
      )}
    </div>
  );
}

export function ThemeGalleryModal({ value, onChange, onClose }) {
  const [preview, setPreview] = useState(null);
  const demo = useMemo(() => demoPortfolio(value || THEMES[0].id), [value]);
  const t = preview ? themeById(preview) : null;
  return (
    <Modal title="Theme library" subtitle={`${(THEMES.length + THEME_COUNT).toLocaleString()} themes · palette × typography × corners × layout`} wide onClose={onClose}
      footer={<button className="btn btn-ghost btn-sm" onClick={onClose}>Done</button>}>
      <ThemeBrowser value={value} onChange={(id) => { onChange(id); }} onPreview={(id) => setPreview(id)} />
      {preview && (
        <Modal title={t.name} subtitle={t.description || t.tagline} wide onClose={() => setPreview(null)}
          footer={<>
            <button className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>Close</button>
            <button className="btn btn-primary btn-sm" onClick={() => { onChange(preview); setPreview(null); }}>Use this theme <Icon name="arrowRight" size={13} /></button>
          </>}>
          <div style={{ border: "1px solid var(--line-2)", borderRadius: 10, overflow: "hidden" }}>
            <div className="preview-toolbar"><span className="url"><Icon name="lock" size={11} />portfolify.ai/p/your-name</span><span className="chip" style={{ height: 22 }}>{t.mode === "dark" ? "Dark" : "Light"}</span></div>
            <div style={{ position: "relative", height: "58vh" }}>
              <Scaled designWidth={1280}><Portfolio p={{ ...demo, theme: preview }} /></Scaled>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

export { FEATURED_VARIANTS };
