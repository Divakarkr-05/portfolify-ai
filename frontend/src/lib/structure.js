/* Content blueprint — WHAT appears, independent of any design.
 *
 * The CV decides which sections exist and in what order; a reference website
 * or template only decides how those sections look. This module mirrors the
 * server planner so manual entry and offline use behave the same way.
 */
import { SECTION_DEFS, uid } from "./profile.js";

const text = (v) => (Array.isArray(v) ? v.map(text).join(" ") : v && typeof v === "object" ? Object.values(v).map(text).join(" ") : String(v || ""));

const hasContent = (p, type) => {
  const pr = p.profile || {};
  if (type === "about") return !!(pr.about || pr.intro);
  if (type === "contact") return !!(pr.email || pr.phone || pr.location || (pr.links || []).length);
  if (type === "skills") return (p.skills || []).length > 0;
  return (p[type] || []).length > 0;
};

const TYPE_PATTERNS = {
  designer: /\b(ui\/?ux|ux|ui|product design|visual design|interaction design|graphic design|designer|figma|design systems?)\b/i,
  data: /\b(data scien\w*|machine learning|ml engineer|data analyst|analytics|data engineer|pytorch|tensorflow|scikit-learn|statistic\w*)\b/i,
  research: /\b(researcher|research scientist|ph\.?d|postdoc|research assistant|publications?|journals?|thesis)\b/i,
  security: /\b(cyber\s*security|information security|infosec|security analyst|security engineer|penetration test\w*|soc analyst|cissp|comptia security)\b/i,
  product: /\b(product manager|product owner|product lead|roadmap|product strategy)\b/i,
  marketing: /\b(marketing|digital marketing|seo|content strateg\w*|social media|brand manager|campaigns?|growth)\b/i,
  healthcare: /\b(nurse|nursing|clinical|healthcare|health care|physician|medical|pharmac\w*|dentist|therapist|patient care|hospital)\b/i,
  education: /\b(teacher|teaching|educator|lecturer|professor|curriculum|school|classroom|tutor)\b/i,
  engineering: /\b(mechanical|civil|electrical|electronics|manufacturing|structural|industrial|aerospace|automotive|robotics)\b/i,
  finance: /\b(accountant|accounting|finance|financial analyst|audit\w*|taxation|chartered accountant|cpa|cfa)\b/i,
  creative: /\b(photograph\w*|filmmak\w*|videograph\w*|illustrat\w*|artist|creative director|copywriter|writer|content creator|storyteller)\b/i,
  business: /\b(business analyst|consultant|consulting|operations|finance|accounting|strategy|sales)\b/i,
  software: /\b(software|developer|engineer|programmer|full[- ]?stack|frontend|backend|web|devops|cloud|sre)\b/i,
};

const ORDERS = {
  fresher: ["about", "skills", "projects", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "research", "contact"],
  designer: ["about", "projects", "experience", "skills", "achievements", "education", "certifications", "publications", "research", "leadership", "extracurricular", "contact"],
  data: ["about", "skills", "projects", "research", "publications", "experience", "education", "achievements", "certifications", "leadership", "extracurricular", "contact"],
  research: ["about", "research", "publications", "projects", "skills", "experience", "education", "achievements", "certifications", "leadership", "extracurricular", "contact"],
  security: ["about", "skills", "experience", "projects", "certifications", "education", "achievements", "publications", "research", "leadership", "extracurricular", "contact"],
  product: ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "publications", "research", "contact"],
  marketing: ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "publications", "contact"],
  business: ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "contact"],
  software: ["about", "experience", "skills", "projects", "achievements", "publications", "research", "certifications", "education", "leadership", "extracurricular", "contact"],
  healthcare: ["about", "experience", "skills", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "research", "contact"],
  education: ["about", "experience", "skills", "education", "certifications", "achievements", "leadership", "extracurricular", "publications", "contact"],
  engineering: ["about", "skills", "projects", "experience", "education", "certifications", "achievements", "leadership", "publications", "contact"],
  finance: ["about", "experience", "skills", "certifications", "education", "achievements", "projects", "leadership", "contact"],
  creative: ["about", "projects", "experience", "skills", "achievements", "education", "certifications", "publications", "contact"],
  professional: ["about", "experience", "skills", "projects", "achievements", "education", "certifications", "leadership", "extracurricular", "contact"],
};

const LABELS = {
  about: "About", skills: "Skills", projects: "Projects", experience: "Experience", education: "Education",
  certifications: "Certifications", achievements: "Achievements", publications: "Publications",
  research: "Research", leadership: "Leadership", extracurricular: "Activities", contact: "Contact",
};

export function classifyProfile(p = {}) {
  const pr = p.profile || {};
  const title = text(pr.title).toLowerCase();
  const body = `${text(pr.title)} ${text(pr.about)} ${text(p.skills)} ${text(p.projects)} ${text(p.experience)}`.toLowerCase();
  let type = "professional";
  const titleOrder = ["designer", "marketing", "product", "security", "research", "healthcare", "education", "engineering", "finance", "data", "business", "software", "creative"];
  const bodyOrder = ["research", "data", "designer", "security", "product", "marketing", "healthcare", "education", "engineering", "finance", "business", "software", "creative"];
  for (const key of titleOrder) {
    if (TYPE_PATTERNS[key].test(title)) { type = key; break; }
  }
  if (type === "professional") {
    for (const key of bodyOrder) {
      if (TYPE_PATTERNS[key].test(body)) { type = key; break; }
    }
  }
  if (type === "professional" && ((p.publications || []).length || (p.research || []).length)) type = "research";
  const experience = (p.experience || []).length;
  const student = /\b(student|fresher|recent graduate|final[- ]year|undergraduate|b\.?tech|b\.?e\.?|bachelor)\b/i.test(`${title} ${body.slice(0, 1200)}`);
  let seniority;
  if (type === "research" && ((p.research || []).length || (p.publications || []).length)) seniority = "early";
  else if (student && experience < 2) seniority = "fresher";
  else if (experience >= 2) seniority = "experienced";
  else if (experience) seniority = "early";
  else if ((p.education || []).length) seniority = "fresher";
  else seniority = "early";
  if (type === "designer") seniority = "designer";
  return { type, seniority };
}

export function planPortfolio(p = {}) {
  const { type, seniority } = classifyProfile(p);
  const key = seniority === "fresher" ? "fresher" : type;
  const preferred = ORDERS[key] || ORDERS.professional;
  const sections = preferred.map((section) => ({
    type: section,
    label: section === "projects" && (type === "designer" || type === "creative") ? "Selected Work" : LABELS[section] || section,
    visible: hasContent(p, section),
    reason: hasContent(p, section) ? "content present" : "no content in the resume",
  }));
  SECTION_DEFS.forEach((def) => {
    if (!preferred.includes(def.type)) {
      sections.push({ type: def.type, label: def.label, visible: false, reason: "not part of this profile order" });
    }
  });
  return {
    profile_type: type,
    seniority,
    sections,
    order: sections.filter((s) => s.visible).map((s) => s.type),
    fabricates_content: false,
  };
}

function rowFor(def, existing, visible, label) {
  const prev = (existing || []).find((s) => s.type === def.type);
  return {
    id: prev?.id || uid("sec"),
    type: def.type,
    label: label || prev?.label || def.label,
    visible,
  };
}

/** Convert a content plan into editor section rows (all types retained). */
export function sectionsFromPlan(plan, existing = []) {
  const rows = [];
  const seen = new Set();
  (plan?.sections || []).forEach((s) => {
    const def = SECTION_DEFS.find((d) => d.type === s.type);
    if (!def || seen.has(s.type)) return;
    seen.add(s.type);
    rows.push(rowFor(def, existing, !!s.visible, s.label));
  });
  SECTION_DEFS.forEach((def) => {
    if (!seen.has(def.type)) rows.push(rowFor(def, existing, false));
  });
  return rows;
}

/** Compose content selection with a reference/template order.
 * Content visibility is authoritative. The design can reorder sections that
 * actually contain content, but can never introduce an empty section.
 */
export function sectionsFromContentAndDesign(plan, blueprint, existing = []) {
  const visible = new Set((plan?.sections || []).filter((s) => s.visible).map((s) => s.type));
  const contentOrder = (plan?.sections || []).filter((s) => s.visible).map((s) => s.type);
  const designOrder = (blueprint?.section_order || []).filter((type) => visible.has(type));
  const ordered = [...new Set([...designOrder, ...contentOrder])];
  const rows = [];
  ordered.forEach((type) => {
    const def = SECTION_DEFS.find((d) => d.type === type);
    const planned = (plan?.sections || []).find((s) => s.type === type);
    if (def) rows.push(rowFor(def, existing, true, planned?.label));
  });
  SECTION_DEFS.forEach((def) => {
    if (!ordered.includes(def.type)) rows.push(rowFor(def, existing, false));
  });
  return rows;
}
