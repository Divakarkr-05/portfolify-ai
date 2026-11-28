import { useRef, useState } from "preact/hooks";
import { toast } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { extractPaletteFromFile } from "../lib/imagePalette.js";
import { addPalette } from "../lib/customPalettes.js";

/* Upload a screenshot of a portfolio you like; its colours become a palette in
   the theme gallery (and optionally the theme of the portfolio being edited). */
export default function StyleCapture({ label = "Update style from an image", compact = false, block = false, onCapture }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Choose an image file — PNG, JPG or WebP.", "info");
    setBusy(true);
    try {
      const found = await extractPaletteFromFile(file);
      const name = (file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim() || "Uploaded style").slice(0, 32);
      const res = addPalette({ ...found, name, source: "Image upload" });
      if (res.duplicate) {
        toast(`“${res.palette.name}” is already in your gallery`, "info");
      } else {
        toast(`Style captured — “${name}” added with ${res.rooms} rooms`, "ok");
      }
      onCapture?.(res.palette, res);
    } catch (err) {
      toast(err?.message || "That image could not be read.", "info");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={`btn btn-ghost ${compact ? "btn-xs" : "btn-sm"}${block ? " btn-block" : ""}`}
        onClick={() => fileRef.current?.click()}
        disabled={busy}
      >
        <Icon name="upload" size={compact ? 12 : 14} />
        {busy ? "Reading colours…" : label}
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
    </>
  );
}
