import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { Icon } from "./Icons.jsx";
import { getStorageError, subscribeStorage, exportWorkspace } from "../lib/store.js";

/* ---------- scaled portfolio preview ---------- */
export function Scaled({ designWidth = 1280, fill = false, children, className = "", style }) {
  const ref = useRef(null);
  const contentRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0, ch: 0 });

  useLayoutEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const measure = () =>
      setBox({
        w: el.clientWidth,
        h: el.clientHeight,
        ch: contentRef.current ? contentRef.current.scrollHeight : 0,
      });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (contentRef.current) ro.observe(contentRef.current);
    return () => ro.disconnect();
  }, []);

  const scale = box.w ? box.w / designWidth : 0;
  const spacerHeight = !fill && box.ch ? Math.max(box.ch * scale, 200) : undefined;
  return (
    <div
      ref={ref}
      className={`scale-box ${className}`}
      style={{ position: "absolute", inset: 0, overflow: fill ? "hidden" : "auto", ...style }}
    >
      {scale > 0 && (
        <div
          style={{
            width: "100%",
            height: spacerHeight ? `${spacerHeight}px` : "auto",
            position: "relative",
            overflow: fill ? "visible" : "hidden",
          }}
        >
          <div
            ref={contentRef}
            style={{
              width: `${designWidth}px`,
              height: fill ? `${Math.max(box.h / scale, 200)}px` : "auto",
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- toast system ---------- */
const toastListeners = new Set();
let toastId = 0;
export function toast(message, type = "ok", ttl = 3800) {
  const item = { id: ++toastId, message, type };
  toastListeners.forEach((fn) => fn(item));
  if (ttl) setTimeout(() => dismissToast(item.id), ttl);
  return item.id;
}
const dismissListeners = new Set();
function dismissToast(id) {
  dismissListeners.forEach((fn) => fn(id));
}

export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const add = (item) => setItems((prev) => [...prev.slice(-3), item]);
    const remove = (id) => setItems((prev) => prev.filter((x) => x.id !== id));
    toastListeners.add(add);
    dismissListeners.add(remove);
    return () => {
      toastListeners.delete(add);
      dismissListeners.delete(remove);
    };
  }, []);
  if (!items.length) return null;
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          <Icon name={t.type === "err" ? "alert" : t.type === "info" ? "info" : "check"} size={16} />
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- lazy mount (theme thumbnails are expensive to render) ---------- */
export function LazyMount({ children, className = "", style, minHeight = 0 }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (shown) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "320px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return (
    <div ref={ref} className={className} style={{ minHeight: minHeight || undefined, ...style }}>
      {shown ? children : null}
    </div>
  );
}

/* ---------- modal ---------- */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
export function Modal({ title, subtitle, children, onClose, footer, wide = false, icon }) {
  const boxRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const onKey = (e) => {
      if (e.key === "Escape") {
        onClose?.();
        return;
      }
      if (e.key !== "Tab" || !boxRef.current) return;
      const items = [...boxRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const focusTimer = setTimeout(() => {
      const items = boxRef.current ? [...boxRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null) : [];
      (items[0] || boxRef.current)?.focus?.();
    }, 30);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      if (previous && previous.focus) previous.focus();
    };
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} ref={boxRef} tabIndex={-1}>
        <div className="modal-head">
          <div style={{ display: "flex", gap: "12px", alignItems: "center", minWidth: 0 }}>
            {icon && (
              <span className="empty-state" style={{ padding: 0 }}>
                <span className="glyph" style={{ width: 34, height: 34, borderRadius: 9, marginBottom: 0 }}><Icon name={icon} size={16} /></span>
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <h3 style={{ fontSize: 16, letterSpacing: "-0.01em" }}>{title}</h3>
              {subtitle && <p className="small muted" style={{ marginTop: 2 }}>{subtitle}</p>}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/* ---------- routing ---------- */
function readHash() {
  const raw = (window.location.hash || "#/").replace(/^#/, "");
  return raw.startsWith("/") ? raw : `/${raw}`;
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (replace) window.history.replaceState(null, "", target);
  else window.location.hash = path;
  if (replace) window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function useRoute() {
  const [path, setPath] = useState(readHash());
  useEffect(() => {
    const onChange = () => setPath(readHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  useEffect(() => {
    const onNav = () => window.scrollTo({ top: 0 });
    window.addEventListener("hashchange", onNav);
    return () => window.removeEventListener("hashchange", onNav);
  }, []);
  return path;
}

/* ---------- reveal on scroll ---------- */
export function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll(".reveal"));
    if (!els.length) return;
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/* ---------- copy helper ---------- */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }
}

/* ---------- avatar ---------- */
export function InitialsAvatar({ name = "", size = 30, radius = 8 }) {
  const initials = name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  return (
    <span className="avatar" style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

/* ---------- toggle ---------- */
export function Toggle({ on, onChange, label }) {
  return (
    <button
      type="button"
      className={`toggle ${on ? "on" : ""}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    />
  );
}

/* ---------- confirm dialog ---------- */
export function ConfirmDialog({ title, body, confirmLabel = "Delete", danger = true, onConfirm, onClose }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      icon="alert"
      footer={
        <>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className={`btn ${danger ? "btn-danger" : "btn-primary"} btn-sm`} onClick={() => { onConfirm(); onClose(); }}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="small" style={{ color: "var(--paper-2)", lineHeight: 1.65 }}>{body}</p>
    </Modal>
  );
}


/* ---------- storage health banner ---------- */
export function StorageBanner() {
  const [message, setMessage] = useState(getStorageError());
  useEffect(() => subscribeStorage(setMessage), []);
  if (!message) return null;
  function exportNow() {
    const blob = new Blob([exportWorkspace()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "portfolify-workspace.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("Workspace exported — keep this file safe", "ok");
  }
  return (
    <div className="storage-banner" role="alert">
      <span>{message}</span>
      <button className="btn btn-light btn-xs" onClick={exportNow}>Export backup</button>
    </div>
  );
}
