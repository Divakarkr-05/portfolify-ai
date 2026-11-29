/* Shared renderers for sections that not every resume contains.
   Keeping one component means all five classic themes and the template
   renderer treat publications, research, leadership and activities the same
   way, without inventing placeholder rows. */

const linkOf = (value) => {
  const href = String(value || "").trim();
  if (!href) return "";
  return /^(https?:|mailto:)/i.test(href) ? href : `https://${href}`;
};

function rows(p, type) {
  const items = Array.isArray(p[type]) ? p[type] : [];
  if (type === "publications") {
    return items.map((x) => ({
      title: x.title || "Untitled publication",
      meta: [x.authors, x.venue, x.year].filter(Boolean).join(" · "),
      body: x.description || "",
      link: linkOf(x.link),
    }));
  }
  if (type === "research") {
    return items.map((x) => ({
      title: x.title || x.area || "Research",
      meta: [x.area && x.title ? x.area : "", x.year].filter(Boolean).join(" · "),
      body: x.description || "",
      link: linkOf(x.link),
    }));
  }
  if (type === "leadership") {
    return items.map((x) => ({
      title: [x.role, x.organization].filter(Boolean).join(" · ") || "Leadership role",
      meta: [x.start, x.end].filter(Boolean).join(" — "),
      body: x.description || "",
      link: "",
    }));
  }
  return items.map((x) => ({
    title: x.title || "Activity",
    meta: x.year || "",
    body: x.detail || "",
    link: "",
  }));
}

export function ExtraList({ p, type, className = "" }) {
  const list = rows(p, type);
  if (!list.length) return null;
  return (
    <ul className={`pf-extra-list ${className}`.trim()}>
      {list.map((row, i) => (
        <li key={i} className="pf-extra-row">
          <div className="pf-extra-head">
            <strong>{row.title}</strong>
            {row.meta && <span className="pf-extra-meta">{row.meta}</span>}
          </div>
          {row.body && <p className="pf-extra-body">{row.body}</p>}
          {row.link && (
            <a className="pf-extra-link" href={row.link} target="_blank" rel="noopener noreferrer">
              View
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ExtraSection({ p, type, head }) {
  if (!(p[type] || []).length) return null;
  return (
    <section id={type} className="pd-section pf-extra-section">
      {head}
      <ExtraList p={p} type={type} />
    </section>
  );
}
