// Maths set with KaTeX (vendor/katex):
//   tex(el, src)        typeset into an element of the page
//   prose(el, words)    words, with the maths between $ signs typeset
//   labels(box)         labels placed over a canvas, at points the figure gives
//   paintMath(ctx, el)  the same typeset element drawn onto a canvas, for saved images
// KaTeX lays the maths out as ordinary HTML, so a saved image gets exactly what the page
// shows: each glyph is read back from the layout (where it is, in which font) and drawn
// with the same font. If KaTeX didn't load, the TeX source is shown as it is.
import { h } from "./ui.js";

/** Typeset src into el (inline unless display is set). Does nothing if it's already there. */
// One command may put a class on part of the maths (the marks of lib/tex.js, and the
// colours below); nothing else is trusted, and no class does more than colour or mark.
const OPTIONS = { throwOnError: false, trust: (c) => c.command === "\\htmlClass", strict: (code) => (code === "htmlExtension" ? "ignore" : "warn") };
/** TeX in the colour of a quantity: probe, integrand, running or exact. */
export const tint = (role, src) => `\\htmlClass{c-${role}}{${src}}`;

export function tex(el, src, display = false) {
  const key = (display ? "D" : "I") + src;
  if (el.dataset.tex === key) return el;
  el.dataset.tex = key;
  if (window.katex) window.katex.render(src, el, { ...OPTIONS, displayMode: display });
  else el.textContent = src;
  return el;
}
/** A span of inline maths. */
export const m = (src, cls) => tex(h("span", { class: cls ? "m " + cls : "m" }), src);

/** Words with maths between $ signs, typeset into el. Does nothing if it's already there. */
export function prose(el, words) {
  if (el.dataset.prose === words) return el;
  el.dataset.prose = words;
  el.replaceChildren(...words.split("$").map((part, i) => (i % 2 ? m(part) : part)).filter((x) => x !== ""));
  return el;
}

const SHIFT = { left: "0", center: "-50%", right: "-100%", top: "0", middle: "-50%", bottom: "-100%" };

/**
 * Labels over a canvas. Between begin() and end(), math(src, x, y, o) places maths and
 * text(words, x, y, o) places words with maths between $ signs: o.align (left, center,
 * right), o.valign (top, middle, bottom), o.color, o.size (px), o.italic, o.halo (default
 * true: an outline in the plate's colour). Elements are reused from one frame to the next.
 */
export function labels(box) {
  const host = h("div", { class: "mlayer", "aria-hidden": "true" });
  box.append(host);
  let n = 0;
  const put = (set) => (src, x, y, o = {}) => {
    let el = host.children[n++];
    if (!el) { el = h("span"); host.append(el); }
    el.hidden = false;
    if (set === prose) delete el.dataset.tex; else delete el.dataset.prose;
    set(el, src);
    const cls = "ml" + (o.italic ? " it" : "") + (o.halo === false ? "" : " halo");
    if (el.className !== cls) el.className = cls;
    el.style.setProperty("color", o.color || "");
    el.style.setProperty("font-size", `${o.size || 15}px`);
    el.style.setProperty("transform", `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${SHIFT[o.align || "left"]}, ${SHIFT[o.valign || "middle"]})`);
  };
  return {
    begin() { n = 0; },
    math: put(tex),
    text: put(prose),
    end() { for (let i = n; i < host.children.length; i++) host.children[i].hidden = true; },
  };
}

// ── drawing typeset maths onto a canvas ──

let bench = null;
const made = new Map();
/** A typeset element that is laid out but not on show, to measure and to draw from. */
export function mathElement(src, size = 13, display = false, words = false, cls = "") {
  const key = `${size}|${words ? "W" : display ? "D" : "I"}|${cls}|${src}`;
  let el = made.get(key);
  if (el) return el;
  if (!bench) { bench = h("div", { class: "mbench", "aria-hidden": "true" }); document.body.append(bench); }
  if (made.size > 600) { made.clear(); bench.replaceChildren(); } // labels with numbers in them pile up
  el = h("span", { class: "ml " + cls });
  el.style.setProperty("font-size", size + "px");
  if (words) prose(el, src); else tex(el, src, display);
  bench.append(el);
  made.set(key, el);
  return el;
}

/** Colours for paintMath: a tinted part in its quantity's colour, and the rest in base (a colour, or a function). */
export const tintOf = (pal, base) => (e) => { const hit = /\bc-(probe|integrand|running|exact)\b/.exec(e.closest(".c-probe, .c-integrand, .c-running, .c-exact")?.className ?? ""); return hit ? pal[hit[1]] : typeof base === "function" ? base(e) : base; };

const ascents = new Map(), pictures = new Map();
function ascent(ctx, font) {
  let a = ascents.get(font);
  if (a == null) { ctx.font = font; a = ctx.measureText("x").fontBoundingBoxAscent; ascents.set(font, a); }
  return a;
}

/**
 * Draw a laid-out element, maths and the words round it, with its top-left corner at
 * (x, y). o.color is a colour, or a function from a part of it to its colour (tintOf);
 * o.halo is a colour to outline the glyphs with first.
 * Returns a promise only when the maths contains drawn parts (a root sign, a stretched
 * brace), which have to be decoded before they can be painted.
 */
export function paintMath(ctx, el, x, y, o = {}) {
  const base = el.getBoundingClientRect(), root = el, colorOf = typeof o.color === "function" ? o.color : (e) => o.color || getComputedStyle(e).color;
  const texts = [], rules = [], range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode()); ) {
    const s = node.nodeValue;
    if (!s || !s.trim() || s === "​" || node.parentElement.closest("svg, .katex-mathml")) continue;
    range.selectNodeContents(node);
    const r = range.getClientRects()[0];
    if (!r || !r.width) continue;
    const cs = getComputedStyle(node.parentElement);
    texts.push({ s, x: x + r.left - base.left, top: y + r.top - base.top, font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, color: colorOf(node.parentElement) });
  }
  // fraction bars, overlines and table rules are borders
  for (const e of root.querySelectorAll(".frac-line, .overline-line, .underline-line, .hline, .rule")) {
    const cs = getComputedStyle(e), bw = parseFloat(cs.borderBottomWidth), r = e.getBoundingClientRect();
    if (bw > 0 && r.width > 0) rules.push({ x: x + r.left - base.left, y: y + r.bottom - base.top - bw, w: r.width, h: Math.max(bw, 0.6), color: colorOf(e) });
  }
  ctx.save();
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  if (o.halo) {
    ctx.strokeStyle = o.halo; ctx.lineWidth = 5; ctx.lineJoin = "round";
    for (const t of texts) { ctx.font = t.font; ctx.strokeText(t.s, t.x, t.top + ascent(ctx, t.font)); }
  }
  for (const t of texts) { ctx.font = t.font; ctx.fillStyle = t.color; ctx.fillText(t.s, t.x, t.top + ascent(ctx, t.font)); }
  for (const r of rules) { ctx.fillStyle = r.color; ctx.fillRect(r.x, r.y, r.w, r.h); }
  ctx.restore();
  const svgs = [...root.querySelectorAll("svg")];
  if (!svgs.length) return undefined;
  const transform = ctx.getTransform();
  return Promise.all(svgs.map(async (svg) => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const copy = svg.cloneNode(true), color = colorOf(svg);
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", String(r.width));
    copy.setAttribute("height", String(r.height));
    copy.setAttribute("fill", color);
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    let img = pictures.get(src);
    if (!img) { img = new Image(); img.src = src; pictures.set(src, img); if (pictures.size > 200) pictures.clear(); }
    await img.decode();
    ctx.save();
    ctx.setTransform(transform);
    ctx.drawImage(img, x + r.left - base.left, y + r.top - base.top, r.width, r.height);
    ctx.restore();
  })).then(() => undefined);
}

/**
 * Labels collected while a figure is drawn for a saved picture: math() and text() have the
 * signature of labels() above, and paint(ctx, pal, plain) then draws them all. With plain
 * set (a see-through picture) there are no outlines, which would show as blotches.
 */
export function labelCollector() {
  const list = [];
  const put = (words) => (src, x, y, o = {}) => { list.push({ src, x, y, o, words }); };
  return {
    math: put(false),
    text: put(true),
    async paint(ctx, pal, plain = false) {
      for (const { src, x, y, o, words } of list) {
        const el = mathElement(src, o.size || 15, false, words, o.italic ? "it" : ""), box = el.getBoundingClientRect();
        const left = x - box.width * { left: 0, center: 0.5, right: 1 }[o.align || "left"], top = y - box.height * { top: 0, middle: 0.5, bottom: 1 }[o.valign || "middle"];
        const wait = paintMath(ctx, el, left, top, { color: tintOf(pal, o.color || pal.ink), halo: !plain && o.halo !== false ? pal.plate : null });
        if (wait) await wait;
      }
    },
  };
}
