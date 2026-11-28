import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../lib/api.js";
import { savePortfolio, useWorkspace } from "../lib/store.js";
import { Icon } from "./Icons.jsx";
import { navigate, toast, copyText } from "./ui.jsx";

const BAND = (n) => (n >= 85 ? "good" : n >= 70 ? "mid" : "low");

function Ring({ value, grade, size = 148 }) {
  const r = (size - 18) / 2;
  const c = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, value)) / 100) * c;
  return (
    <div className={`score-ring ${BAND(value)}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="score-track" strokeWidth="10" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="score-arc"
          strokeWidth="10"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="score-center">
        <strong>{value}</strong>
        <span>grade {grade}</span>
      </div>
    </div>
  );
}

function ScoreCard({ portfolio, result, loading }) {
  if (!portfolio) {
    return (
      <div className="card">
        <div className="empty-state">
          <h3>Nothing to score yet</h3>
          <p>Create a portfolio and this page will grade it across story, proof, credentials, contact and structure.</p>
          <button className="btn btn-primary btn-sm" onClick={() => navigate("/app/create")}>
            Create a portfolio
          </button>
        </div>
      </div>
    );
  }
  if (!result || loading) {
    return (
      <div className="card">
        <div className="skeleton-block" style={{ height: 190 }} />
      </div>
    );
  }
  return (
    <div className="card score-card">
      <div className="score-top">
        <Ring value={result.total} grade={result.grade} />
        <div className="score-summary">
          <h3>{portfolio.name}</h3>
          <p className="sub">
            {result.total >= 85
              ? "This reads as a finished portfolio — strong evidence, clear contact, clean structure."
              : result.total >= 70
                ? "Solid foundation. The fixes below are the shortest path to a stronger page."
                : "The structure is there, but several checks are failing. Start with the highest-value fix."}
          </p>
          <div className="score-stats">
            <span><strong>{result.stats.projects}</strong> projects</span>
            <span><strong>{result.stats.experience}</strong> roles</span>
            <span><strong>{result.stats.skills}</strong> skills</span>
            <span><strong>{result.stats.certifications}</strong> certs</span>
            <span><strong>{result.stats.visibleSections}</strong> sections</span>
          </div>
        </div>
      </div>
      <div className="score-bars">
        {result.categories.map((cat) => (
          <div className="score-bar-row" key={cat.id}>
            <div className="score-bar-label">
              <span>{cat.label}</span>
              <span className="num">{cat.score}/{cat.max}</span>
            </div>
            <div className="score-bar">
              <i style={{ width: `${Math.round((cat.score / cat.max) * 100)}%` }} className={BAND((cat.score / cat.max) * 100)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FixList({ fixes, portfolio }) {
  if (!fixes?.length) {
    return (
      <div className="card">
        <h3 className="card-title">Every check passed</h3>
        <p className="sub">Nothing is missing. Keep the page current as you ship new work.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h3 className="card-title">Fix next</h3>
      <p className="sub">Ordered by points recovered.</p>
      <ol className="fix-list">
        {fixes.map((f, i) => (
          <li key={i}>
            <span className="fix-points">+{f.points}</span>
            <div>
              <div className="fix-text">{f.text}</div>
              <div className="fix-meta">{f.category} · {f.target}</div>
            </div>
          </li>
        ))}
      </ol>
      {portfolio && (
        <button className="btn btn-secondary btn-sm mt-16" onClick={() => navigate(`/app/editor/${portfolio.id}`)}>
          Open editor <Icon name="arrowRight" size={14} />
        </button>
      )}
    </div>
  );
}

function ShareKit({ portfolio, result }) {
  const [copied, setCopied] = useState(false);
  if (!portfolio?.slug || portfolio.status !== "published") {
    return (
      <div className="card">
        <h3 className="card-title">Share kit</h3>
        <p className="sub">
          Publish this portfolio to get a live score badge, a QR code for your résumé and an embed snippet for your GitHub README.
        </p>
        {portfolio && (
          <button className="btn btn-secondary btn-sm mt-16" onClick={() => navigate(`/app/editor/${portfolio.id}`)}>
            Open editor to publish
          </button>
        )}
      </div>
    );
  }
  const badge = api.badgeUrl(portfolio.slug);
  const qr = api.qrUrl(portfolio.slug);
  const link = portfolio.publishedUrl || `${window.location.origin}/p/${portfolio.slug}`;
  const snippet = `[![Portfolio score](${badge})](${link})`;
  async function copy() {
    const ok = await copyText(snippet);
    setCopied(ok);
    toast(ok ? "README snippet copied" : "Copy failed — select the text manually", ok ? "ok" : "err");
    setTimeout(() => setCopied(false), 2200);
  }
  return (
    <div className="card">
      <h3 className="card-title">Share kit</h3>
      <p className="sub">A live badge that re-scores itself whenever you update the page.</p>
      <div className="share-badge-preview">
        <img src={badge} alt={`Portfolio score ${result?.total ?? ""} out of 100`} height="28" />
        <span className="sub">score {result?.total ?? "—"}/100</span>
      </div>
      <label className="field-label">Markdown for your GitHub README</label>
      <div className="code-row">
        <code>{snippet}</code>
        <button className="btn btn-secondary btn-sm" onClick={copy}>
          <Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="qr-row">
        <img className="qr-img" src={qr} alt="QR code for the live portfolio" width="112" height="112" />
        <div>
          <div className="s-label">Print-ready QR</div>
          <p className="sub" style={{ margin: "4px 0 10px" }}>
            Put it on a résumé, a slide or a business card — it opens the live page.
          </p>
          <a className="btn btn-secondary btn-sm" href={qr} download={`${portfolio.slug}-qr.png`}>
            <Icon name="download" size={14} /> Download PNG
          </a>
        </div>
      </div>
    </div>
  );
}

function JobMatch({ portfolio }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function analyse() {
    if (!portfolio) return;
    setBusy(true);
    setError("");
    try {
      setResult(await api.matchJob(text, portfolio));
    } catch (err) {
      setError(err.message || "Could not analyse that posting");
    } finally {
      setBusy(false);
    }
  }

  function addSkill(term) {
    const skills = portfolio.skills || [];
    if (skills.some((s) => (s.name || "").toLowerCase() === term.toLowerCase())) {
      toast(`“${term}” is already in your skills`, "info");
      return;
    }
    const name = term.replace(/\b\w/g, (m) => m.toUpperCase());
    savePortfolio(
      { ...portfolio, skills: [...skills, { name, category: "Added for this role" }] },
      { activity: { type: "edit", text: `Added “${name}” from a job match` } }
    );
    toast(`Added “${name}” to skills — confirm you actually use it`, "ok");
  }

  return (
    <div className="card">
      <h3 className="card-title">Match a job posting</h3>
      <p className="sub">
        Paste the responsibilities and requirements from a real posting. The analysis is deterministic — it only compares words you
        both used, and never invents experience.
      </p>
      <textarea
        className="input"
        rows={5}
        placeholder="Paste the job description here (at least a couple of lines)…"
        value={text}
        onInput={(e) => setText(e.target.value)}
      />
      <div className="row gap-8 mt-12" style={{ alignItems: "center" }}>
        <button className="btn btn-primary btn-sm" disabled={busy || text.trim().length < 20 || !portfolio} onClick={analyse}>
          <Icon name="shield" size={14} /> {busy ? "Analysing…" : "Analyse posting"}
        </button>
        <span className="sub">{text.trim().length} characters</span>
      </div>
      {error && <p className="form-error mt-12">{error}</p>}
      {result && (
        <div className="match-result">
          <div className="match-head">
            <Ring value={result.score} grade={result.grade || "—"} size={112} />
            <div>
              {result.title && <div className="s-label">Posting: {result.title}</div>}
              <p className="sub" style={{ marginTop: 6 }}>
                {result.message ||
                  `${result.matched.length} named requirements already appear in your portfolio, ${result.missing.length} do not.`}
              </p>
            </div>
          </div>
          {result.matched.length > 0 && (
            <>
              <div className="chip-label">Already covered</div>
              <div className="chip-row">
                {result.matched.map((m) => (
                  <span key={m.term} className="chip published">{m.term}</span>
                ))}
              </div>
            </>
          )}
          {result.missing.length > 0 && (
            <>
              <div className="chip-label">Missing — add only what is true</div>
              <div className="chip-row">
                {result.missing.map((m) => (
                  <button key={m.term} className="chip draft chip-action" onClick={() => addSkill(m.term)} title="Add to skills">
                    <Icon name="plus" size={11} /> {m.term}
                  </button>
                ))}
              </div>
            </>
          )}
          {result.suggestions.length > 0 && (
            <ul className="suggestion-list">
              {result.suggestions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default function Quality() {
  const ws = useWorkspace();
  const portfolios = ws.portfolios || [];
  const [selected, setSelected] = useState(portfolios[0]?.id || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const portfolio = useMemo(() => portfolios.find((p) => p.id === selected) || portfolios[0], [portfolios, selected]);
  const reqId = useRef(0);

  useEffect(() => {
    if (!portfolio) return;
    const id = ++reqId.current;
    setLoading(true);
    api
      .score(portfolio)
      .then((r) => {
        if (id === reqId.current) setResult(r);
      })
      .catch(() => {
        if (id === reqId.current) setResult(null);
      })
      .finally(() => {
        if (id === reqId.current) setLoading(false);
      });
  }, [portfolio]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Portfolio score</h1>
          <p>A second pair of eyes on your own page — graded on what you wrote, not what you could write.</p>
        </div>
        {portfolios.length > 1 && (
          <select className="select" style={{ width: 260 }} value={portfolio?.id || ""} onChange={(e) => setSelected(e.target.value)}>
            {portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="quality-grid">
        <div className="quality-main">
          <ScoreCard portfolio={portfolio} result={result} loading={loading} />
          <FixList fixes={result?.fixes} portfolio={portfolio} />
        </div>
        <div className="quality-side">
          <ShareKit portfolio={portfolio} result={result} />
          <JobMatch portfolio={portfolio} />
        </div>
      </div>
    </>
  );
}
