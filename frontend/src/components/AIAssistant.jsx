import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icons.jsx";
import { api } from "../lib/api.js";
import { demoAssist } from "../lib/localAI.js";
import { copyText, toast } from "./ui.jsx";

const TASKS = [
  { id: "headline", label: "Professional headline", icon: "type" },
  { id: "about", label: "Improve About Me", icon: "user" },
  { id: "project", label: "Rewrite a project", icon: "grid" },
  { id: "experience", label: "Sharpen experience", icon: "briefcase" },
  { id: "skills", label: "Suggest skills", icon: "spark" },
  { id: "summary", label: "Write a summary", icon: "book" },
  { id: "missing", label: "Find gaps", icon: "search" },
];

const PLACEHOLDER = {
  headline: "What are 3 strong headlines for my portfolio?",
  about: "Rewrite my About section",
  project: "Improve my top project description",
  experience: "Tighten my experience descriptions",
  skills: "Which skills should I list?",
  summary: "Write a 2-sentence professional summary",
  missing: "What is missing from my portfolio?",
};

export default function AIAssistant({ open, onClose, portfolio, onApply, defaultTask = "headline", mode = "drawer" }) {
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    api.health().then(setStatus);
    setTimeout(() => inputRef.current?.focus(), 200);
  }, [open]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, busy]);

  if (!open) return null;

  const aiLive = status?.online && status?.ai?.configured;

  async function runTask(taskId, instruction = "") {
    const task = TASKS.find((t) => t.id === taskId);
    setBusy(true);
    setMessages((m) => [...m, { role: "user", text: instruction || PLACEHOLDER[taskId], task: taskId }]);
    try {
      if (!aiLive) throw Object.assign(new Error("AI not configured"), { code: "offline" });
      const res = await api.assist(taskId, portfolio, instruction);
      setMessages((m) => [...m, { role: "ai", text: res.text, task: taskId, engine: "ai", model: res.model }]);
    } catch (err) {
      const text = demoAssist(taskId, portfolio, { project: portfolio.projects?.[0] });
      setMessages((m) => [
        ...m,
        {
          role: "ai",
          text,
          task: taskId,
          engine: "demo",
          notice: aiLive ? `The AI request failed (${err.message}). Showing template-based suggestions instead.` : "Demo mode — no language model is connected, so these are template-based suggestions.",
        },
      ]);
      if (aiLive) toast("AI request failed — switched to demo suggestions", "err");
    } finally {
      setBusy(false);
      void task;
    }
  }

  function apply(msg) {
    const value = msg.text.split(/\n{2,}/)[0].trim();
    onApply?.(msg.task, value, msg.text);
    toast("Suggestion applied — review and edit it in the panel", "ok");
  }

  return (
    <aside className={mode === "drawer" ? "ai-drawer" : ""} style={mode === "page" ? { border: "1px solid var(--line)", borderRadius: "16px", display: "flex", flexDirection: "column", height: "calc(100dvh - 190px)", minHeight: 520, background: "var(--ink-2)", overflow: "hidden" } : undefined} aria-label="AI writing assistant">
      <div className="ai-head">
        <span className="ai-avatar"><Icon name="wand" size={15} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Portfolio assistant</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
            {aiLive ? (
              <span className="chip ai" style={{ height: 20 }}><span className="dot" style={{ background: "var(--amber)" }} />Live · {status.ai.model}</span>
            ) : (
              <span className="chip local" style={{ height: 20 }}><span className="dot" />Demo mode</span>
            )}
          </div>
        </div>
        {onClose && <button className="icon-btn" onClick={onClose} aria-label="Close assistant"><Icon name="x" size={17} /></button>}
      </div>

      <div className="ai-body" ref={bodyRef}>
        {!aiLive && (
          <div className="demo-banner" style={{ marginBottom: 14 }}>
            <Icon name="info" size={16} />
            <span>
              <strong>Demo mode.</strong> {status && !status.online
                ? "The backend isn't reachable, so no AI model is called. Suggestions below are rule-based templates built from your own content."
                : "No AI provider is configured on the server, so no model is called. Suggestions are rule-based templates."}
            </span>
          </div>
        )}

        {messages.length === 0 ? (
          <>
            <p className="small muted" style={{ lineHeight: 1.6, marginBottom: 14 }}>
              I work from the facts in <strong style={{ color: "var(--paper)" }}>{portfolio.profile?.name || "your portfolio"}</strong> — never inventing employers, dates or numbers. Pick a task to start:
            </p>
            <div className="ai-task-grid">
              {TASKS.map((t) => (
                <button className="ai-task" key={t.id} onClick={() => runTask(t.id)} disabled={busy}>
                  <Icon name={t.icon} size={13} />{t.label}
                </button>
              ))}
            </div>
            <p className="field-hint" style={{ marginTop: 14 }}>
              Applied suggestions go into the editor panel so you can edit or undo them. You can also ask for something specific below.
            </p>
          </>
        ) : (
          messages.map((m, i) => (
            <div className={`ai-msg ${m.role}`} key={i}>
              <div className="role">
                {m.role === "user" ? "You" : "Assistant"}
                {m.role === "ai" && (m.engine === "ai" ? <span className="chip ai" style={{ height: 18, fontSize: 9 }}>AI</span> : <span className="chip local" style={{ height: 18, fontSize: 9 }}>Demo</span>)}
              </div>
              <div className="bubble">{m.text}</div>
              {m.notice && <p className="field-hint" style={{ marginTop: 6 }}>{m.notice}</p>}
              {m.role === "ai" && (
                <div className="msg-actions">
                  {m.task !== "missing" && m.task !== "skills" && (
                    <button className="btn btn-primary btn-xs" onClick={() => apply(m)}><Icon name="check" size={12} />Accept</button>
                  )}
                  <button className="btn btn-ghost btn-xs" onClick={() => runTask(m.task)} disabled={busy}><Icon name="refresh" size={12} />Regenerate</button>
                  <button className="btn btn-quiet btn-xs" onClick={async () => { (await copyText(m.text)) ? toast("Copied to clipboard") : toast("Copy failed", "err"); }}>
                    <Icon name="copy" size={12} />Copy
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        {busy && (
          <div className="ai-msg ai">
            <div className="role">Assistant</div>
            <div className="bubble"><span className="typing"><i /><i /><i /></span></div>
          </div>
        )}
      </div>

      <div className="ai-input-wrap">
        <form
          className="ai-input-box"
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || busy) return;
            runTask(defaultTask, input.trim());
            setInput("");
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder="Ask for a specific rewrite…"
            onInput={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form.requestSubmit();
              }
            }}
          />
          <button className="send" type="submit" disabled={!input.trim() || busy} aria-label="Send"><Icon name="send" size={14} /></button>
        </form>
      </div>
    </aside>
  );
}
