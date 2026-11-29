// Evaluated in the rendered reference page after DOM_SCRIPT. Everything here is
// measured from geometry and computed style; no class names or site names are
// assumed, so utility-class (Tailwind), CSS-in-JS and hashed-class sites are
// read the same way as hand-written semantic markup.
() => {
  const W = window.innerWidth, H = window.innerHeight;
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "LINK", "META", "SVG", "PATH"]);
  const cs = (el) => { try { return getComputedStyle(el); } catch (e) { return null; } };
  const rect = (el) => el.getBoundingClientRect();
  const absTop = (r) => Math.round(r.top + window.scrollY);
  const alphaOf = (value) => {
    const m = String(value || "").match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+))?\s*\)/i);
    if (!m) return 0;
    return m[1] === undefined ? 1 : parseFloat(m[1]);
  };
  const visible = (el) => {
    if (!el || SKIP.has(el.tagName)) return false;
    const s = cs(el); if (!s) return false;
    if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity || "1") === 0) return false;
    const r = rect(el); return r.width > 2 && r.height > 2;
  };
  const kids = (el) => [...(el ? el.children : [])].filter(visible);
  const pathOf = (el) => {
    if (!el || !el.tagName) return "";
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    return (el.tagName.toLowerCase() + id + cls).slice(0, 140);
  };
  const textLen = (el) => ((el && el.innerText) || "").replace(/\s+/g, " ").trim().length;
  const isStickyish = (el) => {
    // the element itself or a tall wrapper inside it stays pinned while scrolling
    for (let n = el, d = 0; n && d < 3; d++) {
      const s = cs(n); if (s && (s.position === "sticky" || s.position === "fixed")) return s.position;
      n = kids(n).sort((a, b) => rect(b).height - rect(a).height)[0];
    }
    return "";
  };
  const nearestBg = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const s = cs(n); if (s && alphaOf(s.backgroundColor) > 0.05) return s.backgroundColor;
    }
    return "rgb(255, 255, 255)";
  };

  /* ---------- 1. page shell: side-by-side top-level columns ---------- */
  const h1 = [...document.querySelectorAll("h1")].find(visible) || null;
  const navEl = [...document.querySelectorAll("nav")].find(visible) || null;
  const shell = {type: "single", columns: 1};
  {
    let node = document.body;
    for (let depth = 0; node && depth < 9; depth++) {
      const children = kids(node);
      const big = children.filter((k) => {
        const r = rect(k), ks = cs(k);
        // full-width overlays (spotlights, noise layers) are decoration, not columns
        if ((ks.position === "absolute" || ks.position === "fixed") && (r.width >= W * 0.9 || ks.pointerEvents === "none")) return false;
        return r.height >= Math.min(H * 0.5, 420) && r.width >= W * 0.14;
      });
      const sorted = big.map((el) => ({el, r: rect(el)})).sort((a, b) => a.r.left - b.r.left);
      const cols = [];
      for (const x of sorted) {
        const sideBySide = cols.every((c) => x.r.left >= c.r.right - 6 || x.r.right <= c.r.left + 6);
        const overlapV = cols.every((c) => !(absTop(x.r) >= absTop(c.r) + c.r.height || absTop(c.r) >= absTop(x.r) + x.r.height));
        if (sideBySide && overlapV) cols.push(x);
      }
      if (cols.length >= 2) {
        const span = cols[cols.length - 1].r.right - cols[0].r.left;
        if (span >= W * 0.55) {
          const total = cols.reduce((a, c) => a + c.r.width, 0) || 1;
          shell.type = "columns";
          shell.columns = cols.length;
          shell.container = Math.round(span);
          shell.offset_left = Math.round(cols[0].r.left);
          shell.gap = Math.round(cols.length > 1 ? Math.max(0, cols[1].r.left - cols[0].r.right) : 0);
          shell.ratios = cols.map((c) => Math.round((c.r.width / total) * 100));
          shell.widths = cols.map((c) => Math.round(c.r.width));
          shell.heights = cols.map((c) => Math.round(c.r.height));
          shell.sticky = cols.map((c) => isStickyish(c.el));
          shell.sources = cols.map((c) => pathOf(c.el));
          shell.tags = cols.map((c) => c.el.tagName.toLowerCase());
          // media-only column: little copy, but an image/svg/canvas/video or a painted background
          shell.media = cols.map((c) => textLen(c.el) < 60 && (!!c.el.querySelector("img, svg, canvas, video, picture") || (cs(c.el).backgroundImage || "none") !== "none"));
          shell.nav_column = navEl ? cols.findIndex((c) => c.el.contains(navEl)) : -1;
          shell.h1_column = h1 ? cols.findIndex((c) => c.el.contains(h1)) : -1;
          const contentIdx = cols.map((c, i) => [i, textLen(c.el)]).sort((a, b) => b[1] - a[1])[0][0];
          shell.content_column = contentIdx;
          break;
        }
      }
      // descend into the dominant child (largest area) and keep looking
      // A wrapper's own box can be narrower than what it paints (a 600px
      // article whose grid child overflows to the full page), so rank and
      // gate by the visual extent: the box united with its in-flow children.
      const extent = (el) => {
        const r0 = rect(el); let l = r0.left, rt = r0.right, h = r0.height;
        for (const k of kids(el)) {
          const ks = cs(k); if (!ks || ks.position === "absolute" || ks.position === "fixed") continue;
          const kr = rect(k); if (kr.width < 1 || kr.height < 1) continue;
          l = Math.min(l, kr.left); rt = Math.max(rt, kr.right); h = Math.max(h, kr.height);
        }
        return {width: rt - l, height: h};
      };
      const next = children.filter((el) => !["absolute", "fixed"].includes(cs(el).position)).map((el) => ({el, r: extent(el)})).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
      if (!next || next.r.width < W * 0.5) break;
      node = next.el;
    }
  }

  /* ---------- 2. nav geometry ---------- */
  let navInfo = null;
  {
    const scope = navEl || document.querySelector("header");
    if (scope) {
      const links = [...scope.querySelectorAll("a")].filter(visible).slice(0, 14);
      const tops = new Set(links.map((a) => Math.round(rect(a).top / 4)));
      const lefts = new Set(links.map((a) => Math.round(rect(a).left / 4)));
      const r = rect(scope);
      navInfo = {
        links: links.length,
        vertical: links.length >= 2 && tops.size >= links.length - 0 && lefts.size <= Math.max(1, Math.ceil(links.length / 3)),
        width: Math.round(r.width),
        left: Math.round(r.left),
        top: absTop(r),
        sticky: isStickyish(scope) || (scope.closest("[style*=sticky]") ? "sticky" : ""),
        source: pathOf(scope),
        targets: links.map((a) => a.getAttribute("href") || "").filter((h) => /^#[A-Za-z]/.test(h)).slice(0, 12),
      };
    }
  }

  /* Navigation without a <nav> landmark (div soup): the parent of >=3 visible
     links laid out in a row, near the top of the page, with short labels. */
  let navFallback = null;
  if (!navEl) {
    const cands = [...document.querySelectorAll("body div, body header, body ul, body ol")].filter((el) => {
      const r = rect(el); if (!visible(el) || r.height > 140 || absTop(r) > 160 || r.width < 120) return false;
      const as = [...el.children].filter((c) => c.tagName === "A" || (c.children.length <= 2 && c.querySelector("a")));
      return as.length >= 3;
    });
    for (const el of cands) {
      const as = [...el.querySelectorAll("a")].filter(visible).filter((a) => { const t = (a.innerText || "").trim(); return t.length > 0 && t.length <= 28; });
      if (as.length < 3 || as.length > 12) continue;
      const tops = new Set(as.map((a) => Math.round(rect(a).top / 6)));
      const rowish = tops.size <= 2;
      const stacked = tops.size === as.length;
      if (!rowish && !stacked) continue;
      navFallback = {links: as.map((a) => ({text: (a.innerText || "").trim().slice(0, 40), href: a.getAttribute("href") || ""})), vertical: stacked && !rowish, width: Math.round(rect(el).width), top: absTop(rect(el)), source: pathOf(el), sticky: isStickyish(el)};
      break;
    }
  }

  /* ---------- 3. section blocks: nav anchor targets + heading-anchored blocks ---------- */
  const blocks = [];
  const blockSeen = new Set();
  const addBlock = (el, origin, heading) => {
    if (!el || blockSeen.has(el) || !visible(el)) return;
    const r = rect(el);
    if (r.height < 60 || r.width < 200) return;
    blockSeen.add(el);
    const s = cs(el);
    const head = heading || el.querySelector("h1,h2,h3,h4");
    blocks.push({
      origin, tag: el.tagName.toLowerCase(), id: el.id || "", cls: (typeof el.className === "string" ? el.className : "").slice(0, 160),
      role: el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || "",
      heading: head ? (head.innerText || "").trim().slice(0, 90) : "",
      top: absTop(r), height: Math.round(r.height), width: Math.round(r.width), left: Math.round(r.left),
      text: (el.innerText || "").slice(0, 400),
      display: s.display, columns: s.gridTemplateColumns, flex_direction: s.flexDirection, gap: s.gap, padding: s.padding,
      background: s.backgroundColor, backgroundImage: s.backgroundImage,
      images: el.querySelectorAll("img, picture, video").length,
      rows: el.querySelectorAll("li, article, tr").length,
      dates: ((el.innerText || "").match(/\b(19|20)\d{2}\b/g) || []).length,
    });
  };
  for (const href of (navInfo && navInfo.targets) || []) {
    try { addBlock(document.getElementById(decodeURIComponent(href.slice(1))), "nav-target"); } catch (e) {}
  }
  // Section headings are often visually hidden on desktop (sr-only) while the
  // block they label is visible, so only display:none removes a heading here.
  const rendered = (h) => { const s = cs(h); return s && s.display !== "none" && !h.closest("[hidden], [aria-hidden=true]"); };
  const allH2 = [...document.querySelectorAll("h2")].filter(rendered);
  const headingLevel = allH2.length >= 2 ? allH2 : [...document.querySelectorAll("h2, h3")].filter(visible);
  for (const h of headingLevel.slice(0, 24)) {
    // climb to the largest ancestor that still contains only this heading
    let el = h, best = h;
    while (el.parentElement && el.parentElement !== document.body) {
      const parent = el.parentElement;
      const count = [...parent.querySelectorAll(h.tagName)].filter(rendered).length;
      if (count > 1) break;
      best = parent; el = parent;
    }
    if (best !== h) addBlock(best, "heading-block", h);
  }

  /* ---------- 4. repeated items: cards vs rows ---------- */
  const groups = [];
  const signatureOf = (el) => `${el.tagName}|${(typeof el.className === "string" ? el.className : "").split(/\s+/).filter((c) => !/active|selected|first|last|odd|even/.test(c)).slice(0, 4).join(".")}`;
  const containers = [...document.querySelectorAll("body *")].filter((el) => el.children.length >= 2 && !SKIP.has(el.tagName)).slice(0, 2600);
  const used = new Set();
  for (const parent of containers) {
    if (groups.length >= 14) break;
    if (parent.closest("nav, footer, [role=navigation]")) continue;
    const children = kids(parent);
    if (children.length < 2) continue;
    const bySig = new Map();
    for (const k of children) { const s = signatureOf(k); bySig.set(s, [...(bySig.get(s) || []), k]); }
    for (const [, items] of bySig) {
      if (items.length < 2) continue;
      const good = items.filter((k) => { const r = rect(k); return r.height >= 36 && r.width >= 140 && textLen(k) >= 24 && (k.querySelector("h2,h3,h4,h5,a,strong") || k.tagName === "A" || kids(k).filter((c) => textLen(c) >= 2).length >= 2); });
      if (good.length < 2 || good.length < items.length * 0.6) continue;
      // items that carry their own h2 / are landmarks are page sections, not repeated components
      if (good.some((k) => /^(SECTION|MAIN|HEADER|FOOTER|ASIDE)$/.test(k.tagName) || k.querySelector("h1, h2"))) continue;
      if (good.some((k) => used.has(k) || [...used].some((u) => u.contains(k)))) continue;
      const rs = good.map(rect);
      const lefts = [...new Set(rs.map((r) => Math.round(r.left / 8)))];
      const firstRowTop = Math.min(...rs.map((r) => r.top));
      const perRow = rs.filter((r) => Math.abs(r.top - firstRowTop) < 12).length;
      const first = good[0];
      const s = cs(first);
      const parentBg = nearestBg(parent);
      const ownBg = alphaOf(s.backgroundColor) > 0.03 && s.backgroundColor !== parentBg;
      const border = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none" && alphaOf(s.borderTopColor) > 0.05;
      const sideBorder = parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== "none" && !border;
      const shadow = s.boxShadow && s.boxShadow !== "none";
      const radius = parseFloat(s.borderTopLeftRadius) || 0;
      // a hover surface painted by an absolutely positioned child (common in utility CSS)
      const overlay = [...first.querySelectorAll("*")].slice(0, 40).find((c) => {
        const cc = cs(c); if (!cc || cc.position !== "absolute") return false;
        const cr = rect(c), fr = rect(first);
        return cr.width >= fr.width * 0.85 && cr.height >= fr.height * 0.7 && /background|all|color|box-shadow/.test(cc.transitionProperty || "");
      });
      const ownTransition = /background|box-shadow|transform|all/.test(s.transitionProperty || "") && s.transitionDuration !== "0s";
      // look through a single wrapper (e.g. <li><div class="grid">…)
      const core = kids(first).length === 1 ? kids(first)[0] : first;
      const inner = kids(core);
      const innerS = cs(core);
      const metaColumn = (innerS.display.includes("grid") && innerS.gridTemplateColumns.split(" ").filter(Boolean).length >= 2) ||
        (innerS.display.includes("flex") && innerS.flexDirection.startsWith("row") && inner.length >= 2 && rect(inner[0]).width < rect(core).width * 0.4);
      const kind = ownBg || border || shadow || overlay || (perRow >= 2 && radius >= 4) ? "card" : "row";
      const fr = rect(first);
      groups.push({
        kind,
        count: good.length,
        per_row: perRow,
        columns: Math.max(1, Math.min(lefts.length, perRow)),
        top: absTop(rs[0]),
        bottom: Math.round(Math.max(...rs.map((r) => r.bottom + window.scrollY))),
        width: Math.round(fr.width),
        height: Math.round(fr.height),
        parent: pathOf(parent),
        source: pathOf(first),
        boxed: !!(ownBg || border || shadow),
        hover_surface: !!overlay || ownTransition,
        hover_radius: overlay ? cs(overlay).borderRadius : "",
        background: ownBg ? s.backgroundColor : "",
        background_image: s.backgroundImage !== "none" ? s.backgroundImage.slice(0, 600) : "",
        border: border ? `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` : "",
        divider: sideBorder ? `${s.borderBottomWidth} ${s.borderBottomStyle} ${s.borderBottomColor}` : "",
        shadow: shadow ? s.boxShadow.slice(0, 200) : "",
        radius: s.borderRadius,
        padding: s.padding,
        gap: cs(parent).gap,
        media: first.querySelectorAll("img, picture, video").length > 0,
        media_side: (() => { const m = first.querySelector("img, picture, video"); if (!m) return "none"; const mr = rect(m); if (mr.width >= fr.width * 0.8) return "top"; return mr.left + mr.width / 2 < fr.left + fr.width / 2 ? "left" : "right"; })(),
        meta_column: !!metaColumn,
        tags: first.querySelectorAll("li, span").length >= 2 && [...first.querySelectorAll("li, span")].filter((x) => { const xs = cs(x); return parseFloat(xs.borderTopLeftRadius) >= 8 && alphaOf(xs.backgroundColor) > 0.03; }).length >= 2,
      });
      good.forEach((k) => used.add(k));
    }
  }

  /* ---------- 5. buttons by style, not by class ---------- */
  const buttons = [];
  for (const el of [...document.querySelectorAll("a, button, [role=button], input[type=submit]")].slice(0, 600)) {
    if (!visible(el) || el.closest("nav")) continue;
    const s = cs(el); const r = rect(el);
    const text = (el.innerText || el.value || "").trim();
    if (/^skip to\b/i.test(text) || r.left < 0 || r.top + window.scrollY < 0) continue;
    if (!text || text.length > 40 || r.height < 26 || r.height > 90 || r.width > 420) continue;
    const parentBg = nearestBg(el.parentElement || el);
    const filled = alphaOf(s.backgroundColor) > 0.1 && s.backgroundColor !== parentBg;
    const outlined = parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle !== "none" && alphaOf(s.borderTopColor) > 0.2 && parseFloat(s.borderBottomWidth) >= 1;
    const padded = parseFloat(s.paddingLeft) >= 8 && parseFloat(s.paddingTop) >= 4;
    if (!(padded && (filled || outlined))) continue;
    buttons.push({text: text.slice(0, 30), filled, outlined, background: s.backgroundColor, color: s.color, border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, radius: s.borderRadius, padding: s.padding, height: Math.round(r.height), font: s.fontFamily, weight: s.fontWeight, transform: s.textTransform});
    if (buttons.length >= 12) break;
  }

  /* ---------- 6. rendered font resolution ---------- */
  const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|ui-serif|ui-monospace|ui-rounded|-apple-system|blinkmacsystemfont|inherit|initial|unset|math|emoji|fangsong)$/i;
  const EMOJI = /emoji|symbol|twemoji|emojione/i;
  const loadedFaces = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/^["']|["']$/g, ""));
  const canvas = document.createElement("canvas").getContext("2d");
  const widthWith = (family) => { canvas.font = `72px ${family}`; return canvas.measureText("mmmmmmmmmmlli WQ@#0Ag").width; };
  const baseMono = widthWith("monospace"), baseSerif = widthWith("serif"), baseSans = widthWith("sans-serif");
  const installed = (name) => {
    const q = `"${name}"`;
    return widthWith(`${q}, monospace`) !== baseMono || widthWith(`${q}, serif`) !== baseSerif || widthWith(`${q}, sans-serif`) !== baseSans;
  };
  const resolveFont = (el) => {
    if (!el) return null;
    const stack = cs(el).fontFamily || "";
    const parts = stack.split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    const out = {stack: stack.slice(0, 300), declared: "", rendered: "", source: "", generic: ""};
    for (const name of parts) {
      if (GENERIC.test(name)) {
        if (!out.declared) { out.declared = name; out.source = "system-stack"; out.generic = /serif/i.test(name) && !/sans/i.test(name) ? "serif" : /mono/i.test(name) ? "mono" : "sans"; }
        if (!out.rendered) out.rendered = name;
        break;
      }
      if (EMOJI.test(name) || /fallback/i.test(name)) continue;
      const face = loadedFaces.find((f) => f.toLowerCase() === name.toLowerCase());
      if (face) { out.declared = out.declared || name; out.rendered = name; out.source = out.source || "webfont-loaded"; break; }
      if (installed(name)) { out.declared = out.declared || name; out.rendered = name; out.source = out.source || "installed"; break; }
      if (!out.declared) { out.declared = name; out.source = "declared-not-available"; }
    }
    return out;
  };
  const firstVisible = (sel) => [...document.querySelectorAll(sel)].find(visible) || null;
  const fonts = {
    h1: resolveFont(h1),
    h2: resolveFont(firstVisible("h2")),
    body: resolveFont(firstVisible("p") || document.body),
    nav: resolveFont(navEl ? navEl.querySelector("a") : null),
    faces: [...new Set(loadedFaces)].slice(0, 16),
    fonts_ready: document.fonts.status,
  };

  /* ---------- 7. decorative background layers (incl. blur blobs, overlays) ---------- */
  const deco = [];
  for (const el of [...document.querySelectorAll("body *")].slice(0, 3000)) {
    const s = cs(el); if (!s) continue;
    if (!(s.position === "fixed" || s.position === "absolute")) continue;
    const r = rect(el);
    const big = r.width >= W * 0.3 && r.height >= H * 0.25;
    if (!big) continue;
    const img = s.backgroundImage && s.backgroundImage !== "none" ? s.backgroundImage : "";
    const blur = /blur\(/.test(s.filter || "");
    const painted = img || alphaOf(s.backgroundColor) > 0.02;
    const media = ["CANVAS", "VIDEO", "IMG", "svg"].includes(el.tagName) || el.tagName.toLowerCase() === "svg";
    if (!(painted || media)) continue;
    // ignore hover overlays inside list items and anything that holds real copy
    if (textLen(el) > 40) continue;
    deco.push({
      source: pathOf(el), tag: el.tagName.toLowerCase(), position: s.position,
      image: img.slice(0, 1400), color: s.backgroundColor, blur, filter: s.filter.slice(0, 120), opacity: s.opacity,
      blend: s.mixBlendMode, z_index: s.zIndex, pointer_events: s.pointerEvents,
      top: absTop(r), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height),
      full_screen: r.width >= W * 0.9 && r.height >= H * 0.9,
    });
    if (deco.length >= 16) break;
  }
  /* ---------- 8. section heading treatment ---------- */
  const h2All = [...document.querySelectorAll("h2")];
  const h2Vis = h2All.filter(visible).filter((h) => rect(h).width > 4 && rect(h).height > 4);
  const ruleOf = (h) => {
    const s = cs(h); if (!s) return false;
    if (parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== "none") return true;
    const after = getComputedStyle(h, "::after");
    if (after && after.content !== "none" && parseFloat(after.height) <= 3 && parseFloat(after.width) > 20) return true;
    const sib = h.nextElementSibling; return !!(sib && (sib.tagName === "HR" || (rect(sib).height <= 2 && rect(sib).width > 40)));
  };
  const headings = {
    total: h2All.length,
    visible: h2Vis.length,
    numbered: h2Vis.length >= 2 && h2Vis.filter((h) => {
      if (/^\s*(\d{1,2}|[ivx]{1,4})[.):\s]/i.test(h.innerText || "")) return true;
      const prev = h.previousElementSibling;
      return !!(prev && /^\s*\(?(\d{1,2}|[ivx]{1,4})[.)]?\s*$/i.test(prev.innerText || ""));
    }).length >= Math.ceil(h2Vis.length / 2),
    ruled: h2Vis.length >= 1 && h2Vis.filter(ruleOf).length >= Math.ceil(h2Vis.length / 2),
    uppercase: h2Vis.length >= 1 && h2Vis.filter((h) => cs(h).textTransform === "uppercase").length >= Math.ceil(h2Vis.length / 2),
    size: h2Vis[0] ? cs(h2Vis[0]).fontSize : "",
  };
  /* ---------- 9. reading measure: width of the prose column ----------
     Only real prose paragraphs (>= 80 chars) count, so short blurbs inside
     multi-column link/card grids do not shrink the measure; the widest prose
     paragraph (not wider than 90% of the viewport) is the column width. */
  const pw = [...document.querySelectorAll("p")].filter(visible)
    .filter((el) => (el.textContent || "").trim().length >= 80)
    .map((el) => rect(el)).filter((r) => r.width > 120 && r.height > 10 && r.width <= W * 0.9)
    .map((r) => Math.round(r.width)).sort((a, b) => a - b);
  const measure = pw.length >= 1 ? pw[pw.length - 1] : 0;
  return {headings, measure, shell, nav: navInfo, nav_fallback: navFallback, blocks: blocks.slice(0, 30), groups, buttons, fonts, decorative: deco, viewport: {width: W, height: H}, page_height: document.documentElement.scrollHeight};
}
