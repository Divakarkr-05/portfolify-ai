/* User-created palettes.
 *
 * Two ways a palette lands here: the palette studio in the theme gallery, or
 * automatic capture when a portfolio design is imported (an inspiration card
 * or a reference URL). Each palette expands into real rooms — 96 for a dark
 * palette, 64 for a light one — which the gallery shows alongside the built-ins.
 */
import { useEffect, useState } from "preact/hooks";
import { buildPaletteVariants, ROOMS_PER_PALETTE } from "./themeEngine.js";

const KEY = "portfolify.palettes.v1";
const listeners = new Set();

let palettes = [];
let variants = [];
let version = 0;

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((p) => p && p.id && p.bg && p.ink && p.accent) : [];
  } catch {
    return [];
  }
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(palettes)); } catch { /* storage full or blocked */ }
}

function rebuild() {
  variants = palettes.flatMap((p) => buildPaletteVariants(p));
}

function notify() {
  version += 1;
  listeners.forEach((fn) => { try { fn(version); } catch { /* listener errors must not break the store */ } });
}

palettes = read();
rebuild();

const slug = (s) => (s || "palette").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "palette";
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v || "");

export function getCustomPalettes() { return palettes; }
export function getCustomVariants() { return variants; }
export function getCustomRoomCount() { return variants.length; }

export function subscribePalettes(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* Add a palette. Returns { palette, rooms, duplicate }. */
export function addPalette({ name, mode = "dark", bg, ink, accent, strong, source = "" }) {
  if (!isHex(bg) || !isHex(ink) || !isHex(accent)) throw new Error("Colours must be 6-digit hex values.");
  const paletteMode = mode === "light" ? "light" : "dark";
  const existing = palettes.find((p) => p.bg.toLowerCase() === bg.toLowerCase() && p.accent.toLowerCase() === accent.toLowerCase());
  if (existing) return { palette: existing, rooms: 0, duplicate: true };

  const palette = {
    id: `u-${slug(name)}-${Math.random().toString(36).slice(2, 5)}`,
    name: (name || "Custom palette").slice(0, 40),
    mode: paletteMode,
    bg,
    ink,
    accent,
    strong: isHex(strong) ? strong : undefined,
    tags: ["Custom", paletteMode === "dark" ? "Dark" : "Light"],
    custom: true,
    source,
    createdAt: new Date().toISOString(),
  };
  palettes = [palette, ...palettes];
  persist();
  rebuild();
  notify();
  return { palette, rooms: ROOMS_PER_PALETTE[paletteMode] || 0, duplicate: false };
}

export function removePalette(id) {
  const next = palettes.filter((p) => p.id !== id);
  if (next.length === palettes.length) return false;
  palettes = next;
  persist();
  rebuild();
  notify();
  return true;
}

/* Derive a palette from a captured design: darkest/lightest swatch as the
   canvas, the accent as the highlight, and the opposite extreme as ink. */
export function paletteFromSwatches({ name, mode = "dark", swatches = [], accent, source = "" }) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luma = (h) => { const [r, g, b] = rgb(h).map((v) => v / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const sat = (h) => { const [r, g, b] = rgb(h); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
  const dist = (a, b) => rgb(a).reduce((s, v, i) => s + Math.abs(v - rgb(b)[i]), 0);

  const hexes = swatches.filter(isHex);
  const paletteMode = mode === "light" ? "light" : "dark";
  const lums = hexes.map(luma);
  const dark = hexes[lums.indexOf(Math.min(...lums))];
  const light = hexes[lums.indexOf(Math.max(...lums))];
  let bg = paletteMode === "dark" ? (dark || "#0b0b0c") : (light || "#faf7f0");
  let ink = paletteMode === "dark" ? (light || "#ece8df") : (dark || "#23221f");

  /* Swatch samples from a feed are often just the site's accents — if they do
     not actually contrast, fall back to a readable ink instead of a muddy one. */
  if (!hexes.length || Math.abs(luma(bg) - luma(ink)) < 0.35) {
    if (paletteMode === "dark") { bg = dark || "#0b0b0c"; ink = "#f2ede4"; }
    else { bg = light || "#faf7f0"; ink = "#1f1e1b"; }
  }

  const candidates = hexes.filter((h) => dist(h, bg) > 90 && dist(h, ink) > 90);
  const bySat = [...candidates].sort((a, b) => sat(b) - sat(a));
  let accentHex = isHex(accent) && dist(accent, bg) > 90 && dist(accent, ink) > 60 ? accent : bySat[0];
  if (!accentHex) accentHex = paletteMode === "dark" ? "#e0a75a" : "#2f6f63";
  return { name, mode: paletteMode, bg, ink, accent: accentHex, source };
}

export function useCustomPalettes() {
  const [v, setV] = useState(version);
  useEffect(() => subscribePalettes(setV), []);
  return { palettes: getCustomPalettes(), variants: getCustomVariants(), roomCount: getCustomRoomCount(), version: v };
}

/* Base library size plus whatever the user has captured, kept in sync. */
export function useRoomTotal(base) {
  const { roomCount } = useCustomPalettes();
  return base + roomCount;
}
