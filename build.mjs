import { createHash } from "node:crypto";
import { build } from "esbuild";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname);
const fe = path.join(root, "frontend");
const dist = path.join(root, "dist");

const minify = !process.argv.includes("--dev");

// Static files (icons, web manifest) are copied verbatim so a fresh clone can
// build without running the icon generator again.
const staticDir = path.join(fe, "static");
if (existsSync(staticDir)) {
  await mkdir(dist, { recursive: true });
  for (const name of await readdir(staticDir)) {
    try {
      await copyFile(path.join(staticDir, name), path.join(dist, name));
    } catch (err) {
      console.warn(`static asset skipped: ${name} (${err.code || err.message})`);
    }
  }
}

await build({
  entryPoints: [path.join(fe, "src/main.jsx")],
  bundle: true,
  outdir: dist,
  entryNames: "app",
  assetNames: "assets/[name]-[hash]",
  jsx: "automatic",
  jsxImportSource: "preact",
  minify,
  sourcemap: minify ? false : "inline",
  target: ["es2020"],
  legalComments: "none",
  loader: { ".woff2": "file", ".png": "file", ".svg": "file" },
  logLevel: "warning",
});

const css = await readFile(path.join(dist, "app.css"), "utf8");
const js = await readFile(path.join(dist, "app.js"), "utf8");

/* index.html for the server build */
let html = await readFile(path.join(fe, "index.html"), "utf8");
/* content-hashed asset URLs: a new deploy always reaches the browser */
const hashOf = (str) => createHash("sha256").update(str).digest("hex").slice(0, 10);
const vJs = hashOf(js);
const vCss = hashOf(css);
html = html.replace('href="styles.css"', `href="/app.css?v=${vCss}"`).replace('href="app.css"', `href="/app.css?v=${vCss}"`);
html = html.replace('<script src="app.js"></script>', `<script src="/app.js?v=${vJs}"></script>`);
await writeFile(path.join(dist, "index.html"), html, "utf8");

/* single-file build: everything inlined, plus a base64 copy of the assets so
   the in-app "Export HTML" action also works when opened straight from disk */
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
/* the bundle contains literal "</script>" strings (the standalone-export
   template), which would terminate the inline tag early — escape them */
const jsInline = js.replace(/<\/script/gi, "<\\/script");
const cssInline = css.replace(/<\/style/gi, "<\\/style");
const inline = html
  /* replacer functions: string replacements would expand "$&" and "$`"
     sequences that appear in the bundled regex code */
  .replace(/<link rel="stylesheet" href="\/?app\.css[^"]*" \/>/, () => `<style>\n${cssInline}\n</style>`)
  .replace(/<script src="\/?app\.js[^"]*"><\/script>/, () => `<script>/* the downloaded copy has no server of its own: talk to the hosted one */
window.__PF_API_BASE__ = window.__PF_API_BASE__ || "https://portfolify-ytqmy3en.manus.space";</script>
<script>\n${jsInline}\n</script>
<script>window.__PF_ASSETS__={js:"${b64(js)}",css:"${b64(css)}"};</script>`);

const outFile = path.join(root, "Portfolify AI.html");
await writeFile(outFile, inline, "utf8");
await writeFile(path.join(dist, "Portfolify AI.html"), inline, "utf8");

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
console.log(`built app.js ${kb(js)} · app.css ${kb(css)} · single-file ${kb(inline)}${existsSync(outFile) ? "" : " (missing)"}`);
