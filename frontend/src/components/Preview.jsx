import { useEffect, useState } from "preact/hooks";
import { Icon, Wordmark } from "./Icons.jsx";
import { Portfolio } from "./Portfolio.jsx";
import { navigate, toast } from "./ui.jsx";
import { THEMES } from "../lib/themes.js";
import { demoPortfolio } from "../lib/profile.js";
import { getPortfolio, useWorkspace } from "../lib/store.js";

export function DemoPreview({ theme }) {
  const [current, setCurrent] = useState(theme || THEMES[0].id);
  const [p, setP] = useState(() => demoPortfolio(theme || THEMES[0].id));
  useEffect(() => {
    setP(demoPortfolio(current));
  }, [current]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [current]);

  const t = THEMES.find((x) => x.id === current) || THEMES[0];

  return (
    <div style={{ minHeight: "100dvh", background: "#050506" }}>
      <div className="preview-toolbar" style={{ position: "sticky", top: 0, zIndex: 40, borderRadius: 0, borderBottom: "1px solid var(--line-2)", background: "rgba(12,12,14,0.92)" }}>
        <button className="btn btn-quiet btn-sm" onClick={() => navigate("/")}><Icon name="arrowLeft" size={14} />Back to site</button>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--mute)", marginLeft: 8 }}>Template preview</span>
        <div className="spacer" />
        <div className="demo-tabs">
          {THEMES.map((x) => (
            <button key={x.id} className={current === x.id ? "active" : ""} onClick={() => setCurrent(x.id)}>{x.name}</button>
          ))}
        </div>
        <span className="chip demo">Demonstration data</span>
        <button className="btn btn-primary btn-sm" onClick={() => navigate(`/app/create?theme=${current}`)}>Use this template <Icon name="arrowRight" size={13} /></button>
      </div>
      <div style={{ maxWidth: 1440, margin: "0 auto", boxShadow: "0 40px 120px -40px #000" }}>
        <Portfolio p={p} />
      </div>
      <div style={{ padding: "20px 24px 30px", textAlign: "center", fontSize: 11, color: "var(--mute-2)", fontFamily: "var(--font-mono)" }}>
        {t.name} · {t.tagline} · Rendered live with demonstration content
      </div>
    </div>
  );
}

export function PortfolioPreview({ id }) {
  useWorkspace();
  const p = getPortfolio(id);
  const [device, setDevice] = useState("desktop");

  if (!p) {
    return (
      <div className="app" style={{ display: "grid", placeItems: "center" }}>
        <div className="empty-state">
          <span className="glyph"><Icon name="folder" /></span>
          <h3>Portfolio not found</h3>
          <p>It may have been deleted from this browser's workspace.</p>
          <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/portfolios")}>Back to portfolios</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100dvh", background: "#050506" }}>
      <div className="preview-toolbar" style={{ position: "sticky", top: 0, zIndex: 40, borderRadius: 0, borderBottom: "1px solid var(--line-2)", background: "rgba(12,12,14,0.92)" }}>
        <Wordmark />
        <button className="btn btn-quiet btn-sm" style={{ marginLeft: 8 }} onClick={() => navigate(`/app/editor/${p.id}`)}><Icon name="edit" size={14} />Back to editor</button>
        <div className="spacer" />
        <span className={`chip ${p.status === "published" ? "published" : "draft"}`}><span className="dot" />{p.status === "published" ? "Published" : "Preview · not published"}</span>
        {p.status === "published" && p.publishedUrl && (
          <button className="btn btn-ghost btn-sm" onClick={() => window.open(p.publishedUrl, "_blank", "noopener")}>Open live page <Icon name="external" size={13} /></button>
        )}
        <div className="segmented">
          <button className={device === "desktop" ? "active" : ""} onClick={() => setDevice("desktop")}><Icon name="monitor" size={13} /></button>
          <button className={device === "mobile" ? "active" : ""} onClick={() => setDevice("mobile")}><Icon name="mobile" size={13} /></button>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "center", padding: device === "mobile" ? "24px 0 40px" : 0 }}>
        <div
          style={{
            width: device === "mobile" ? 390 : "100%",
            maxWidth: "100%",
            borderRadius: device === "mobile" ? 26 : 0,
            overflow: "hidden",
            border: device === "mobile" ? "7px solid #1b1b20" : "none",
            boxShadow: device === "mobile" ? "0 40px 80px -30px #000" : "0 40px 120px -40px #000",
            minHeight: device === "mobile" ? "auto" : "calc(100dvh - 56px)",
          }}
        >
          <Portfolio p={p} />
        </div>
      </div>
    </div>
  );
}

/* Standalone published view — also used by exported HTML */
export function StandalonePortfolio({ p }) {
  useEffect(() => {
    document.title = `${p.profile?.name || "Portfolio"}${p.profile?.title ? ` — ${p.profile.title}` : ""}`;
  }, [p]);
  return (
    <div style={{ minHeight: "100dvh" }}>
      <Portfolio p={p} />
    </div>
  );
}

export { toast };
