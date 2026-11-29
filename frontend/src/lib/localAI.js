/* Offline fallbacks.
   These are rule-based helpers, NOT a language model. Every consumer must
   label their output as “Local parser” or “Demo mode”, never as AI. */

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;
const URL = /(https?:\/\/[^\s)>\]]+|(?:www\.)?(?:github|linkedin|dribbble|behance|medium|twitter|x)\.com\/[^\s)>\]]+)/gi;

const SECTION_KEYS = {
  summary: /^(summary|profile|objective|about( me)?)\b/i,
  skills: /^(technical\s+)?(skills|technologies|tech stack|core competencies|expertise)\b/i,
  experience: /^(work\s+)?(experience|employment|professional experience|internships?)\b/i,
  education: /^(education|academics|academic background)\b/i,
  projects: /^(projects?|personal projects|academic projects|selected work)\b/i,
  certifications: /^(certifications?|licenses?|courses?)\b/i,
  achievements: /^(achievements?|awards?|honors?|honours?|accomplishments)\b/i,
  publications: /^(publications?|papers?|conference papers?|journals?|patents?)\b/i,
  research: /^(research(?: experience| interests?)?|investigations?)\b/i,
  leadership: /^(leadership(?: experience)?|volunteer(?:ing| experience)?|positions? of responsibility|community (work|service))\b/i,
  extracurricular: /^(extracurricular(?: activities)?|activities|interests|hobbies|clubs?)\b/i,
};

const KNOWN_SKILLS = [
  "JavaScript", "TypeScript", "Python", "Java", "C++", "C#", "Go", "Rust", "Ruby", "PHP", "Swift", "Kotlin",
  "React", "Next.js", "Vue", "Angular", "Svelte", "Node.js", "Express", "Django", "Flask", "FastAPI", "Spring Boot",
  "HTML", "CSS", "Sass", "Tailwind", "PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite", "Firebase", "Supabase",
  "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Linux", "Git", "CI/CD", "Terraform", "GraphQL", "REST APIs",
  "PyTorch", "TensorFlow", "scikit-learn", "Pandas", "NumPy", "OpenCV", "LangChain", "Figma", "Adobe XD",
  "Photoshop", "Illustrator", "Blender", "Unity", "Flutter", "React Native", "Jest", "Playwright", "Selenium",
];

const titleCase = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

export function parseResumeText(text) {
  const raw = (text || "").replace(/\r/g, "");
  const lines = raw.split("\n").map((l) => l.trim());
  const nonEmpty = lines.filter(Boolean);
  const buckets = { summary: [], skills: [], experience: [], education: [], projects: [], certifications: [], achievements: [], publications: [], research: [], leadership: [], extracurricular: [] };

  let current = "header";
  const headerLines = [];
  for (const line of nonEmpty) {
    let matched = null;
    for (const [key, re] of Object.entries(SECTION_KEYS)) {
      if (re.test(line) && line.length < 48) matched = key;
    }
    if (matched) {
      current = matched;
      continue;
    }
    if (current === "header") headerLines.push(line);
    else buckets[current].push(line);
  }

  const email = (raw.match(EMAIL) || [""])[0];
  const phoneMatch = raw.replace(email, "").match(PHONE);
  const phone = phoneMatch ? phoneMatch[0].trim() : "";

  const linkSet = new Map();
  (raw.match(URL) || []).forEach((u) => {
    const full = u.startsWith("http") ? u : `https://${u}`;
    const label = /github/i.test(full) ? "GitHub" : /linkedin/i.test(full) ? "LinkedIn" : /dribbble/i.test(full) ? "Dribbble" : /behance/i.test(full) ? "Behance" : "Website";
    if (!linkSet.has(label)) linkSet.set(label, full.replace(/[.,;]$/, ""));
  });

  const nameLine =
    headerLines.find(
      (l) => l.length < 48 && !EMAIL.test(l) && !PHONE.test(l) && /^[A-Za-z][A-Za-z.'\-\s]+$/.test(l) && l.split(/\s+/).length <= 4
    ) || "";
  const name = titleCase(nameLine.toLowerCase().replace(/\s+/g, " ").trim());
  const titleIdx = headerLines.indexOf(nameLine);
  let title = headerLines[titleIdx + 1] || "";
  if (title.length > 70 || EMAIL.test(title) || /\d{4}/.test(title)) title = "";
  title = title.replace(/^[|\-–·•\s]+/, "").trim();

  const locationLine = headerLines.find((l) => /(india|usa|uk|remote|bengaluru|mumbai|delhi|chennai|hyderabad|pune|kolkata|london|berlin|toronto|new york|san francisco|singapore|dubai|sydney)/i.test(l) && l.length < 60);
  const location = locationLine ? locationLine.replace(/[|·•]/g, " ").replace(EMAIL, "").replace(PHONE, "").trim() : "";

  const skills = [];
  const skillBlob = buckets.skills.join(", ");
  const skillParts = skillBlob.split(/[,|;•·]/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 40);
  skillParts.forEach((s) => {
    if (!skills.some((x) => x.name.toLowerCase() === s.toLowerCase())) skills.push({ name: s, category: "" });
  });
  KNOWN_SKILLS.forEach((k) => {
    const re = new RegExp(`(^|[^A-Za-z0-9+#.])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9+#]|$)`, "i");
    if (re.test(raw) && !skills.some((x) => x.name.toLowerCase() === k.toLowerCase())) skills.push({ name: k, category: "" });
  });

  const dateRe = /((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{4})\s*(–|-|to)\s*((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|\d{4}|present|current)/i;

  const parseEntries = (arr, kind) => {
    const entries = [];
    let cur = null;
    for (const line of arr) {
      const isBullet = /^[-–•*▪]/.test(line);
      const dm = line.match(dateRe);
      if (!isBullet && line.length < 110 && (dm || entries.length === 0 || line.split(/\s+/).length <= 12)) {
        if (cur) entries.push(cur);
        cur = { header: line.replace(dateRe, "").replace(/[|,–-]\s*$/, "").trim(), date: dm ? dm[0].replace(/\s+/g, " ") : "", bullets: [], lines: [] };
      } else if (cur) {
        if (isBullet) cur.bullets.push(line.replace(/^[-–•*▪]\s*/, ""));
        else cur.lines.push(line);
      }
    }
    if (cur) entries.push(cur);
    return entries.map((e) => {
      const parts = e.header.split(/\s+[|—–]\s+|\s+at\s+/i);
      const body = [...e.lines, ...e.bullets].join(" ");
      if (kind === "experience") {
        return { role: parts[0] || "", company: parts[1] || "", start: splitDates(e.date).start, end: splitDates(e.date).end, location: "", description: body, highlights: e.bullets.slice(0, 4) };
      }
      if (kind === "education") {
        return { degree: parts[0] || "", school: parts[1] || "", start: splitDates(e.date).start, end: splitDates(e.date).end, details: body };
      }
      if (kind === "projects") {
        const tech = KNOWN_SKILLS.filter((k) => new RegExp(`(^|[^A-Za-z0-9+#.])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9+#]|$)`, "i").test(body));
        return { name: parts[0] || "", description: body, tech, link: (body.match(URL) || [""])[0], highlights: e.bullets.slice(0, 3), year: (e.date.match(/\d{4}/) || [""])[0] };
      }
      if (kind === "publications") {
        return { title: e.header || "", authors: "", venue: "", year: (e.date.match(/\d{4}/) || [""])[0], link: (body.match(URL) || [""])[0], description: body };
      }
      if (kind === "research") {
        return { title: parts[0] || "", area: parts[1] || "", description: body, year: (e.date.match(/\d{4}/) || [""])[0], link: (body.match(URL) || [""])[0] };
      }
      if (kind === "leadership") {
        return { role: parts[0] || "", organization: parts[1] || "", start: splitDates(e.date).start, end: splitDates(e.date).end, description: body };
      }
      if (kind === "extracurricular") {
        return { title: parts[0] || "", detail: body, year: (e.date.match(/\d{4}/) || [""])[0] };
      }
      return { name: parts[0] || "", issuer: parts[1] || "", year: (e.date.match(/\d{4}/) || [""])[0] };
    });
  };

  const experience = parseEntries(buckets.experience, "experience");
  const education = parseEntries(buckets.education, "education");
  const projects = parseEntries(buckets.projects, "projects");
  const certifications = parseEntries(buckets.certifications, "certifications").filter((c) => c.name);
  const achievements = parseEntries(buckets.achievements, "achievements").map((a, i) => ({ title: a.name, detail: buckets.achievements[i + 1] || "", year: a.year }));
  const publications = parseEntries(buckets.publications, "publications").filter((x) => x.title);
  const research = parseEntries(buckets.research, "research").filter((x) => x.title || x.description);
  const leadership = parseEntries(buckets.leadership, "leadership").filter((x) => x.role || x.organization);
  const extracurricular = parseEntries(buckets.extracurricular, "extracurricular").filter((x) => x.title || x.detail);

  const summaryText = buckets.summary.join(" ").trim();

  return {
    profile: {
      name,
      title,
      intro: summaryText ? summaryText.split(/(?<=\.)\s/)[0].slice(0, 180) : "",
      about: summaryText,
      location,
      email,
      phone,
      avatar: "",
      links: [...linkSet.entries()].map(([label, url]) => ({ label, url })),
    },
    skills: skills.slice(0, 18),
    projects,
    experience,
    education,
    certifications,
    achievements,
    publications,
    research,
    leadership,
    extracurricular,
  };
}

function splitDates(str = "") {
  const parts = str.split(/\s*(?:–|-|to)\s*/i);
  return { start: (parts[0] || "").trim(), end: (parts[1] || "").trim() };
}

/* ---------- demo-mode writing helpers (templates, not a model) ---------- */

export const DEMO_TASKS = ["headline", "about", "project", "experience", "skills", "summary", "missing"];

export function demoAssist(task, portfolio, target) {
  const p = portfolio || {};
  const pr = p.profile || {};
  const first = (pr.name || "this candidate").split(" ")[0];
  const topSkills = (p.skills || []).slice(0, 3).map((s) => s.name).filter(Boolean);
  const skillPhrase = topSkills.length ? topSkills.join(", ") : "modern web tooling";
  const project = target?.project || p.projects?.[0] || {};

  switch (task) {
    case "headline":
      return [
        `${pr.title || "Developer"} — building thoughtful, reliable products`,
        `${topSkills[0] ? `${topSkills[0]} developer` : "Developer"} with a focus on performance and accessibility`,
        `${first}, ${(pr.title || "engineer").toLowerCase()} — I turn complex problems into clear interfaces`,
      ].join("\n\n");
    case "about":
      return `${first} is a ${(pr.title || "professional").toLowerCase()}${pr.location ? ` based in ${pr.location}` : ""} whose work sits at the intersection of ${skillPhrase}. Their portfolio is built around shipped work rather than titles: ${
        (p.projects || []).length ? `${p.projects.length} documented project${p.projects.length > 1 ? "s" : ""}` : "a growing body of projects"
      }${(p.experience || []).length ? ` and ${p.experience.length} professional role${p.experience.length > 1 ? "s" : ""}` : ""}. What stands out is a consistent preference for practical outcomes — faster interfaces, clearer documentation, teams that can maintain what was built.\n\n(Edit this draft so every claim is true for you. Demo mode uses templates, not a language model.)`;
    case "project":
      return `${project.name || "This project"}${
        (project.tech || []).length ? ` is built with ${project.tech.slice(0, 4).join(", ")}` : ""
      }, and its value is best expressed as an outcome rather than a feature list. Try: “Built [what] to solve [whose problem], using [stack]. Delivered [measurable result].”\n\nYour current description:\n${project.description || "(empty)"}\n\n(Demo mode suggestion — add one concrete number if you have it.)`;
    case "experience":
      return (p.experience || []).slice(0, 2).map((e) => `${e.role || "Role"} at ${e.company || "company"}: lead with the action, then the result.\n“${e.highlights?.[0] || "Shipped [feature] that improved [metric] by [amount]"} — contributing to [team outcome].”`).join("\n\n") + "\n\n(Demo mode — template guidance.)";
    case "skills":
      return [
        ...new Set([
          ...topSkills,
          ...(p.projects || []).flatMap((x) => x.tech || []),
          ...(p.experience || []).flatMap((x) => (x.description || "").match(new RegExp(KNOWN_SKILLS.join("|"), "gi")) || []),
        ]),
      ]
        .filter(Boolean)
        .slice(0, 10)
        .map((s) => `• ${s} — appears in your own content; confirm your proficiency before adding.`)
        .join("\n") || "No skills detected in your content yet. Add a few in the Review step.";
    case "summary":
      return `${pr.title || "Professional"} with hands-on experience in ${skillPhrase}. ${
        (p.projects || []).length ? `Selected work includes ${(p.projects || []).slice(0, 2).map((x) => x.name).join(" and ")}.` : ""
      } ${(pr.location ? `Based in ${pr.location}.` : "")}\n\n(Demo mode — template summary.)`;
    case "missing": {
      const missing = [];
      if (!pr.email) missing.push("A contact email — recruiters filter on it.");
      if ((pr.about || "").length < 80) missing.push("An About section of at least 3 sentences.");
      if (!(p.projects || []).length) missing.push("At least one project with a description and link.");
      if ((p.skills || []).length < 3) missing.push("Three or more skills so the Skills section can render.");
      if (!(p.education || []).length) missing.push("Education details (degree, institution, years).");
      return missing.length ? missing.map((m) => `• ${m}`).join("\n") : "Your portfolio has all the core fields filled. Consider adding outcome metrics to your top project.";
    }
    default:
      return "Choose one of the writing tasks above. (Demo mode)";
  }
}
