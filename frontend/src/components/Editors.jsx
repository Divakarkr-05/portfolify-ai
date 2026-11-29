import { useRef, useState } from "preact/hooks";
import { Icon } from "./Icons.jsx";
import { isUrl } from "../lib/profile.js";

const F = ({ label, value, onInput, placeholder, textarea, rows = 3, type = "text", hint, error, ...rest }) => (
  <div className="field">
    {label && <label>{label}</label>}
    {textarea ? (
      <textarea className={`textarea ${error ? "invalid" : ""}`} value={value || ""} placeholder={placeholder} rows={rows} onInput={(e) => onInput(e.target.value)} {...rest} />
    ) : (
      <input className={`input ${error ? "invalid" : ""}`} type={type} value={value || ""} placeholder={placeholder} onInput={(e) => onInput(e.target.value)} {...rest} />
    )}
    {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
  </div>
);

const EntryCard = ({ index, title, subtitle, onRemove, children, removeLabel = "Remove" }) => (
  <div className="entry-card">
    <div className="entry-head">
      <span className="e-title">
        <span className="mono" style={{ fontSize: 10, color: "var(--mute-2)" }}>{String(index + 1).padStart(2, "0")}</span>
        {title || subtitle || "Entry"}
      </span>
      <div className="entry-actions">
        {onRemove && (
          <button type="button" className="mini-icon danger" onClick={onRemove} aria-label={removeLabel} title={removeLabel}>
            <Icon name="trash" size={13} />
          </button>
        )}
      </div>
    </div>
    {children}
  </div>
);

const AddButton = ({ onClick, children }) => (
  <button type="button" className="btn btn-ghost btn-sm" onClick={onClick} style={{ width: "100%", borderStyle: "dashed" }}>
    <Icon name="plus" size={14} />{children}
  </button>
);

/* ---------------- profile ---------------- */
/* profile photo: read the file, crop to a square and downscale before storing */
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error("Use a PNG, JPG or WebP image."));
    if (file.size > 6 * 1024 * 1024) return reject(new Error("That image is larger than 6 MB."));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = Math.min(img.width, img.height);
      const out = 420;
      const c = document.createElement("canvas");
      c.width = c.height = out;
      const ctx = c.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, out, out);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file could not be read as an image.")); };
    img.src = url;
  });
}

export function PhotoField({ profile, onChange }) {
  const inputRef = useRef(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function pick(file) {
    if (!file) return;
    setErr(""); setBusy(true);
    try {
      const dataUrl = await readPhoto(file);
      onChange({ ...profile, avatar: dataUrl });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const initialsOf = (name) => (name || "Your photo").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="photo-field">
      <div
        className={`pf-drop ${profile.avatar ? "has" : ""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        aria-label="Upload a profile photo"
      >
        {profile.avatar
          ? <img src={profile.avatar} alt="Profile" />
          : <span className="pf-initials">{busy ? "…" : initialsOf(profile.name)}</span>}
        <span className="pf-cam"><Icon name="upload" size={12} /></span>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <div className="pf-copy">
        <strong>Profile photo</strong>
        <span className="field-hint">Square works best. Shown in themes that use a portrait.</span>
        {profile.avatar && (
          <button className="btn btn-ghost btn-xs" onClick={() => onChange({ ...profile, avatar: "" })}>Remove photo</button>
        )}
      </div>
      {err && <p className="field-error">{err}</p>}
    </div>
  );
}

/* compact "add certificates" column, used beside the profile fields */
export function CertificatesPanel({ items = [], onChange }) {
  const [draft, setDraft] = useState({ name: "", issuer: "", year: "" });
  const add = () => {
    if (!draft.name.trim()) return;
    onChange([...items, { name: draft.name.trim(), issuer: draft.issuer.trim(), year: draft.year.trim() }]);
    setDraft({ name: "", issuer: "", year: "" });
  };
  const remove = (i) => onChange(items.filter((_, j) => j !== i));
  return (
    <div className="cert-panel">
      <div className="cert-head">
        <span className="rb-ico"><Icon name="award" size={15} /></span>
        <div>
          <strong>Certificates</strong>
          <span className="field-hint">{items.length ? `${items.length} added — shown in every theme that lists credentials.` : "Add your credentials as you go."}</span>
        </div>
      </div>
      {items.length > 0 && (
        <ul className="cert-list">
          {items.map((c, i) => (
            <li key={i}>
              <div>
                <span className="cert-name">{c.name}</span>
                <span className="cert-meta">{[c.issuer, c.year].filter(Boolean).join(" · ") || "—"}</span>
              </div>
              <button className="mini-icon danger" onClick={() => remove(i)} aria-label={`Remove ${c.name}`}><Icon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="cert-form">
        <input className="input" value={draft.name} placeholder="Certificate name" onInput={(e) => setDraft({ ...draft, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
        <div className="cert-form-row">
          <input className="input" value={draft.issuer} placeholder="Issuer" onInput={(e) => setDraft({ ...draft, issuer: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
          <input className="input" value={draft.year} placeholder="Year" onInput={(e) => setDraft({ ...draft, year: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} style={{ width: 74 }} />
        </div>
        <button className="btn btn-ghost btn-sm cert-add" onClick={add} disabled={!draft.name.trim()}>
          <Icon name="plus" size={12} />Add certificate
        </button>
      </div>
    </div>
  );
}

export function ProfileFields({ profile, onChange }) {
  const set = (k) => (v) => onChange({ ...profile, [k]: v });
  return (
    <div className="form-stack">
      <div className="profile-top">
        <PhotoField profile={profile} onChange={onChange} />
        <div className="form-stack" style={{ flex: 1, minWidth: 0 }}>
          <div className="grid-2">
            <F label="Full name *" value={profile.name} onInput={set("name")} placeholder="e.g. Aarav Mehta" />
            <F label="Professional title" value={profile.title} onInput={set("title")} placeholder="e.g. Full-stack developer" />
          </div>
          <F label="Email" value={profile.email} onInput={set("email")} placeholder="you@example.com" type="email" />
        </div>
      </div>
      <F label="Short introduction" value={profile.intro} onInput={set("intro")} textarea rows={2} placeholder="One line that captures what you do" hint="Shown under your name in every theme. Keep it under 180 characters." />
      <F label="About" value={profile.about} onInput={set("about")} textarea rows={5} placeholder="A short professional summary — where you are, what you build, what you care about." hint="Use only facts you can stand behind. The AI assistant will not invent any." />
      <div className="grid-2">
        <F label="Location" value={profile.location} onInput={set("location")} placeholder="City, Country" />
        <F label="Phone" value={profile.phone} onInput={set("phone")} placeholder="Optional" />
      </div>
    </div>
  );
}

export function LinksEditor({ links = [], onChange }) {
  const update = (i, patch) => onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="links-editor">
      {links.map((l, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "130px 1fr 32px", gap: 8, alignItems: "center" }}>
          <input className="input" value={l.label || ""} placeholder="Label" onInput={(e) => update(i, { label: e.target.value })} style={{ minHeight: 38 }} />
          <input className={`input ${l.url && !isUrl(l.url) ? "invalid" : ""}`} value={l.url || ""} placeholder="https://…" onInput={(e) => update(i, { url: e.target.value })} style={{ minHeight: 38 }} />
          <button className="mini-icon danger" onClick={() => onChange(links.filter((_, j) => j !== i))} aria-label="Remove link"><Icon name="x" size={13} /></button>
        </div>
      ))}
      {links.some((l) => l.url && !isUrl(l.url)) && <span className="field-error">Links must start with http:// or https://</span>}
      <button className="btn btn-ghost btn-sm" style={{ borderStyle: "dashed" }} onClick={() => onChange([...links, { label: "", url: "" }])}>
        <Icon name="plus" size={14} />Add link
      </button>
    </div>
  );
}

/* ---------------- skills ---------------- */
export function SkillsEditor({ items, onChange }) {
  return (
    <div className="form-stack">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {items.map((s, i) => (
          <span className="skill-edit" key={i}>
            {s.name}{s.category ? <em style={{ fontStyle: "normal", color: "var(--mute)", fontSize: 10.5 }}>· {s.category}</em> : null}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}><Icon name="x" size={10} /></button>
          </span>
        ))}
        {!items.length && <span className="field-hint">No skills yet. Add the tools and disciplines you actually use.</span>}
      </div>
      <div className="add-inline">
        <input
          className="input"
          placeholder="Add a skill and press Enter"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const v = e.currentTarget.value.trim();
            if (v) onChange([...items, { name: v, category: "" }]);
            e.currentTarget.value = "";
          }}
        />
        <button
          className="btn btn-ghost btn-sm"
          onClick={(e) => {
            const input = e.currentTarget.previousSibling;
            const v = input.value.trim();
            if (v) onChange([...items, { name: v, category: "" }]);
            input.value = "";
          }}
        >
          Add
        </button>
      </div>
      {items.length > 0 && (
        <div className="field">
          <label>Categories (optional)</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {items.map((s, i) => (
              <input
                key={i}
                className="input"
                style={{ width: 150, minHeight: 32, fontSize: 11.5, padding: "5px 8px" }}
                value={s.category || ""}
                placeholder={s.name}
                title={`Category for ${s.name}`}
                onInput={(e) => onChange(items.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- projects ---------------- */
export function ProjectsEditor({ items, onChange }) {
  const update = (i, patch) => onChange(items.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const add = () =>
    onChange([...items, { name: "", tagline: "", description: "", tech: [], link: "", year: "", highlights: [] }]);
  return (
    <div className="form-stack">
      {items.map((p, i) => (
        <EntryCard key={i} index={i} title={p.name || "Untitled project"} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          <div className="form-stack" style={{ gap: 12 }}>
            <div className="grid-2">
              <F label="Project name" value={p.name} onInput={(v) => update(i, { name: v })} placeholder="e.g. CampusCart" />
              <F label="Year" value={p.year} onInput={(v) => update(i, { year: v })} placeholder="2026" />
            </div>
            <F label="One-line summary" value={p.tagline} onInput={(v) => update(i, { tagline: v })} placeholder="e.g. Peer-to-peer marketplace for campus essentials" />
            <F label="Description" value={p.description} onInput={(v) => update(i, { description: v })} textarea rows={3} placeholder="What problem it solved, how you built it, and the outcome." />
            <F
              label="Tech stack"
              value={(p.tech || []).join(", ")}
              onInput={(v) => update(i, { tech: v.split(",").map((s) => s.trim()).filter(Boolean) })}
              placeholder="React, FastAPI, PostgreSQL"
              hint="Separate with commas."
            />
            <F label="Project link" value={p.link} onInput={(v) => update(i, { link: v })} placeholder="https://github.com/…" error={p.link && !isUrl(p.link) ? "Enter a full URL starting with https://" : ""} />
          </div>
        </EntryCard>
      ))}
      <AddButton onClick={add}>Add project</AddButton>
    </div>
  );
}

/* ---------------- experience ---------------- */
export function ExperienceEditor({ items, onChange }) {
  const update = (i, patch) => onChange(items.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="form-stack">
      {items.map((e, i) => (
        <EntryCard key={i} index={i} title={e.role || "New role"} subtitle={e.company} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          <div className="form-stack" style={{ gap: 12 }}>
            <div className="grid-2">
              <F label="Role" value={e.role} onInput={(v) => update(i, { role: v })} placeholder="Software Engineering Intern" />
              <F label="Company" value={e.company} onInput={(v) => update(i, { company: v })} placeholder="Zephyr Labs" />
            </div>
            <div className="grid-3">
              <F label="Start" value={e.start} onInput={(v) => update(i, { start: v })} placeholder="May 2026" />
              <F label="End" value={e.end} onInput={(v) => update(i, { end: v })} placeholder="Present" />
              <F label="Location" value={e.location} onInput={(v) => update(i, { location: v })} placeholder="Remote" />
            </div>
            <F label="Description" value={e.description} onInput={(v) => update(i, { description: v })} textarea rows={3} />
            <F
              label="Highlights"
              value={(e.highlights || []).join("\n")}
              onInput={(v) => update(i, { highlights: v.split("\n").map((s) => s.trim()).filter(Boolean) })}
              textarea
              rows={3}
              hint="One per line. Facts only — metrics you can defend."
            />
          </div>
        </EntryCard>
      ))}
      <AddButton onClick={() => onChange([...items, { role: "", company: "", start: "", end: "", location: "", description: "", highlights: [] }])}>Add experience</AddButton>
    </div>
  );
}

/* ---------------- education ---------------- */
export function EducationEditor({ items, onChange }) {
  const update = (i, patch) => onChange(items.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="form-stack">
      {items.map((e, i) => (
        <EntryCard key={i} index={i} title={e.degree || "New qualification"} subtitle={e.school} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          <div className="form-stack" style={{ gap: 12 }}>
            <div className="grid-2">
              <F label="Degree" value={e.degree} onInput={(v) => update(i, { degree: v })} placeholder="B.Tech, Computer Science" />
              <F label="Institution" value={e.school} onInput={(v) => update(i, { school: v })} placeholder="NIT Surathkal" />
            </div>
            <div className="grid-2">
              <F label="Start" value={e.start} onInput={(v) => update(i, { start: v })} placeholder="2022" />
              <F label="End" value={e.end} onInput={(v) => update(i, { end: v })} placeholder="2026" />
            </div>
            <F label="Details" value={e.details} onInput={(v) => update(i, { details: v })} textarea rows={2} placeholder="CGPA, honours, relevant coursework" />
          </div>
        </EntryCard>
      ))}
      <AddButton onClick={() => onChange([...items, { degree: "", school: "", start: "", end: "", details: "" }])}>Add education</AddButton>
    </div>
  );
}

/* ---------------- certifications ---------------- */
export function CertificationsEditor({ items, onChange }) {
  const update = (i, patch) => onChange(items.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <div className="form-stack">
      {items.map((c, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 90px 32px", gap: 8, alignItems: "center" }}>
          <input className="input" value={c.name || ""} placeholder="Certification name" onInput={(e) => update(i, { name: e.target.value })} />
          <input className="input" value={c.issuer || ""} placeholder="Issuer" onInput={(e) => update(i, { issuer: e.target.value })} />
          <input className="input" value={c.year || ""} placeholder="Year" onInput={(e) => update(i, { year: e.target.value })} />
          <button className="mini-icon danger" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove certification"><Icon name="trash" size={13} /></button>
        </div>
      ))}
      <AddButton onClick={() => onChange([...items, { name: "", issuer: "", year: "" }])}>Add certification</AddButton>
    </div>
  );
}

/* ---------------- achievements ---------------- */
export function AchievementsEditor({ items, onChange }) {
  const update = (i, patch) => onChange(items.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  return (
    <div className="form-stack">
      {items.map((a, i) => (
        <EntryCard key={i} index={i} title={a.title || "New achievement"} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          <div className="form-stack" style={{ gap: 12 }}>
            <div className="grid-2">
              <F label="Title" value={a.title} onInput={(v) => update(i, { title: v })} placeholder="Finalist, Smart India Hackathon" />
              <F label="Year" value={a.year} onInput={(v) => update(i, { year: v })} placeholder="2025" />
            </div>
            <F label="Detail" value={a.detail} onInput={(v) => update(i, { detail: v })} textarea rows={2} placeholder="What happened and why it matters." />
          </div>
        </EntryCard>
      ))}
      <AddButton onClick={() => onChange([...items, { title: "", detail: "", year: "" }])}>Add achievement</AddButton>
    </div>
  );
}

/* ---------------- universal sections ---------------- */
function UniversalListEditor({ items = [], onChange, label, empty, fields, titleOf }) {
  const update = (i, patch) => onChange(items.map((item, j) => (j === i ? { ...item, ...patch } : item)));
  return (
    <div className="form-stack">
      {items.map((item, i) => (
        <EntryCard key={i} index={i} title={titleOf(item) || empty} onRemove={() => onChange(items.filter((_, j) => j !== i))}>
          <div className="form-stack" style={{ gap: 12 }}>
            {fields.map((field) => (
              <F
                key={field.key}
                label={field.label}
                value={item[field.key]}
                onInput={(v) => update(i, { [field.key]: v })}
                placeholder={field.placeholder}
                textarea={field.textarea}
                rows={field.rows || 2}
              />
            ))}
          </div>
        </EntryCard>
      ))}
      <AddButton onClick={() => onChange([...items, Object.fromEntries(fields.map((f) => [f.key, ""]))])}>{label}</AddButton>
    </div>
  );
}

export function PublicationsEditor({ items = [], onChange }) {
  return (
    <UniversalListEditor
      items={items}
      onChange={onChange}
      label="Add publication"
      empty="New publication"
      titleOf={(x) => x.title}
      fields={[
        { key: "title", label: "Title", placeholder: "Bayesian inference of folding intermediates" },
        { key: "authors", label: "Authors", placeholder: "Rao, V., Iyer, S." },
        { key: "venue", label: "Venue", placeholder: "Nature Computational Science" },
        { key: "year", label: "Year", placeholder: "2023" },
        { key: "link", label: "Link (optional)", placeholder: "https://doi.org/..." },
        { key: "description", label: "Notes (optional)", textarea: true, placeholder: "One line on the contribution." },
      ]}
    />
  );
}

export function ResearchEditor({ items = [], onChange }) {
  return (
    <UniversalListEditor
      items={items}
      onChange={onChange}
      label="Add research"
      empty="New research entry"
      titleOf={(x) => x.title}
      fields={[
        { key: "title", label: "Title / project", placeholder: "Causal inference for credit risk" },
        { key: "area", label: "Area", placeholder: "Machine learning" },
        { key: "year", label: "Year", placeholder: "2022" },
        { key: "link", label: "Link (optional)", placeholder: "https://..." },
        { key: "description", label: "Description", textarea: true, rows: 3, placeholder: "What you studied and what you found." },
      ]}
    />
  );
}

export function LeadershipEditor({ items = [], onChange }) {
  return (
    <UniversalListEditor
      items={items}
      onChange={onChange}
      label="Add leadership role"
      empty="New leadership role"
      titleOf={(x) => [x.role, x.organization].filter(Boolean).join(" · ")}
      fields={[
        { key: "role", label: "Role", placeholder: "President" },
        { key: "organization", label: "Organisation", placeholder: "Computer Science Society" },
        { key: "start", label: "Start", placeholder: "2023" },
        { key: "end", label: "End", placeholder: "Present" },
        { key: "description", label: "Description", textarea: true, rows: 3, placeholder: "What you led and what changed." },
      ]}
    />
  );
}

export function ExtracurricularEditor({ items = [], onChange }) {
  return (
    <UniversalListEditor
      items={items}
      onChange={onChange}
      label="Add activity"
      empty="New activity"
      titleOf={(x) => x.title}
      fields={[
        { key: "title", label: "Activity", placeholder: "Volunteer, Kochi Literacy Trust" },
        { key: "year", label: "Year", placeholder: "2020 – Present" },
        { key: "detail", label: "Detail", textarea: true, rows: 2, placeholder: "What you did." },
      ]}
    />
  );
}

export { F as Field };
