/* Local workspace store — browser persistence, no accounts required. */
import { useEffect, useState } from "preact/hooks";
import { normalizePortfolio, slugify, uid, demoPortfolio } from "./profile.js";

const KEY = "portfolify.workspace.v1";
const VERSION = 1;

const defaultSettings = () => ({
  workspaceName: "Personal workspace",
  ownerName: "Guest",
  defaultTheme: "minimal-dark",
  publicBase: "",
  aiMode: "auto", // auto = use backend when online; demo = never call the model
  reducedMotion: false,
  showSampleBanner: true,
});

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

let state = (() => {
  const stored = read();
  if (stored) {
    return {
      portfolios: (stored.portfolios || []).map(normalizePortfolio),
      activity: stored.activity || [],
      settings: { ...defaultSettings(), ...(stored.settings || {}) },
    };
  }
  return { portfolios: [], activity: [], settings: defaultSettings() };
})();

const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...state }));
  } catch (e) {
    console.warn("Workspace could not be saved (storage full or blocked).", e);
  }
}

function emit() {
  listeners.forEach((fn) => fn(state));
}

function commit() {
  persist();
  emit();
}

export const store = {
  get: () => state,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function useWorkspace() {
  const [, force] = useState(0);
  useEffect(() => store.subscribe(() => force((n) => n + 1)), []);
  return state;
}

export function getPortfolio(id) {
  return state.portfolios.find((p) => p.id === id) || null;
}

export function getBySlug(slug) {
  return state.portfolios.find((p) => p.slug === slug) || null;
}

export function savePortfolio(portfolio, { touch = true, activity } = {}) {
  const next = normalizePortfolio(portfolio);
  if (touch) next.updatedAt = Date.now();
  const idx = state.portfolios.findIndex((p) => p.id === next.id);
  const portfolios = [...state.portfolios];
  if (idx >= 0) portfolios[idx] = next;
  else portfolios.unshift(next);
  state = { ...state, portfolios };
  if (activity) logActivity(activity.type, activity.text, next.id, true);
  commit();
  return next;
}

export function createPortfolio(portfolio, activity) {
  const p = normalizePortfolio(portfolio);
  p.slug = p.slug || `${slugify(p.name || "portfolio")}-${Math.random().toString(36).slice(2, 6)}`;
  state = { ...state, portfolios: [p, ...state.portfolios] };
  if (activity) logActivity(activity.type, activity.text, p.id, true);
  commit();
  return p;
}

export function deletePortfolio(id) {
  const p = getPortfolio(id);
  state = { ...state, portfolios: state.portfolios.filter((x) => x.id !== id) };
  if (p) logActivity("delete", `Deleted “${p.name}”`, null, true);
  else commit();
}

export function duplicatePortfolio(id) {
  const src = getPortfolio(id);
  if (!src) return null;
  const copy = normalizePortfolio({
    ...JSON.parse(JSON.stringify(src)),
    id: uid("pf"),
    name: `${src.name} (copy)`,
    status: "draft",
    slug: "",
    editKey: "",
    publishedAt: null,
    publishedUrl: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    lastPublish: null,
  });
  copy.slug = `${slugify(copy.name)}-${Math.random().toString(36).slice(2, 6)}`;
  state = { ...state, portfolios: [copy, ...state.portfolios] };
  logActivity("create", `Duplicated “${src.name}”`, copy.id, true);
  return copy;
}

export function patchPortfolio(id, patch, activity) {
  const p = getPortfolio(id);
  if (!p) return null;
  return savePortfolio({ ...p, ...patch }, { activity });
}

export function logActivity(type, text, portfolioId = null, skipCommit = false) {
  const entry = { id: uid("act"), type, text, portfolioId, ts: Date.now() };
  state = { ...state, activity: [entry, ...state.activity].slice(0, 40) };
  if (!skipCommit) commit();
  return entry;
}

export function updateSettings(patch) {
  state = { ...state, settings: { ...state.settings, ...patch } };
  commit();
}

export function resetWorkspace() {
  state = { portfolios: [], activity: [], settings: defaultSettings() };
  commit();
}

export function loadDemoWorkspace() {
  const d = demoPortfolio();
  state = {
    ...state,
    portfolios: [d],
    activity: [
      { id: uid("act"), type: "create", text: "Created “Aarav Mehta — Demo” from demonstration data", portfolioId: d.id, ts: Date.now() - 1000 * 60 * 42 },
      { id: uid("act"), type: "edit", text: "Updated the Projects section", portfolioId: d.id, ts: Date.now() - 1000 * 60 * 31 },
    ],
  };
  commit();
  return d;
}

export function importWorkspace(json) {
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  const portfolios = (parsed.portfolios || []).map(normalizePortfolio);
  if (!portfolios.length) throw new Error("No portfolios found in that file.");
  state = {
    portfolios,
    activity: parsed.activity || [],
    settings: { ...defaultSettings(), ...(parsed.settings || {}) },
  };
  commit();
  return portfolios.length;
}

export function exportWorkspace() {
  return JSON.stringify({ version: VERSION, exportedAt: new Date().toISOString(), ...state }, null, 2);
}

export function stats() {
  const total = state.portfolios.length;
  const published = state.portfolios.filter((p) => p.status === "published").length;
  const drafts = total - published;
  const projects = state.portfolios.reduce((a, p) => a + (p.projects?.length || 0), 0);
  return { total, published, drafts, projects };
}

export function displayName(settings) {
  const n = (settings?.ownerName || "").trim();
  return n && n !== "Guest" ? n.split(" ")[0] : "there";
}
