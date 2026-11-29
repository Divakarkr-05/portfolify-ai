/* Publishing helpers: standalone HTML export, downloads, URL utilities */

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename, text, type = "text/plain") {
  downloadBlob(filename, new Blob([text], { type }));
}

let assetCache = null;
export async function loadAssets() {
  if (assetCache) return assetCache;
  if (window.__PF_ASSETS__ && window.__PF_ASSETS__.js) {
    const dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    assetCache = { js: dec(window.__PF_ASSETS__.js), css: dec(window.__PF_ASSETS__.css) };
    return assetCache;
  }
  const [cssRes, jsRes] = await Promise.all([fetch("app.css"), fetch("app.js")]);
  if (!cssRes.ok || !jsRes.ok) throw new Error("App assets could not be loaded for export.");
  assetCache = { css: await cssRes.text(), js: await jsRes.text() };
  return assetCache;
}

const FONTS =
  '<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,700;1,9..40,400&family=IBM+Plex+Mono:wght@400;500&family=Roboto:wght@400;500;700&family=Inter:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&family=Montserrat:wght@400;500;600;700&family=Lora:wght@400;500;600&family=Playfair+Display:wght@400;500;600;700&family=Work+Sans:wght@400;500;600&family=Open+Sans:wght@400;500;600&family=Raleway:wght@400;500;600&family=Ubuntu:wght@400;500;700&family=Source+Sans+3:wght@400;500;600&display=swap" rel="stylesheet">';

export async function buildStandaloneHtml(p) {
  const { css, js } = await loadAssets();
  const name = p.profile?.name || "Portfolio";
  const title = p.profile?.title || "";
  const about = (p.profile?.about || p.profile?.intro || "").slice(0, 180);
  const data = JSON.stringify(p).replace(/</g, "\\u003c");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(name)}${title ? ` — ${esc(title)}` : ""}</title>
<meta name="description" content="${esc(about)}" />
<meta property="og:title" content="${esc(name)}${title ? ` — ${esc(title)}` : ""}" />
<meta property="og:description" content="${esc(about)}" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
${FONTS}
<style>${css}</style>
<script>window.__PORTFOLIO__=${data};</script>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>`;
}

export async function exportPortfolioHtml(p) {
  const html = await buildStandaloneHtml(p);
  downloadText(`${(p.profile?.name || "portfolio").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`, html, "text/html");
  return html.length;
}

export function slugFor(p) {
  if (p.slug) return p.slug;
  const base = (p.profile?.name || p.name || "portfolio").toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 34) || "portfolio";
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

export function displayHost() {
  if (location.protocol === "http:" || location.protocol === "https:") return location.host;
  return "your-published-site";
}

export function isOfflineFile() {
  return location.protocol === "file:";
}
