import { render } from "preact";
import "./styles.css";
import "./portfolio.css";
import Landing from "./components/Landing.jsx";
import Dashboard from "./components/Dashboard.jsx";
import Wizard from "./components/Wizard.jsx";
import Editor from "./components/Editor.jsx";
import { DemoPreview, PortfolioPreview, StandalonePortfolio } from "./components/Preview.jsx";
import { Toaster, navigate, useRoute } from "./components/ui.jsx";
import { normalizePortfolio } from "./lib/profile.js";
import { THEMES, themeById, THEME_COUNT } from "./lib/themes.js";

const root = document.getElementById("root");

/* Published page / exported file: the portfolio data is injected server-side */
if (window.__PORTFOLIO__) {
  const data = normalizePortfolio(window.__PORTFOLIO__);
  render(<StandalonePortfolio p={data} />, root);
} else {
  render(<App />, root);
}

function NotFound() {
  return (
    <div className="site" style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <div className="empty-state">
        <span className="eyebrow">404</span>
        <h2 className="display" style={{ fontSize: 44 }}>This page moved on.</h2>
        <p className="muted">The address you opened doesn't exist in this build.</p>
        <div className="row gap-8">
          <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/overview")}>Open workspace</button>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate("/")}>Back to the site</button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const raw = useRoute();
  const [path, query] = raw.split("?");
  const params = new URLSearchParams(query || "");
  const parts = path.split("/").filter(Boolean);

  let view;
  if (!parts.length) view = <Landing />;
  else if (parts[0] === "app") {
    const section = parts[1] || "overview";
    if (section === "create") view = <Wizard initialTheme={params.get("theme") || undefined} />;
    else if (section === "editor" && parts[2]) view = <Editor id={parts[2]} onExit={() => navigate("/app/portfolios")} />;
    else view = <Dashboard section={section} />;
  } else if (parts[0] === "preview") {
    if (parts[1] === "p" && parts[2]) view = <PortfolioPreview id={parts[2]} />;
    else if (THEMES.some((t) => t.id === parts[1]) || themeById(parts[1])?.id === parts[1]) view = <DemoPreview theme={parts[1]} />;
    else view = <NotFound />;
  } else view = <NotFound />;

  return (
    <>
      {view}
      <Toaster />
    </>
  );
}
