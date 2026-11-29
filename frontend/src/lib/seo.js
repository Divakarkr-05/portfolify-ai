/* Client-side mirror of server/seo.py so the editor can show the exact title,
   description and keywords the published page will use. */

const clean = (v) => String(v || "").replace(/\s+/g, " ").trim();

function clip(value, limit) {
  const text = clean(value);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit + 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > 0 ? cut.slice(0, at) : cut).replace(/[ ,.;:—-]+$/, "")}…`;
}

export function seoKeywords(p) {
  const out = [];
  const add = (v) => {
    const text = clean(v);
    if (text && !out.some((x) => x.toLowerCase() === text.toLowerCase())) out.push(text);
  };
  add(p.profile?.title);
  (p.skills || []).forEach((s) => add(s?.name));
  return out.slice(0, 8);
}

export function seoDefaults(p) {
  const name = clean(p.profile?.name) || "Portfolio";
  const role = clean(p.profile?.title);
  const title = clip(p.seo?.title || (role ? `${name} — ${role}` : `${name} — Portfolio`), 60);
  const about = clean(p.profile?.about || p.profile?.intro);
  const description = clip(
    p.seo?.description || about || `Portfolio of ${name}${role ? `, ${role}` : ""}. Projects, experience and contact details.`,
    155
  );
  return { title, description, keywords: seoKeywords(p), indexable: p.seo?.index !== false };
}

export function seoLengthStatus(value, min, max) {
  const n = clean(value).length;
  if (!n) return { tone: "warn", label: "Missing" };
  if (n < min) return { tone: "warn", label: `${n} characters · aim for ${min}–${max}` };
  if (n > max) return { tone: "warn", label: `${n} characters · ${max} max` };
  return { tone: "ok", label: `${n} characters` };
}

export function googlePreview(p, url = "portfolify.ai/p/your-name") {
  const { title, description } = seoDefaults(p);
  return { url, title, description };
}
