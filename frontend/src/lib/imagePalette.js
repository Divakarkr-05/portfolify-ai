/* Pull a usable palette out of a screenshot or photo.
 *
 * Screenshots of portfolios are mostly one canvas colour, one text colour and a
 * small highlight, so a coarse colour cube (16 levels per channel) is enough.
 * We keep the heaviest bucket for the canvas, the heaviest opposite-extreme
 * bucket for text, and the most saturated mid-weight bucket for the accent.
 */
const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
const luma = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const sat = ([r, g, b]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
};

function fromPixels(data) {
  const buckets = new Map();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 160) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    cur.n += 1; cur.r += r; cur.g += g; cur.b += b;
    buckets.set(key, cur);
    total += 1;
  }
  if (!total) throw new Error("That image has no readable pixels.");
  const list = [...buckets.values()]
    .map((c) => ({ n: c.n / total, rgb: [c.r / c.n, c.g / c.n, c.b / c.n] }))
    .sort((a, b) => b.n - a.n);

  const avgLuma = list.reduce((s, c) => s + luma(c.rgb) * c.n, 0);
  const mode = avgLuma < 0.5 ? "dark" : "light";

  const canvasSide = list.filter((c) => (mode === "dark" ? luma(c.rgb) < 0.3 : luma(c.rgb) > 0.5));
  const inkSide = list.filter((c) => (mode === "dark" ? luma(c.rgb) > 0.75 : luma(c.rgb) < 0.25));
  const bg = (canvasSide[0] || list[0]).rgb;
  const ink = (inkSide[0] || (mode === "dark" ? [242, 237, 228] : [28, 27, 25])).rgb;

  const d = (x, y) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
  const accentPick = list
    .filter((c) => sat(c.rgb) > 0.3 && c.n > 0.0008 && d(c.rgb, bg) > 140 && d(c.rgb, ink) > 140)
    .sort((a, b) => sat(b.rgb) * Math.sqrt(b.n) - sat(a.rgb) * Math.sqrt(a.n))[0];

  /* No distinct highlight in the design? A near-monochrome palette reads better
     than an accent that is almost the canvas colour. */
  const accent = accentPick ? accentPick.rgb : ink;

  return {
    mode,
    bg: hex(...bg),
    ink: hex(...ink),
    accent: hex(...accent),
    swatches: list.slice(0, 5).map((c) => hex(...c.rgb)),
  };
}

export function extractPaletteFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 80;
        const ratio = Math.min(1, size / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        resolve(fromPixels(ctx.getImageData(0, 0, w, h).data));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("That image could not be read."));
    img.src = dataUrl;
  });
}

export function extractPaletteFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => extractPaletteFromDataUrl(String(reader.result)).then(resolve, reject);
    reader.onerror = () => reject(new Error("That file could not be opened."));
    reader.readAsDataURL(file);
  });
}

/* For a screenshot that lives on the server (the inspiration feed). */
export function extractPaletteFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        resolve(fromPixels(ctx.getImageData(0, 0, c.width, c.height).data));
      } catch (e) {
        reject(new Error("That screenshot blocks colour reading — use “Use this look” instead."));
      }
    };
    img.onerror = () => reject(new Error("That screenshot could not be loaded."));
    img.src = url;
  });
}
