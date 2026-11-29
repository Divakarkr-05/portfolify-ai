import { Icon } from "./Icons.jsx";

/* Shows what the reference analyser actually measured — sections, navigation,
 * layout, typography, colours, components, spacing and responsive rules —
 * plus honest warnings for anything it could not read. */

const SECTION_ICON = {
  about: "user", projects: "grid", experience: "briefcase", education: "cap",
  skills: "spark", certifications: "award", achievements: "trophy", contact: "mail",
};

function Swatch({ color, label }) {
  if (!color) return null;
  return (
    <span className="bp-swatch" title={`${label} ${color}`}>
      <i style={{ background: color }} />
      <span>{label}</span>
      <b>{color}</b>
    </span>
  );
}

function pageLayoutLabel(layout) {
  const page = layout?.page || {};
  if (page.type === "split" && page.ratios) return `split page · ${page.ratios.join("/")}${page.sticky ? ` · sticky ${page.sticky}` : ""}`;
  if (page.type === "content-aside" && page.ratios) return `content + aside · ${page.ratios.join("/")}${page.sticky ? ` · sticky ${page.sticky}` : ""}`;
  const cols = layout?.columns || 1;
  return `${(layout?.system || "").replace(/-/g, " ")} · ${cols} column${cols === 1 ? "" : "s"}`;
}
function fontSource(tokens) {
  const ev = tokens?.typography?.evidence?.heading;
  if (!ev) return "";
  return { "webfont-loaded": "webfont", installed: "installed font", "system-stack": "system stack", "declared-not-available": "declared, not served" }[ev.source] || ev.source || "";
}
function cardSurface(tokens, comps) {
  const c = comps?.cards || {};
  if (c.style === "hover") return "transparent · hover surface";
  if (c.style === "rows") return "list rows";
  const sh = tokens?.shape || {};
  return `${sh.shadow ? "shadowed" : "flat"}${sh.border ? " · bordered" : ""}${sh.radius_px ? ` · ${sh.radius_px}px radius` : ""}`;
}
function backgroundLabel(tokens) {
  const g = tokens?.backgrounds?.global || {};
  const pointer = (g.layers || []).some((l) => l && l.pointer);
  if (g.type && g.type !== "solid") return `${g.type}${pointer ? " · pointer spotlight" : ""}`;
  return tokens?.colors?.gradient?.enabled ? `gradient ${tokens.colors.gradient.angle}°` : "solid";
}

export default function BlueprintPanel({ result, compact = false }) {
  if (!result?.blueprint) return null;
  const bp = result.blueprint;
  const sections = bp.sections || [];
  const nav = bp.navigation || {};
  const layout = bp.layout || {};
  const typo = bp.typography || {};
  const colors = bp.colors || {};
  const comps = bp.components || {};
  const spacing = bp.spacing || {};
  const responsive = bp.responsive || {};
  const tokens = bp.tokens || {};
  const fidelity = bp.fidelity || {};
  const signals = fidelity.signals || {};
  const measuredCount = Object.values(signals).filter(Boolean).length;
  const signalCount = Object.keys(signals).length;
  const warnings = result.warnings || bp.warnings || [];
  const measured = bp.method === "browser";
  const method = measured ? "Browser-measured" : "Degraded static analysis";

  return (
    <div className={`bp ${compact ? "compact" : ""}`}>
      <div className="bp-head">
        <div>
          <div className="bp-title">
            <Icon name="globe" size={14} />
            Design blueprint
            <span className={`bp-method ${bp.method}`} title={measured ? "Sections, typography and colours were measured from a rendered page." : "Chromium was unavailable; sections and colours were inferred from raw HTML/CSS and may be less accurate."}>{method}</span>
          </div>
          <p className="field-hint">
            {bp.title || bp.source_url} · confidence {Math.round((bp.confidence || 0) * 100)}%
            {signalCount > 0 && ` · ${measuredCount}/${signalCount} signals measured`}
          </p>
        </div>
        {bp.preview && !compact && <a className="bp-shot-link" href={bp.preview} target="_blank" rel="noopener noreferrer">Open screenshot</a>}
      </div>

      <div className={`bp-body ${bp.preview ? "has-shot" : ""}`}>
        {bp.preview && (
          <figure className="bp-shot">
            <img src={bp.preview} alt="Reference page screenshot used for layout analysis" loading="lazy" />
            <figcaption>Rendered at 1440 px, full page</figcaption>
          </figure>
        )}
        <div className="bp-facts">
          <div className="bp-block">
            <span className="bp-label">Sections detected · {sections.length}</span>
            {sections.length ? (
              <ol className="bp-sections">
                {sections.map((s) => (
                  <li key={`${s.type}-${s.order}`}>
                    <span className="bp-num">{String(s.order + 1).padStart(2, "0")}</span>
                    <Icon name={SECTION_ICON[s.type] || "layers"} size={12} />
                    <span className="bp-sec-type">{s.type}</span>
                    <span className="bp-sec-label">{s.heading || s.label}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="bp-missing">No sections could be identified on this page.</p>
            )}
          </div>

          <div className="bp-grid">
            <div className="bp-kv"><span>Navigation</span><b>{nav.style === "none" ? "none detected" : `${nav.style} · ${nav.count} links`}</b></div>
            <div className="bp-kv"><span>Layout</span><b>{pageLayoutLabel(layout)}</b></div>
            <div className="bp-kv"><span>Container</span><b>{layout.container || "—"} px</b></div>
            <div className="bp-kv"><span>Heading type</span><b>{typo.character || "sans"} · {typo.heading_size ? `${typo.heading_size}px` : "size unknown"}</b></div>
            <div className="bp-kv"><span>Typeface</span><b>{typo.heading_family || "system"}{fontSource(tokens) ? ` · ${fontSource(tokens)}` : ""}</b></div>
            <div className="bp-kv"><span>Spacing</span><b>{spacing.density}{spacing.section_padding ? ` · ${Math.round(spacing.section_padding)}px sections` : ""}</b></div>
            <div className="bp-kv"><span>Components</span><b>{comps.buttons?.count || 0} buttons · {comps.cards?.count || 0} {comps.cards?.style === "hover" ? "hover cards" : comps.cards?.style === "rows" ? "list rows" : "cards"}{comps.timeline ? " · timeline" : ""}</b></div>
            <div className="bp-kv"><span>Mobile</span><b>{responsive.nav_collapse ? "menu collapses" : "nav stays"} · {responsive.mobile_columns || 1} column{responsive.overflow ? " · horizontal overflow" : ""}</b></div>
            <div className="bp-kv"><span>Type scale</span><b>{tokens.typography?.heading_size ? `${tokens.typography.heading_size}px / ${tokens.typography.body_size || 16}px` : "not measured"}</b></div>
            <div className="bp-kv"><span>Card surface</span><b>{cardSurface(tokens, comps)}</b></div>
            <div className="bp-kv"><span>Background</span><b>{backgroundLabel(tokens)}</b></div>
            <div className="bp-kv"><span>Motion</span><b>{tokens.motion?.enabled ? tokens.motion.kind : "none detected"}</b></div>
            <div className="bp-kv"><span>Media</span><b>{tokens.media?.images ?? 0} images{tokens.media?.hero_image ? " · hero image" : ""}</b></div>
          </div>

          <div className="bp-block">
            <span className="bp-label">Colour system</span>
            <div className="bp-swatches">
              <Swatch color={colors.background} label="bg" />
              <Swatch color={colors.ink} label="text" />
              <Swatch color={colors.accent} label="accent" />
              <Swatch color={colors.surface} label="surface" />
            </div>
          </div>
        </div>
      </div>

      {warnings.length > 0 && (
        <ul className="bp-warnings">
          {warnings.map((w, i) => (
            <li key={i}><Icon name="info" size={12} />{w}</li>
          ))}
        </ul>
      )}
      {fidelity.missing?.length > 0 && (
        <p className="field-hint">Not measured: {fidelity.missing.join(", ")}. Those tokens fall back to inferred defaults.</p>
      )}
    </div>
  );
}
