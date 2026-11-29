import { render } from "preact";
import { useEffect } from "preact/hooks";
import "./styles.css";
import "./portfolio.css";
import Landing from "./components/Landing.jsx";
import Dashboard from "./components/Dashboard.jsx";
import Wizard from "./components/Wizard.jsx";
import Editor from "./components/Editor.jsx";
import { DemoPreview, PortfolioPreview, StandalonePortfolio } from "./components/Preview.jsx";
import { Toaster, StorageBanner, navigate, useRoute } from "./components/ui.jsx";
import { hydrate, useWorkspace } from "./lib/store.js";
import { normalizePortfolio } from "./lib/profile.js";
import { THEMES, themeById, THEME_COUNT } from "./lib/themes.js";

const root = document.getElementById("root");

/* A render crash should never leave a blank page: offer a way back. */
let crashShown = false;
function crashGuard(message) {
  if (crashShown || !root) return;
  crashShown = true;
  const box = document.createElement("div");
  box.className = "storage-banner";
  box.setAttribute("role", "alert");
  box.innerHTML = '<span>Something went wrong while drawing this page. Your drafts are still saved.</span>';
  const btn = document.createElement("button");
  btn.className = "btn btn-light btn-xs";
  btn.textContent = "Reload";
  btn.onclick = () => location.reload();
  box.appendChild(btn);
  document.body.appendChild(box);
  console.error("Portfolify crash:", message);
}
window.addEventListener("error", (e) => e.message && crashGuard(e.message));
window.addEventListener("unhandledrejection", (e) => crashGuard(e.reason?.message || "unhandled rejection"));

/* Published page / exported file: the portfolio data is injected server-side */
if (window.__PORTFOLIO__) {
  const data = normalizePortfolio(window.__PORTFOLIO__);
  render(<StandalonePortfolio p={data} />, root);
} else {
  // Drafts live in IndexedDB, which is asynchronous: show a quiet boot screen
  // for the few milliseconds it takes, then render the real app.
  render(<Boot />, root);
  hydrate()
    .catch(() => {})
    .then(() => render(<App />, root));
}

function Boot() {
  return (
    <div className="boot-screen" aria-busy="true" aria-label="Loading your workspace">
      <div className="boot-mark">P</div>
    </div>
  );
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

/* Every hash route the app actually renders. Anything else must show the 404
   page instead of an empty dashboard shell. */
const APP_SECTIONS = new Set([
  "overview", "create", "portfolios", "templates", "references",
  "inspiration", "seo", "quality", "assistant", "analytics", "settings",
]);

function App() {
  const ws = useWorkspace();
  const raw = useRoute();
  const [path, query] = raw.split("?");
  const params = new URLSearchParams(query || "");
  const parts = path.split("/").filter(Boolean);

  let view;
  if (!parts.length) view = <Landing />;
  else if (parts[0] === "app") {
    const section = parts[1] || "overview";
    if (parts.length > 3) view = <NotFound />;
    else if (section === "create") view = <Wizard initialTheme={params.get("theme") || undefined} />;
    else if (section === "editor" && parts[2]) view = <Editor id={parts[2]} onExit={() => navigate("/app/portfolios")} />;
    else if (APP_SECTIONS.has(section)) view = <Dashboard section={section} />;
    else view = <NotFound />;
  } else if (parts[0] === "preview") {
    if (parts.length > 3) view = <NotFound />;
    else if (parts[1] === "p" && parts[2]) view = <PortfolioPreview id={parts[2]} />;
    else if (parts.length === 2 && (THEMES.some((t) => t.id === parts[1]) || themeById(parts[1])?.id === parts[1])) view = <DemoPreview theme={parts[1]} />;
    else view = <NotFound />;
  } else view = <NotFound />;

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = ws.settings.reducedMotion ? "true" : "false";
  }, [ws.settings.reducedMotion]);

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById("main");
          if (!main) return;
          main.setAttribute("tabindex", "-1");
          main.focus({ preventScroll: true });
          main.scrollIntoView({ block: "start" });
        }}
      >
        Skip to content
      </a>
      <StorageBanner />
      <main id="main">{view}</main>
      <Toaster />
    </>
  );
}
