import { useState } from "preact/hooks";
import { Modal, toast } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { ROOMS_PER_PALETTE } from "../lib/themeEngine.js";
import { addPalette, removePalette, useCustomPalettes } from "../lib/customPalettes.js";

const PRESETS = [
  { name: "Graphite Gold", mode: "dark", bg: "#101112", ink: "#f0ece3", accent: "#e5b345" },
  { name: "Ink Rose", mode: "dark", bg: "#120b12", ink: "#fbeaf2", accent: "#f2789f" },
  { name: "Paper Teal", mode: "light", bg: "#f8f7f2", ink: "#1d2624", accent: "#0f766e" },
  { name: "Stone Blue", mode: "light", bg: "#f4f5f7", ink: "#1a2331", accent: "#3557b7" },
];

function ColorRow({ label, value, onChange, hint }) {
  return (
    <label className="ps-color">
      <span className="ps-color-label">{label}</span>
      <span className="ps-color-pick">
        <input type="color" value={value} onInput={(e) => onChange(e.target.value)} aria-label={`${label} colour`} />
        <input className="input ps-hex" value={value} onInput={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange(e.target.value)} aria-label={`${label} hex value`} spellCheck={false} />
      </span>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export default function PaletteStudio({ onClose, onSaved }) {
  const { palettes } = useCustomPalettes();
  const [name, setName] = useState("");
  const [mode, setMode] = useState("dark");
  const [bg, setBg] = useState("#0b0b0c");
  const [ink, setInk] = useState("#ece8df");
  const [accent, setAccent] = useState("#e9a93f");
  const [err, setErr] = useState("");

  const rooms = ROOMS_PER_PALETTE[mode] || 0;

  function save(palette) {
    try {
      const res = addPalette({ name: palette.name || name || "Custom palette", mode: palette.mode || mode, bg: palette.bg || bg, ink: palette.ink || ink, accent: palette.accent || accent });
      if (res.duplicate) {
        toast("That palette is already in your library", "info");
      } else {
        toast(`“${res.palette.name}” added — ${res.rooms} new rooms`, "ok");
        onSaved?.(res.palette, res.rooms);
      }
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <Modal
      title="New palette"
      subtitle={`Every palette expands into ${ROOMS_PER_PALETTE.dark} dark or ${ROOMS_PER_PALETTE.light} light rooms`}
      onClose={onClose}
      footer={<>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Done</button>
        <button className="btn btn-primary btn-sm" onClick={() => save({})}>
          <Icon name="plus" size={13} />Add palette · {rooms} rooms
        </button>
      </>}
    >
      <div className="ps-grid">
        <div className="ps-form">
          <label className="field">
            <span className="field-label">Palette name</span>
            <input className="input" value={name} placeholder="e.g. Midnight Copper" onInput={(e) => setName(e.target.value)} />
          </label>
          <div className="field">
            <span className="field-label">Mode</span>
            <div className="row gap-8">
              {["dark", "light"].map((m) => (
                <button key={m} className={`tg-chip ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>{m === "dark" ? "Dark" : "Light"}</button>
              ))}
            </div>
          </div>
          <ColorRow label="Background" value={bg} onChange={setBg} hint="The page canvas." />
          <ColorRow label="Text" value={ink} onChange={setInk} hint="Headings and body copy." />
          <ColorRow label="Accent" value={accent} onChange={setAccent} hint="Buttons, links, highlights." />
          {err && <p className="field-error">{err}</p>}
        </div>

        <div className="ps-preview" style={{ background: bg, color: ink }}>
          <span className="ps-kicker" style={{ color: accent }}>{mode === "dark" ? "DARK PALETTE" : "LIGHT PALETTE"}</span>
          <strong style={{ fontFamily: '"Instrument Serif", Georgia, serif' }}>Your Name</strong>
          <span className="ps-line" style={{ background: ink, opacity: 0.7 }} />
          <span className="ps-line" style={{ background: ink, opacity: 0.35 }} />
          <span className="ps-pill" style={{ background: accent }}>View work</span>
          <span className="field-hint" style={{ color: ink, opacity: 0.6 }}>{rooms} rooms · {mode === "dark" ? "3 dark layouts" : "2 light layouts"} × 8 type systems × 4 corner styles</span>
        </div>
      </div>

      <div className="ps-presets">
        <div className="field-label" style={{ marginBottom: 8 }}>Quick starts</div>
        <div className="row gap-8" style={{ flexWrap: "wrap" }}>
          {PRESETS.map((p) => (
            <button key={p.name} className="ps-preset" onClick={() => { setMode(p.mode); setBg(p.bg); setInk(p.ink); setAccent(p.accent); setName(p.name); }}>
              <span className="ps-dots">
                <i style={{ background: p.bg }} /><i style={{ background: p.accent }} /><i style={{ background: p.ink }} />
              </span>
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {palettes.length > 0 && (
        <div className="ps-saved">
          <div className="field-label" style={{ marginBottom: 8 }}>Your palettes · {palettes.length}</div>
          <div className="form-stack">
            {palettes.map((p) => (
              <div key={p.id} className="ps-saved-row">
                <span className="ps-dots"><i style={{ background: p.bg }} /><i style={{ background: p.accent }} /><i style={{ background: p.ink }} /></span>
                <span className="ps-saved-name">{p.name}<span className="ps-saved-meta">{p.mode} · {ROOMS_PER_PALETTE[p.mode]} rooms{p.source ? ` · ${p.source}` : ""}</span></span>
                <button className="btn btn-ghost btn-xs" onClick={() => { removePalette(p.id); toast(`Removed “${p.name}”`, "info"); }}>
                  <Icon name="x" size={11} />Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
