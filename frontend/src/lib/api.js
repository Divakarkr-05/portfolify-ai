/* API client. The backend is optional: every call degrades to a clearly
   labelled local fallback so the app still works as a standalone file. */

const base = () => (window.__PF_API_BASE__ || "").replace(/\/$/, "");

let healthCache = null;
let healthPromise = null;

export async function health(force = false) {
  if (healthCache && !force && Date.now() - healthCache.at < 30000) return healthCache;
  if (healthPromise && !force) return healthPromise;
  /* a file:// copy has no server to ask — don't even try (avoids console noise) */
  if ((window.location.protocol === "file:" && !window.__PF_API_BASE__) || !window.fetch) {
    healthCache = { online: false, ai: { configured: false, mode: "unavailable" }, at: Date.now() };
    return healthCache;
  }
  healthPromise = (async () => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch(`${base()}/api/health`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      healthCache = { ...data, at: Date.now(), online: true };
      return healthCache;
    } catch {
      healthCache = { online: false, ai: { configured: false, mode: "unavailable" }, at: Date.now() };
      return healthCache;
    } finally {
      healthPromise = null;
    }
  })();
  return healthPromise;
}

async function request(path, opts = {}) {
  const res = await fetch(`${base()}${path}`, {
    ...opts,
    headers: { ...(opts.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(opts.headers || {}) },
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }
  if (!res.ok) {
    const err = new Error(data?.detail || `Request failed (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const api = {
  health,
  async checkAI() {
    /* A live provider call can be slow; never leave the button saying
       "Testing…" forever if the provider or network stalls. */
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      return await request("/api/ai/check", { signal: ctrl.signal });
    } catch (err) {
      if (err && err.name === "AbortError") throw new Error("The model check timed out after 25 seconds.");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },

  async extractResume(file) {
    const fd = new FormData();
    fd.append("file", file);
    return request("/api/extract/resume", { method: "POST", body: fd });
  },

  async extractText(text) {
    return request("/api/extract/text", { method: "POST", body: JSON.stringify({ text }) });
  },

  async planStructure(portfolio) {
    const p = portfolio || {};
    return request("/api/structure/plan", {
      method: "POST",
      body: JSON.stringify({
        profile: p.profile || {},
        skills: p.skills || [],
        projects: p.projects || [],
        experience: p.experience || [],
        education: p.education || [],
        certifications: p.certifications || [],
        achievements: p.achievements || [],
        publications: p.publications || [],
        research: p.research || [],
        leadership: p.leadership || [],
        extracurricular: p.extracurricular || [],
      }),
    });
  },

  async assist(task, context, instruction = "") {
    return request("/api/ai/assist", {
      method: "POST",
      body: JSON.stringify({ task, context, instruction }),
    });
  },

  async analyzeReference(url) {
    return request("/api/analyze/reference", { method: "POST", body: JSON.stringify({ url }) });
  },

  async score(data) {
    return request("/api/score", { method: "POST", body: JSON.stringify({ data }) });
  },
  async matchJob(description, data) {
    return request("/api/match", { method: "POST", body: JSON.stringify({ description, data }) });
  },
  badgeUrl(slug) {
    // Absolute on purpose: the README snippet must work outside this origin.
    return new URL(`${base()}/api/badge/${encodeURIComponent(slug)}.svg`, window.location.href).href;
  },
  qrUrl(slug) {
    return new URL(`${base()}/api/qr/${encodeURIComponent(slug)}.png`, window.location.href).href;
  },
  async publish(slug, data, editKey) {
    return request("/api/publish", { method: "POST", body: JSON.stringify({ slug, data, editKey: editKey || "" }) });
  },

  async exportPdf(data) {
    const res = await fetch(`${base()}/api/export/pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    });
    if (!res.ok) {
      let msg = `PDF export failed (${res.status})`;
      try { const j = await res.json(); if (j?.detail) msg = j.detail; } catch { /* non-JSON error body */ }
      throw new Error(msg);
    }
    return res.blob();
  },

  async unpublish(slug, editKey) {
    return request("/api/unpublish", { method: "POST", body: JSON.stringify({ slug, editKey: editKey || "" }) });
  },

  async deletePublished(slug, editKey) {
    return request("/api/delete", { method: "POST", body: JSON.stringify({ slug, editKey: editKey || "" }) });
  },

  async getPublished(slug) {
    return request(`/api/published/${encodeURIComponent(slug)}`);
  },

  async recordView(slug, ref) {
    return request(`/api/view/${encodeURIComponent(slug)}`, {
      method: "POST",
      body: JSON.stringify({ ref: ref || "" }),
    });
  },

  async analytics(slug) {
    return request(`/api/analytics/${encodeURIComponent(slug)}`);
  },

  async allAnalytics() {
    return request("/api/analytics");
  },

  async saveBackup(code, data) {
    return request("/api/backup", { method: "POST", body: JSON.stringify({ code: code || "", data }) });
  },

  async getBackup(code) {
    return request(`/api/backup/${encodeURIComponent(code)}`);
  },
  async rotateBackup(code) {
    return request("/api/backup/rotate", { method: "POST", body: JSON.stringify({ code }) });
  },

  async deleteBackup(code) {
    return request(`/api/backup/${encodeURIComponent(code)}`, { method: "DELETE" });
  },
};

/* Local PDF text extraction fallback (pdf.js from CDN, only loaded on demand) */
let pdfjsPromise = null;
function loadPdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = new Promise((resolve, reject) => {
    if (window.pdfjsLib) return resolve(window.pdfjsLib);
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      resolve(window.pdfjsLib);
    };
    s.onerror = () => reject(new Error("Could not load the local PDF reader (no network)."));
    document.head.appendChild(s);
  });
  return pdfjsPromise;
}

export async function extractPdfTextLocal(file) {
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  let out = "";
  const pages = Math.min(doc.numPages, 10);
  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let lastY = null;
    let line = "";
    for (const item of content.items) {
      if (!item.str) continue;
      const y = Math.round(item.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        out += line.trim() + "\n";
        line = "";
      }
      line += item.str + (item.hasEOL ? "\n" : " ");
      lastY = y;
    }
    out += line.trim() + "\n\n";
  }
  return { text: out.trim(), pages: doc.numPages };
}
