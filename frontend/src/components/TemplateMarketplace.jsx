import { useMemo, useState } from "preact/hooks";
import { Portfolio } from "./Portfolio.jsx";
import { LazyMount, Modal, Scaled, toast } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { demoPortfolio } from "../lib/profile.js";
import {
  CATEGORIES, STYLES, SORTS, TEMPLATES, popularityOf, recordUse, toggleFavourite, useFavourites,
} from "../lib/templateCatalog.js";

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

function TemplateCard({ t, active, sample, onOpen, onFav, fav, size = "md", showCategory = true }) {
  const preview = useMemo(() => ({ ...(sample || demoPortfolio(t.themeId)), theme: t.themeId }), [sample, t.themeId]);
  return (
    <article className={`tm-card tm-${size} ${active ? "active" : ""}`} data-template={t.id}>
      <button className="tm-thumb" onClick={() => onOpen(t)} aria-label={`Preview ${t.name} template`}>
        <div className="tm-shot" style={{ background: t.palette.bg }}>
          <LazyMount className="tm-live" minHeight={size === "lg" ? 300 : 180}>
            <Scaled designWidth={1280} fill>
              <Portfolio p={preview} />
            </Scaled>
          </LazyMount>
        </div>
        <span className="tm-hover">Open preview <Icon name="eye" size={13} /></span>
      </button>
      <button
        className={`tm-fav ${fav ? "on" : ""}`}
        onClick={(e) => { e.stopPropagation(); onFav(t); }}
        aria-label={fav ? `Remove ${t.name} from favourites` : `Save ${t.name} to favourites`}
        aria-pressed={fav}
      >
        <Icon name="star" size={14} />
      </button>
      {active && <span className="tm-current">Selected</span>}
      <div className="tm-meta">
        <div className="tm-meta-top">
          <h3>{t.name}</h3>
          <span className="tm-pop"><Icon name="chart" size={11} />{fmt(popularityOf(t))}</span>
        </div>
        {showCategory && <div className="tm-cat">{t.categories[0]}</div>}
        <p>{t.blurb}</p>
        <div className="tm-tags">
          {t.styles.slice(0, 3).map((s) => <span key={s}>{s}</span>)}
        </div>
      </div>
    </article>
  );
}

function PreviewModal({ t, sample, active, onClose, onUse }) {
  const [device, setDevice] = useState("desktop");
  const favs = useFavourites();
  const fav = favs.includes(t.id);
  const preview = useMemo(() => ({ ...(sample || demoPortfolio(t.themeId)), theme: t.themeId }), [sample, t.themeId]);
  return (
    <Modal title={t.name} subtitle={t.blurb} wide onClose={onClose}
      footer={<>
        <button className="btn btn-ghost btn-sm" onClick={() => { toggleFavourite(t.id); }}>
          <Icon name="star" size={13} />{fav ? "Favourited" : "Favourite"}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
        <button className="btn btn-primary btn-sm" onClick={() => onUse(t)}>
          Use this template <Icon name="arrowRight" size={13} />
        </button>
      </>}
    >
      <div className="tm-preview">
        <div className="tm-preview-stage">
          <div className="tm-preview-bar">
            <div className="row gap-6">
              <button className={`tg-chip ${device === "desktop" ? "on" : ""}`} onClick={() => setDevice("desktop")}><Icon name="monitor" size={12} />Desktop</button>
              <button className={`tg-chip ${device === "mobile" ? "on" : ""}`} onClick={() => setDevice("mobile")}><Icon name="mobile" size={12} />Mobile</button>
            </div>
            <span className="chip">{device === "desktop" ? "1280 px" : "390 px"}</span>
          </div>
          {device === "desktop" ? (
            <div className="tm-stage-desktop">
              <Scaled designWidth={1280}><Portfolio p={preview} /></Scaled>
            </div>
          ) : (
            <div className="tm-stage-mobile">
              <div className="tm-phone">
                <div className="tm-phone-notch" />
                <div className="tm-phone-screen">
                  <Scaled designWidth={390}><Portfolio p={preview} /></Scaled>
                </div>
              </div>
            </div>
          )}
        </div>
        <aside className="tm-preview-side">
          <span className="tm-kicker">{t.kicker}</span>
          <h3>{t.name}</h3>
          <p className="tm-desc">{t.description}</p>
          <dl className="tm-specs">
            <div><dt>Layout</dt><dd>{t.hero.replace("-", " ")} hero · {t.projectStyle} work</dd></div>
            <div><dt>Navigation</dt><dd>{t.nav === "none" ? "Minimal corner mark" : `${t.nav} navigation`}</dd></div>
            <div><dt>Typography</dt><dd>{t.font.label} · {t.radius.label} corners</dd></div>
            <div><dt>Palette</dt><dd className="tm-swatches">{[t.palette.bg, t.palette.accent, t.palette.ink].map((c) => <i key={c} style={{ background: c }} title={c} />)}</dd></div>
            <div><dt>Sections</dt><dd>{t.sections.length} · {t.sections.slice(0, 4).join(", ")}…</dd></div>
            <div><dt>Uses</dt><dd>{fmt(popularityOf(t))}</dd></div>
          </dl>
          <div className="tm-tags">
            {t.categories.map((c) => <span key={c} className="tm-tag-cat">{c}</span>)}
          </div>
          <div className="tm-tags">
            {t.styles.map((s) => <span key={s}>{s}</span>)}
          </div>
          {active === t.themeId ? (
            <p className="field-hint" style={{ color: "var(--sage)" }}>This template is applied to your portfolio.</p>
          ) : (
            <button className="btn btn-primary btn-block mt-16" onClick={() => onUse(t)}>
              Use this template <Icon name="arrowRight" size={14} />
            </button>
          )}
        </aside>
      </div>
    </Modal>
  );
}

export default function TemplateMarketplace({ value, onChange, sample }) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("All");
  const [style, setStyle] = useState("All");
  const [sort, setSort] = useState("featured");
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [open, setOpen] = useState(null);
  const favs = useFavourites();

  const filtered = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = TEMPLATES.filter((t) => {
      if (category !== "All" && !t.categories.includes(category)) return false;
      if (style !== "All" && !t.styles.includes(style)) return false;
      if (onlyFavs && !favs.includes(t.id)) return false;
      if (!words.length) return true;
      const hay = `${t.name} ${t.blurb} ${t.description} ${t.categories.join(" ")} ${t.styles.join(" ")}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    list = [...list];
    if (sort === "popular") list.sort((a, b) => popularityOf(b) - popularityOf(a));
    if (sort === "newest") list.sort((a, b) => b.added.localeCompare(a.added));
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "featured") list.sort((a, b) => Number(b.featured) - Number(a.featured) || popularityOf(b) - popularityOf(a));
    return list;
  }, [q, category, style, sort, onlyFavs, favs]);

  const browsing = !q && category === "All" && style === "All" && !onlyFavs;
  const featured = TEMPLATES.filter((t) => t.featured);
  const recent = [...TEMPLATES].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 4);

  function use(t) {
    recordUse(t.id);
    onChange(t.themeId);
    setOpen(null);
    toast(`“${t.name}” applied — every section keeps your content`, "ok");
  }

  const onFav = (t) => {
    const on = toggleFavourite(t.id);
    toast(on ? `Saved ${t.name} to favourites` : `Removed ${t.name} from favourites`, "info");
  };

  return (
    <div className="tm" id="template-marketplace">
      <div className="tm-toolbar">
        <div className="tg-search tm-search">
          <Icon name="search" size={14} />
          <input value={q} onInput={(e) => setQ(e.target.value)} placeholder={`Search ${TEMPLATES.length} templates — try “terminal”, “photography” or “editorial”`} aria-label="Search templates" />
          {q && <button className="tg-clear" onClick={() => setQ("")} aria-label="Clear search">×</button>}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort templates">
          {SORTS.map((s) => <option key={s.id} value={s.id}>Sort · {s.label}</option>)}
        </select>
        <button className={`tg-chip tm-fav-filter ${onlyFavs ? "on" : ""}`} onClick={() => setOnlyFavs((v) => !v)} aria-pressed={onlyFavs}>
          <Icon name="star" size={12} />Favourites · {favs.length}
        </button>
      </div>

      <div className="tm-cats" role="tablist" aria-label="Template categories">
        {["All", ...CATEGORIES].map((c) => (
          <button key={c} role="tab" aria-selected={category === c} className={`tm-cat-chip ${category === c ? "on" : ""}`} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>
      <div className="tm-styles">
        <span className="tm-styles-label">Style</span>
        {["All", ...STYLES].map((s) => (
          <button key={s} className={`tm-style-chip ${style === s ? "on" : ""}`} onClick={() => setStyle(s)}>{s}</button>
        ))}
      </div>

      {browsing && (
        <>
          <section className="tm-section">
            <div className="tm-section-head">
              <h2>Featured templates</h2>
              <span className="field-hint">Hand-picked layouts that show the range of the system</span>
            </div>
            <div className="tm-featured">
              {featured.map((t) => (
                <TemplateCard key={t.id} t={t} size="lg" active={value === t.themeId} sample={sample} onOpen={setOpen} onFav={onFav} fav={favs.includes(t.id)} />
              ))}
            </div>
          </section>
          <section className="tm-section">
            <div className="tm-section-head">
              <h2>Recently added</h2>
              <span className="field-hint">Newest templates in the library</span>
            </div>
            <div className="tm-recent">
              {recent.map((t) => (
                <TemplateCard key={t.id} t={t} size="sm" active={value === t.themeId} sample={sample} onOpen={setOpen} onFav={onFav} fav={favs.includes(t.id)} />
              ))}
            </div>
          </section>
        </>
      )}

      <section className="tm-section">
        <div className="tm-section-head">
          <h2>{browsing ? "All templates" : `${filtered.length} template${filtered.length === 1 ? "" : "s"}`}</h2>
          <span className="field-hint">{category !== "All" ? category : style !== "All" ? `${style} style` : onlyFavs ? "Your favourites" : "Every template is a complete, responsive layout"}</span>
        </div>
        {filtered.length === 0 ? (
          <div className="empty-state" style={{ padding: "40px 0" }}>
            <p className="muted">No template matches those filters yet.</p>
            <button className="btn btn-ghost btn-sm mt-12" onClick={() => { setQ(""); setCategory("All"); setStyle("All"); setOnlyFavs(false); }}>Reset filters</button>
          </div>
        ) : (
          <div className="tm-grid">
            {filtered.map((t) => (
              <TemplateCard key={t.id} t={t} active={value === t.themeId} sample={sample} onOpen={setOpen} onFav={onFav} fav={favs.includes(t.id)} />
            ))}
          </div>
        )}
      </section>

      {open && (
        <PreviewModal t={open} sample={sample} active={value} onClose={() => setOpen(null)} onUse={use} />
      )}
    </div>
  );
}
