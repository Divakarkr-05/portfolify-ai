/* Portfolio data model, defaults and helpers */

export const uid = (p = "id") =>
  `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

export function slugify(str = "") {
  return str
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40) || "portfolio";
}

export function initials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function timeAgo(ts) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export const SECTION_DEFS = [
  { type: "about", label: "About", icon: "user" },
  { type: "skills", label: "Skills", icon: "spark" },
  { type: "projects", label: "Projects", icon: "grid" },
  { type: "experience", label: "Experience", icon: "briefcase" },
  { type: "education", label: "Education", icon: "cap" },
  { type: "certifications", label: "Certifications", icon: "award" },
  { type: "achievements", label: "Achievements", icon: "trophy" },
  { type: "publications", label: "Publications", icon: "file" },
  { type: "research", label: "Research", icon: "search" },
  { type: "leadership", label: "Leadership", icon: "user" },
  { type: "extracurricular", label: "Activities", icon: "spark" },
  { type: "contact", label: "Contact", icon: "mail" },
];

export const emptyProfile = () => ({
  name: "",
  title: "",
  intro: "",
  about: "",
  location: "",
  email: "",
  phone: "",
  avatar: "",
  links: [],
});

export function emptyPortfolio(theme = "minimal-dark") {
  return {
    id: uid("pf"),
    slug: "",
    name: "Untitled portfolio",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: "draft",
    theme,
    design: { accent: "", headingFont: "default", radius: "default", density: "default", scale: 1 },
    seo: { title: "", description: "", index: true },
    profile: emptyProfile(),
    skills: [],
    projects: [],
    experience: [],
    education: [],
    certifications: [],
    achievements: [],
    publications: [],
    research: [],
    leadership: [],
    extracurricular: [],
    custom: [],
    sections: SECTION_DEFS.map((s) => ({ id: uid("sec"), type: s.type, label: s.label, visible: true })),
    source: "manual",
    sourceNote: "",
    publishedAt: null,
    publishedUrl: "",
    lastPublish: null,
  };
}

/* Demo profile — clearly labelled demonstration data, modelled on a typical
   final-year CS student resume. Never presented as a real person's record. */
export function demoProfile() {
  return {
    profile: {
      name: "Aarav Mehta",
      title: "Full-Stack Developer & CS Senior",
      intro: "I build fast, accessible web products — from data pipelines to the last pixel of interface.",
      about:
        "Final-year Computer Science student at NIT Surathkal, focused on full-stack engineering and applied ML. I have shipped four production web apps for campus organisations, led a 6-person hackathon team to a national final, and I am currently exploring retrieval-augmented systems and edge-first architectures. I care about clear interfaces, honest engineering, and code that other people can maintain.",
      location: "Bengaluru, India",
      email: "aarav.mehta@example.com",
      phone: "+91 90000 00000",
      avatar: "",
      links: [
        { label: "GitHub", url: "https://github.com/example" },
        { label: "LinkedIn", url: "https://linkedin.com/in/example" },
        { label: "Dribbble", url: "https://dribbble.com/example" },
      ],
    },
    skills: [
      { name: "TypeScript", category: "Languages" },
      { name: "Python", category: "Languages" },
      { name: "React", category: "Frontend" },
      { name: "Next.js", category: "Frontend" },
      { name: "Node.js", category: "Backend" },
      { name: "FastAPI", category: "Backend" },
      { name: "PostgreSQL", category: "Data" },
      { name: "Redis", category: "Data" },
      { name: "Docker", category: "Infrastructure" },
      { name: "AWS", category: "Infrastructure" },
      { name: "PyTorch", category: "ML" },
      { name: "Figma", category: "Design" },
    ],
    projects: [
      {
        name: "CampusCart",
        tagline: "Peer-to-peer marketplace for campus essentials",
        description:
          "A student marketplace handling 1,200+ listings with real-time chat, image compression at the edge, and a moderation queue. Built the API in FastAPI with Postgres full-text search and cut median page load from 2.4s to 0.9s through route-level code splitting.",
        tech: ["Next.js", "FastAPI", "PostgreSQL", "Cloudflare"],
        link: "https://github.com/example/campuscart",
        year: "2026",
        highlights: ["1,200+ listings in first semester", "Lighthouse performance 96"],
      },
      {
        name: "LectureLens",
        tagline: "Searchable transcripts for recorded lectures",
        description:
          "Transcribes and indexes lecture recordings so students can search across a semester of classes in seconds. Whisper for transcription, pgvector for semantic retrieval, and a React reader with timestamp-linked playback.",
        tech: ["Python", "Whisper", "pgvector", "React"],
        link: "https://github.com/example/lecturelens",
        year: "2025",
        highlights: ["Used by 3 course cohorts", "Sub-second semantic search"],
      },
      {
        name: "Transit Pulse",
        tagline: "Live bus arrival predictions for a mid-size city",
        description:
          "A GTFS-realtime ingest pipeline that predicts bus arrivals 10 minutes ahead using a gradient-boosted model. Served predictions to a public map with 99.9% uptime over the pilot period.",
        tech: ["Go", "GTFS-RT", "XGBoost", "Mapbox"],
        link: "",
        year: "2025",
        highlights: ["MAPE 8.4% on 10-minute horizon"],
      },
    ],
    experience: [
      {
        role: "Software Engineering Intern",
        company: "Zephyr Labs",
        start: "May 2026",
        end: "Jul 2026",
        location: "Remote",
        description:
          "Worked on the internal design-system package used by six product teams. Rebuilt the data table with virtualised rows, reducing render cost on 50k-row datasets by 70%, and wrote the migration guide adopted across the org.",
        highlights: ["70% faster table renders", "Migration guide adopted by 6 teams"],
      },
      {
        role: "Frontend Developer (Part-time)",
        company: "NITK Web Team",
        start: "Aug 2025",
        end: "Apr 2026",
        location: "Mangaluru, India",
        description:
          "Maintained the institute's public website serving 40k monthly visitors. Introduced automated accessibility checks into CI and led a redesign of the events calendar.",
        highlights: ["40k monthly visitors", "WCAG AA audit pass rate 94%"],
      },
      {
        role: "Teaching Assistant — Data Structures",
        company: "NIT Surathkal",
        start: "Jan 2025",
        end: "May 2025",
        location: "Mangaluru, India",
        description:
          "Ran weekly lab sessions for 60 students, wrote graded problem sets, and built an autograder that cut manual marking time by half.",
        highlights: [],
      },
    ],
    education: [
      {
        degree: "B.Tech, Computer Science & Engineering",
        school: "National Institute of Technology Karnataka",
        start: "2022",
        end: "2026",
        details: "CGPA 8.9 / 10 · Dean's List 2025 · Coursework: Distributed Systems, Machine Learning, Compilers",
      },
    ],
    certifications: [
      { name: "AWS Certified Developer – Associate", issuer: "Amazon Web Services", year: "2026" },
      { name: "Deep Learning Specialization", issuer: "Coursera / DeepLearning.AI", year: "2025" },
    ],
    achievements: [
      { title: "Finalist, Smart India Hackathon", detail: "Top 6 of 240 teams for an accessibility-first navigation app.", year: "2025" },
      { title: "Google Summer of Code contributor", detail: "Merged 14 pull requests into an open-source documentation tool.", year: "2025" },
      { title: "Institute Merit Scholarship", detail: "Awarded for academic standing in the top 10% of the cohort.", year: "2024" },
    ],
  };
}

export function demoPortfolio(theme = "minimal-dark") {
  const p = emptyPortfolio(theme);
  Object.assign(p, demoProfile());
  p.name = "Aarav Mehta — Demo";
  p.slug = "aarav-mehta-demo";
  p.source = "demo";
  p.sourceNote = "Demonstration data — not a real person's record.";
  p.updatedAt = Date.now() - 1000 * 60 * 42;
  return p;
}

export function normalizePortfolio(raw) {
  const base = emptyPortfolio(raw?.theme || "minimal-dark");
  const p = { ...base, ...(raw || {}) };
  p.profile = { ...emptyProfile(), ...(raw?.profile || {}) };
  p.profile.links = Array.isArray(p.profile.links) ? p.profile.links.filter((l) => l && (l.label || l.url)) : [];
  ["skills", "projects", "experience", "education", "certifications", "achievements", "publications", "research", "leadership", "extracurricular"].forEach((k) => {
    p[k] = Array.isArray(raw?.[k]) ? raw[k] : [];
  });
  p.design = { accent: "", headingFont: "default", radius: "default", density: "default", scale: 1, ...(raw?.design || {}) };
  p.seo = { title: "", description: "", index: true, ...(raw?.seo || {}) };
  const types = new Set((p.sections || []).map((s) => s.type));
  p.sections = (Array.isArray(raw?.sections) ? raw.sections : SECTION_DEFS.map((s) => ({ id: uid("sec"), type: s.type, label: s.label, visible: true })))
    .filter((s) => s && s.type);
  SECTION_DEFS.forEach((d) => {
    if (!types.has(d.type) && raw?.sections) {
      p.sections.push({ id: uid("sec"), type: d.type, label: d.label, visible: false });
    }
  });
  if (!p.sections.length) p.sections = base.sections;
  return p;
}

/* Missing-information audit used by the wizard, dashboard and AI assistant */
export function auditPortfolio(p) {
  const checks = [
    { key: "name", label: "Full name", ok: !!p.profile.name, weight: 3 },
    { key: "title", label: "Professional title", ok: !!p.profile.title, weight: 2 },
    { key: "intro", label: "Short introduction", ok: (p.profile.intro || "").length > 20, weight: 1 },
    { key: "about", label: "About section", ok: (p.profile.about || "").length > 80, weight: 2 },
    { key: "skills", label: "Skills (3 or more)", ok: p.skills.length >= 3, weight: 2 },
    { key: "projects", label: "At least one project", ok: p.projects.length >= 1, weight: 3 },
    { key: "experience", label: "Work or internship experience", ok: p.experience.length >= 1, weight: 1 },
    { key: "education", label: "Education", ok: p.education.length >= 1, weight: 2 },
    { key: "links", label: "Social or professional links", ok: p.profile.links.length >= 1, weight: 1 },
    { key: "contact", label: "Email contact", ok: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.profile.email || ""), weight: 3 },
  ];
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const score = Math.round((checks.filter((c) => c.ok).reduce((a, c) => a + c.weight, 0) / total) * 100);
  return { checks, score, missing: checks.filter((c) => !c.ok) };
}

export const isEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((v || "").trim());
export const isUrl = (v) => {
  try {
    const u = new URL((v || "").trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};
