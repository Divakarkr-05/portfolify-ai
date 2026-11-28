import { useEffect, useMemo, useState } from "preact/hooks";
import { THEMES, VARIANT_THEMES, THEME_COUNT, FEATURED_VARIANTS, FACETS, PALETTES, themeById } from "../lib/themes.js";
import { Portfolio } from "./Portfolio.jsx";
import { LazyMount, Modal, Scaled } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { demoPortfolio } from "../lib/profile.js";
import { useCustomPalettes, useRoomTotal } from "../lib/customPalettes.js";
import PaletteStudio from "./PaletteStudio.jsx";
import StyleCapture from "./StyleCapture.jsx";

const PAGE = 24;

/* Live preview card: each theme renders the real portfolio component, so what
   you see in the grid is exactly what the theme produces. Rendering is deferred
   until the card scrolls into view, because a full page per card is expensive. */
export function ThemeCard({ t, active, onSelect, onPreview, sample, size = "md" }) {
  const pal = t.palette || { bg: t.swatches[0], ink: t.swatches[2], accent: t.swatches[1] };
  const preview = useMemo(() => ({ ...(sample || demoPortfolio(t.id)), theme: t.id }), [sample, t.id]);
  return (
    <div
      className={`tg-card tg-${size} ${active ? "active" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      aria-label={`${t.name} — ${t.tagline}`}
      onClick={() => onSelect?.(t.id)}
      onKeyDown={(e) => e.key === "Enter" && onSelect?.(t.id)}
      title={`${t.name} — ${t.tagline}`}
    >
      <div className="tg-thumb" style={{ background: pal.bg }}>
        <LazyMount className="tg-live" minHeight={120}>
          <Scaled designWidth={1280} fill>
            <Portfolio p={preview} />
          </Scaled>
        </LazyMount>
        <span className={`tg-badge ${t.custom ? "tg-badge-custom" : ""}`}>
          {t.custom ? `Custom · ${t.palette?.name || "Yours"}` : t.signature ? "Signature" : t.palette?.name || "Theme"}
        </span>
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

export function ThemeBrowser({ value, onChange, onPreview, limit, showSignature = true, compact = false, sample }) {
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("all");
  const [engine, setEngine] = useState("all");
  const [palette, setPalette] = useState("all");
  const [font, setFont] = useState("all");
  const [radius, setRadius] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [mine, setMine] = useState(false);
  const [studio, setStudio] = useState(false);
  const { variants: customVariants, palettes: customPalettes } = useCustomPalettes();

  const paletteOptions = useMemo(() => [...customPalettes, ...PALETTES], [customPalettes]);
  const pool = useMemo(
    () => (showSignature ? [...customVariants, ...THEMES, ...VARIANT_THEMES] : [...customVariants, ...VARIANT_THEMES]),
    [showSignature, customVariants]
  );
  const results = useMemo(() => {
    const list = pool.filter((t) =>
      (!mine || t.custom) &&
      (mode === "all" || t.mode === mode) &&
      (engine === "all" || (t.layout || t.id) === engine) &&
      (palette === "all" || t.palette?.id === palette) &&
      (font === "all" || t.font?.id === font) &&
      (radius === "all" || t.radius?.id === radius) &&
      matches(t, q)
    );
    return list;
  }, [pool, q, mode, engine, palette, font, radius, mine]);

  useEffect(() => { setShown(PAGE); }, [q, mode, engine, palette, font, radius, mine]);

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
          <select value={palette} onChange={(e) => setPalette(e.target.value)} aria-label="Palette">
            <option value="all">Any palette</option>
            {paletteOptions.map((p) => <option key={p.id} value={p.id}>{p.name}{p.custom ? " · custom" : ""}</option>)}
          </select>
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
          <button className={`tg-chip ${mine ? "on" : ""}`} onClick={() => setMine((v) => !v)} aria-pressed={mine}>
            My palettes · {customVariants.length}
          </button>
          <button className="btn btn-ghost btn-xs tg-studio-btn" onClick={() => setStudio(true)}>
            <Icon name="palette" size={12} />New palette
          </button>
          <StyleCapture compact label="From an image" />
        </div>
      </div>
      <div className="tg-count">
        <span>{results.length.toLocaleString()} theme{results.length === 1 ? "" : "s"}</span>
        {customPalettes.length > 0 && <span className="tg-current">{customPalettes.length} custom palette{customPalettes.length === 1 ? "" : "s"} · {customVariants.length.toLocaleString()} rooms</span>}
        {value && <span className="tg-current">Current · {themeById(value).name}</span>}
      </div>
      {visible.length === 0 ? (
        <div className="empty-state" style={{ padding: "40px 0" }}>
          <p className="muted">No theme matches those filters.</p>
          <button className="btn btn-ghost btn-sm mt-12" onClick={() => { setQ(""); setMode("all"); setPalette("all"); setEngine("all"); setFont("all"); setRadius("all"); }}>Reset filters</button>
        </div>
      ) : (
        <div className="tg-grid">
          {visible.map((t) => (
            <ThemeCard key={t.id} t={t} active={active === t.id} onSelect={onChange} onPreview={onPreview} sample={sample} />
          ))}
        </div>
      )}
      {!limit && results.length > shown && (
        <div className="tg-more">
          <button className="btn btn-ghost btn-sm" onClick={() => setShown((n) => n + PAGE * 2)}>Show more · {results.length - shown} left</button>
        </div>
      )}
      {studio && <PaletteStudio onClose={() => setStudio(false)} onSaved={() => setMine(true)} />}
    </div>
  );
}

export function ThemeGalleryModal({ value, onChange, onClose }) {
  const [preview, setPreview] = useState(null);
  const roomTotal = useRoomTotal(THEMES.length + THEME_COUNT);
  const demo = useMemo(() => demoPortfolio(value || THEMES[0].id), [value]);
  const t = preview ? themeById(preview) : null;
  return (
    <Modal title="Theme library" subtitle={`${roomTotal.toLocaleString()} themes · palette × typography × corners × layout`} wide onClose={onClose}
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
