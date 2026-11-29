import { useMemo } from "preact/hooks";
import { Icon } from "./Icons.jsx";
import { Toggle, toast, copyText } from "./ui.jsx";
import { seoDefaults, seoKeywords, seoLengthStatus, googlePreview } from "../lib/seo.js";

function CharMeter({ value, min, max }) {
  const st = seoLengthStatus(value, min, max);
  const n = (value || "").trim().length;
  const color = st.tone === "ok" ? "var(--green, #4c9a6a)" : n > max ? "var(--danger, #d9735f)" : "var(--amber)";
  return (
    <div className="row" style={{ justifyContent: "space-between", marginTop: 4 }}>
      <span className="field-hint" style={{ margin: 0 }}>{st.label}</span>
      <span className="mono" style={{ fontSize: 10, color }}>{n}/{max}</span>
    </div>
  );
}

export function publicPageUrl(p) {
  if (p?.publishedUrl) return p.publishedUrl;
  if (!p?.slug) return "";
  return `${window.location.origin.replace(/\/$/, "")}/p/${p.slug}`;
}

export default function SeoPanel({ p, update, onOpenPublish }) {
  const d = useMemo(() => seoDefaults(p), [p]);
  const keywords = useMemo(() => seoKeywords(p), [p]);
  const seo = p.seo || {};
  const url = publicPageUrl(p);
  const preview = googlePreview(p, url);
  const indexable = seo.index !== false;
  const status = p.status === "published" ? "published" : p.status === "unpublished" ? "unpublished" : "draft";

  const setSeo = (patch) => update({ seo: { ...seo, ...patch } }, false);

  return (
    <div>
      <div className={`seo-state seo-state-${status}`} style={{ marginBottom: 14 }}>
        <Icon name={status === "published" ? "globe" : status === "unpublished" ? "eyeOff" : "file"} size={14} />
        <div style={{ minWidth: 0 }}>
          <strong>
            {status === "published" ? (indexable ? "Published — visible to search engines" : "Published — hidden from search engines") : status === "unpublished" ? "Unpublished — removed from public access" : "Draft — private, never indexed"}
          </strong>
          <div className="field-hint" style={{ margin: "2px 0 0" }}>
            {status === "published"
              ? indexable
                ? "This page is listed in sitemap.xml with a self-referencing canonical URL. Google may index it after crawling."
                : "The page works for people with the link, but sends noindex and is excluded from sitemap.xml."
              : status === "unpublished"
                ? "The old link returns HTTP 410 and the page is excluded from sitemap.xml. Publish again to restore it."
                : "Nothing about this portfolio is on the public web. Only you can see it in this workspace."}
          </div>
        </div>
        {onOpenPublish && <button className="btn btn-ghost btn-sm" onClick={onOpenPublish} style={{ marginLeft: "auto" }}>{status === "published" ? "Manage" : "Publish"}</button>}
      </div>

      <div className="field">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <label style={{ margin: 0 }}>SEO title</label>
          <button className="link-btn" style={{ fontSize: 11 }} onClick={() => setSeo({ title: "" })}>Reset to generated</button>
        </div>
        <input
          className="input"
          value={seo.title || ""}
          maxLength={70}
          placeholder={d.title}
          onInput={(e) => setSeo({ title: e.currentTarget.value })}
        />
        <CharMeter value={seo.title || d.title} min={15} max={60} />
        <span className="field-hint">Shown as the blue link in Google results. Leave blank to use the generated title.</span>
      </div>

      <div className="field">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <label style={{ margin: 0 }}>Meta description</label>
          <button className="link-btn" style={{ fontSize: 11 }} onClick={() => setSeo({ description: "" })}>Reset to generated</button>
        </div>
        <textarea
          className="input"
          rows={3}
          value={seo.description || ""}
          maxLength={180}
          placeholder={d.description}
          onInput={(e) => setSeo({ description: e.currentTarget.value })}
        />
        <CharMeter value={seo.description || d.description} min={70} max={155} />
        <span className="field-hint">Written in your own words, from facts already on this page. Google may rewrite snippets.</span>
      </div>

      <div className="field">
        <label>Google result preview</label>
        <div className="google-preview">
          <div className="gp-site">
            <span className="gp-favicon" aria-hidden="true">{(p.profile.name || "P").slice(0, 1).toUpperCase()}</span>
            <div>
              <div className="gp-name">{p.profile.name || "Your name"}</div>
              <div className="gp-url">{url || "Publish to get a public URL"}</div>
            </div>
          </div>
          <div className="gp-title">{preview.title}</div>
          <div className="gp-desc">{preview.description}</div>
        </div>
      </div>

      <div className="field">
        <label>Keywords Google can infer</label>
        <div className="row gap-6" style={{ flexWrap: "wrap" }}>
          {keywords.length ? keywords.map((k) => <span className="chip" key={k}>{k}</span>) : <span className="field-hint">Add skills, roles or projects to surface relevant terms.</span>}
        </div>
        <span className="field-hint">Taken only from your name, title, skills and project names. Keywords are not a ranking factor — this list powers the meta keywords tag and structured data.</span>
      </div>

      <div className="field" style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <label style={{ margin: 0 }}>Allow search engines to index this page</label>
            <span className="field-hint">When off, the page sends <code>noindex</code> and is left out of the sitemap. Useful while you polish it.</span>
          </div>
          <Toggle on={indexable} onChange={(v) => setSeo({ index: v })} label="Allow search engine indexing" />
        </div>
      </div>

      <div className="field">
        <label>Canonical URL</label>
        <div className="publish-url" style={{ marginTop: 4 }}>
          <Icon name="link" size={13} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{url || "Available after publishing"}</span>
          {url && <button className="icon-btn" aria-label="Copy canonical URL" onClick={async () => ((await copyText(url)) ? toast("Canonical URL copied") : toast("Copy failed", "err"))}><Icon name="copy" size={13} /></button>}
        </div>
        <span className="field-hint">Every published page declares one canonical URL, so shared or preview links never compete with it in search.</span>
      </div>

      {status === "published" && url && (
        <div className="row gap-8" style={{ flexWrap: "wrap" }}>
          <a className="btn btn-ghost btn-sm" href={`https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
            <Icon name="search" size={13} />Inspect in Search Console
          </a>
          <a className="btn btn-ghost btn-sm" href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
            <Icon name="sparkle" size={13} />Test structured data
          </a>
        </div>
      )}

      {indexable && (!p.profile.name || !p.profile.title) && (
        <div className="demo-banner mt-12" style={{ borderColor: "rgba(217,115,95,0.35)" }}>
          <Icon name="alert" size={14} />
          <span>Add your name and a professional title before indexing — Google treats thin, generic pages as low value.</span>
        </div>
      )}
    </div>
  );
}
