/* Workspace store — IndexedDB-first, no accounts required.
   localStorage is only a migration source and a tiny fallback for browsers
   without IndexedDB (e.g. some file:// contexts). */
import { useEffect, useState } from "preact/hooks";
import { normalizePortfolio, slugify, uid, demoPortfolio } from "./profile.js";
import { api } from "./api.js";

const KEY = "portfolify.workspace.v1"; // legacy localStorage key (migrated on first boot)
const VERSION = 2;
const IDB_NAME = "portfolify";
const IDB_STORE = "workspace";
const IDB_KEY = "state";

const defaultSettings = () => ({
  workspaceName: "Personal workspace",
  ownerName: "Guest",
  defaultTheme: "minimal-dark",
  publicBase: "",
  aiMode: "auto", // auto = use backend when online; demo = never call the model
  reducedMotion: false,
  showSampleBanner: true,
  syncCode: "", // cloud backup code — an account substitute without email
  autoBackup: false,
  lastBackupAt: 0,
});

const emptyState = () => ({ portfolios: [], activity: [], settings: defaultSettings() });

function normalizeWorkspace(raw) {
  if (!raw) return null;
  return {
    portfolios: (raw.portfolios || []).map(normalizePortfolio),
    activity: raw.activity || [],
    settings: { ...defaultSettings(), ...(raw.settings || {}) },
  };
}

/* ---------------- IndexedDB ---------------- */
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB could not be opened"));
    req.onblocked = () => reject(new Error("IndexedDB is blocked by another tab"));
  });
  return dbPromise;
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Write aborted"));
  });
}

async function idbDel(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

function readLegacy() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;
    return parsed; // version 1 had no version field guarantee — accept anything shaped right
  } catch {
    return null;
  }
}

/* ---------------- state ---------------- */
let state = emptyState();
let hydrated = false;
let storageError = "";
let persistTimer = null;
let backupTimer = null;

const listeners = new Set();
const storageListeners = new Set();
const hydrationListeners = new Set();

export function subscribeStorage(fn) {
  storageListeners.add(fn);
  return () => storageListeners.delete(fn);
}

export function getStorageError() {
  return storageError;
}

function setStorageError(message) {
  if (storageError === message) return;
  storageError = message;
  storageListeners.forEach((fn) => fn(storageError));
}

export async function hydrate() {
  if (hydrated) return state;
  let stored = null;
  try {
    stored = await idbGet(IDB_KEY);
  } catch {
    stored = null;
  }
  if (!stored) {
    const legacy = readLegacy();
    if (legacy) {
      stored = legacy;
      try {
        await idbSet(IDB_KEY, legacy);
      } catch {
        /* keep going — the legacy copy is still readable */
      }
    }
  }
  const normalized = normalizeWorkspace(stored);
  if (normalized) state = normalized;
  hydrated = true;
  hydrationListeners.forEach((fn) => fn(state));
  emit();
  return state;
}

export function isHydrated() {
  return hydrated;
}

export function onHydrated(fn) {
  if (hydrated) {
    fn(state);
    return () => {};
  }
  hydrationListeners.add(fn);
  return () => hydrationListeners.delete(fn);
}

function persistNow() {
  const snapshot = { version: VERSION, ...state };
  idbSet(IDB_KEY, snapshot)
    .then(() => setStorageError(""))
    .catch((err) => {
      // IndexedDB can still fail (quota, private mode, blocked). Try a small
      // localStorage mirror so short workspaces survive, then tell the user.
      try {
        localStorage.setItem(KEY, JSON.stringify(snapshot));
        setStorageError("");
      } catch {
        setStorageError(
          `Your changes are not being saved — browser storage is full or blocked${err?.name === "QuotaExceededError" ? " (quota exceeded)" : ""}. Export a backup now.`
        );
      }
    });
}

function persist({ backup = true } = {}) {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistNow, 250);
  if (backup && state.settings.syncCode && state.settings.autoBackup) scheduleBackup();
}

/* cloud backup (sync code) — debounced, fire-and-forget */
function scheduleBackup() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(pushBackup, 4000);
}

export async function pushBackup() {
  const code = state.settings.syncCode;
  if (!code) return null;
  try {
    const res = await api.saveBackup(code, { version: VERSION, portfolios: state.portfolios, activity: state.activity, settings: { ...state.settings, syncCode: "" } });
    // Recording the timestamp must not schedule another backup: doing so
    // created an endless four-second upload loop on every workspace.
    state = { ...state, settings: { ...state.settings, lastBackupAt: Date.now() } };
    persist({ backup: false });
    emit();
    return res;
  } catch {
    return null;
  }
}

export async function startBackup() {
  const res = await api.saveBackup("", {
    version: VERSION,
    portfolios: state.portfolios,
    activity: state.activity,
    settings: { ...state.settings, syncCode: "" },
  });
  updateSettings({ syncCode: res.code, autoBackup: true, lastBackupAt: Date.now() }, { backup: false });
  return res.code;
}

export async function restoreBackup(code) {
  const res = await api.getBackup(code);
  const restored = normalizeWorkspace(res.data);
  if (!restored) throw new Error("That backup is empty.");
  state = {
    portfolios: restored.portfolios,
    activity: restored.activity,
    settings: { ...restored.settings, syncCode: code, lastBackupAt: Date.parse(res.updatedAt) || Date.now() },
  };
  commit();
  return restored.portfolios.length;
}

export async function rotateBackup() {
  const code = state.settings.syncCode;
  if (!code) throw new Error("Create a sync code first.");
  const res = await api.rotateBackup(code);
  updateSettings({ syncCode: res.code, autoBackup: true, lastBackupAt: Date.parse(res.updatedAt) || Date.now() }, { backup: false });
  return res.code;
}
export function disconnectBackup() {
  const code = state.settings.syncCode;
  updateSettings({ syncCode: "", autoBackup: false, lastBackupAt: 0 });
  return code;
}

function emit() {
  listeners.forEach((fn) => fn(state));
}

function commit({ backup = true } = {}) {
  persist({ backup });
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

export function updateSettings(patch, { backup = true } = {}) {
  state = { ...state, settings: { ...state.settings, ...patch } };
  commit({ backup });
}

export function resetWorkspace() {
  state = emptyState();
  idbDel(IDB_KEY).catch(() => {});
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

/* The export includes edit keys: it is the only way to keep control of
   published links after clearing browser storage. */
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
