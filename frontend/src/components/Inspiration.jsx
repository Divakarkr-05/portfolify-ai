import { useEffect, useMemo, useState } from "preact/hooks";
import { Icon } from "./Icons.jsx";
import { navigate, toast } from "./ui.jsx";
import { themeById } from "../lib/themes.js";
import { addPalette, paletteFromSwatches } from "../lib/customPalettes.js";
import { extractPaletteFromUrl } from "../lib/imagePalette.js";

const fmtDate = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  } catch { return iso; }
};

export default function Inspiration({ onUse }) {
  const [feed, setFeed] = useState({ items: [], updatedAt: null, source: null, sourceUrl: null, total: 0 });
  const [state, setState] = useState("loading");
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("all");
  const [expanded, setExpanded] = useState(null);
  const [shown, setShown] = useState(12);

  /* Take the colours of an imported portfolio design into the theme gallery. */
  async function capturePalette(i) {
    /* Read the real screenshot first — its colours are what the design uses.
       The feed's swatch list is only a fallback when the image cannot be read. */
    let found = null;
    try {
      found = await extractPaletteFromUrl(i.image);
    } catch {
      found = null;
    }
    if (!found) {
      found = paletteFromSwatches({
        name: `${i.name} palette`,
        mode: i.mode,
        swatches: i.swatches || [],
        accent: i.accent,
        source: "Inspiration",
      });
    }
    const res = addPalette({ ...found, name: `${i.name} palette`, source: "Inspiration" });
    if (res.duplicate) toast(`“${res.palette.name}” is already in your gallery`, "info");
    else toast(`Style captured from ${i.name} — ${res.rooms} new rooms in the gallery`, "ok");
  }

  useEffect(() => {
    let alive = true;
    fetch("/api/inspiration?limit=120")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => { if (alive) { setFeed(data); setState("ready"); } })
      .catch(() => alive && setState("error"));
    return () => { alive = false; };
  }, []);

  const items = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (feed.items || []).filter((i) => {
      if (mode !== "all" && i.mode !== mode) return false;
      if (!words.length) return true;
      const hay = `${i.name} ${i.url} ${i.palette} ${i.mode} ${i.theme}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [feed, q, mode]);

  useEffect(() => { setShown(12); }, [q, mode]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inspiration</h1>
          <p className="page-sub">
            Real portfolios pulled from the public developer-portfolios directory, screenshotted and matched to a theme in this library.
          </p>
        </div>
        <div className="page-actions">
          <span className="chip"><span className="dot" style={{ background: "var(--green, #7fd47a)" }} />Live source</span>
        </div>
      </div>

      <div className="card card-pad insp-toolbar">
        <div className="tg-search" style={{ flex: 1 }}>
          <Icon name="search" size={15} />
          <input value={q} onInput={(e) => setQ(e.target.value)} placeholder="Search portfolios — by person, site, palette (e.g. “ember”) or layout" aria-label="Search inspiration" />
          {q && <button className="tg-clear" onClick={() => setQ("")} aria-label="Clear">×</button>}
        </div>
        <div className="tg-filters">
          {["all", "dark", "light"].map((m) => (
            <button key={m} className={`tg-chip ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>
              {m === "all" ? "All" : m === "dark" ? "Dark" : "Light"}
            </button>
          ))}
        </div>
      </div>

      <div className="insp-meta">
        <span>{items.length} of {feed.items?.length || 0} portfolios</span>
        <span>Source · <a href={feed.sourceUrl || "#"} target="_blank" rel="noreferrer noopener">{feed.source ? "developer-portfolios" : "—"}</a></span>
        <span>Updated · {fmtDate(feed.updatedAt)}</span>
      </div>

      {state === "loading" && <div className="empty-state"><p className="muted">Loading the latest designs…</p></div>}
      {state === "error" && (
        <div className="empty-state">
          <p className="muted">The inspiration feed could not be loaded.</p>
          <p className="field-hint">The library is synced by <code>scripts/sync_inspiration.py</code>. Run it once to populate the feed.</p>
        </div>
      )}

      {state === "ready" && (
        <div className="insp-grid">
          {items.slice(0, shown).map((i) => (
            <article className="insp-card" key={i.id}>
              <button className="insp-shot" onClick={() => setExpanded(i)} aria-label={`Preview ${i.name}`}>
                <img src={i.image} alt={`${i.name} portfolio screenshot`} loading="lazy" />
                <span className="insp-mode">{i.mode}</span>
              </button>
              <div className="insp-body">
                <div className="insp-name">{i.name}</div>
                <div className="insp-host">{i.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</div>
                <div className="insp-row">
                  <div className="tpl-swatches" style={{ marginTop: 0 }}>
                    {i.swatches?.slice(0, 4).map((c) => <i key={c} style={{ background: c }} />)}
                  </div>
                  <span className="insp-theme">{(themeById(i.theme) || {}).name || i.theme}</span>
                </div>
                <div className="insp-actions">
                  <button className="btn btn-primary btn-xs" onClick={() => onUse(i.theme)}>Use this look <Icon name="arrowRight" size={12} /></button>
                  <button className="btn btn-ghost btn-xs" onClick={() => capturePalette(i)} aria-label={`Save ${i.name} palette to the theme gallery`}><Icon name="palette" size={12} />Save palette</button>
                  <a className="btn btn-ghost btn-xs" href={i.url} target="_blank" rel="noreferrer noopener">Open site <Icon name="arrowUpRight" size={12} /></a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {state === "ready" && items.length > shown && (
        <div className="tg-more">
          <button className="btn btn-ghost btn-sm" onClick={() => setShown((n) => n + 12)}>Show more · {items.length - shown} left</button>
        </div>
      )}
      {state === "ready" && !(feed.items || []).length && (
        <div className="empty-state">
          <p className="muted">The inspiration feed is empty right now.</p>
          <p className="field-hint">Run <code>python3 scripts/sync_inspiration.py</code> to pull the latest portfolios.</p>
        </div>
      )}
      {state === "ready" && (feed.items || []).length > 0 && !items.length && (
        <div className="empty-state">
          <p className="muted">Nothing matches “{q}”.</p>
          <button className="btn btn-ghost btn-sm mt-12" onClick={() => { setQ(""); setMode("all"); }}>Reset</button>
        </div>
      )}

      {expanded && (
        <div className="insp-lightbox" onClick={() => setExpanded(null)} role="dialog" aria-label={expanded.name}>
          <div className="insp-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <img src={expanded.image} alt={`${expanded.name} portfolio`} />
            <div className="insp-lightbox-bar">
              <div>
                <strong>{expanded.name}</strong>
                <span className="insp-host">{expanded.url.replace(/^https?:\/\//, "")}</span>
              </div>
              <div className="row gap-8">
                <a className="btn btn-ghost btn-sm" href={expanded.url} target="_blank" rel="noreferrer noopener">Visit site <Icon name="arrowUpRight" size={13} /></a>
                <button className="btn btn-ghost btn-sm" onClick={() => capturePalette(expanded)}><Icon name="palette" size={13} />Save palette</button>
                <button className="btn btn-primary btn-sm" onClick={() => onUse(expanded.theme)}>Build with {(themeById(expanded.theme) || {}).name || expanded.theme}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setExpanded(null)}><Icon name="x" size={14} /></button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export { navigate };
