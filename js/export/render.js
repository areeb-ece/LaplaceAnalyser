// A saved picture: a page from the same book, set for its size. The problem at the top,
// then the working, or the working and its figures, or one figure. The maths is laid out
// by the same code that lays out the page (lines.js) and each figure is drawn by its own
// paint function, so a picture has nothing in it that the page doesn't.
//
// await compose(spec, state) sets the page and gives { W, H, least, draw(canvas, px, state) }:
// W and H are its size in page pixels, least the size of its smallest writing, and draw
// puts it on a canvas px pixels wide, at the time in the state it is given.
//
// spec = { what ("both" | "working" | "figure"), figure (a figure's id), raised, ratio
//          (width to height, or null to fit the working), base (the page's least width:
//          a wider page has smaller writing), scheme ("current" | "light" | "dark"),
//          transparent, title, titles, keys, probe, cursor, picked }
import { h } from "../ui.js";
import { tex, prose, mathElement, paintMath, tintOf, labelCollector } from "../math.js";
import { palette } from "../palette.js";
import { layMaths } from "../lines.js";
import { FIGURES } from "../figures.js";
import { shownSteps, titleOf, boxOf } from "../views/steps.js";
import { joined, braceUnder, lineOf } from "../rules.js";
import { rowsOf } from "../lib/lines.js";
import { noteOf } from "../lib/reading.js";
import { texComplex, texTime } from "../lib/tex.js";

export const SITE = "areeb-ece.github.io/LaplaceAnalyser";
const PAD = { x: 48, top: 44, bottom: 44 }, GAP = 28, FIG = 290, LINE = 32;
const TICK = 13, WORDS = 15; // the smallest writing in a figure, and in the working
const view = Object.fromEntries(FIGURES.map((v) => [v.id, v]));
// which choices a figure has anything to show for
export const USES = { plane: ["probe"], arrows: ["cursor"], time: ["cursor"], sum: ["cursor"], integrand: ["cursor"] };

/** The problem, as the first line of a page w wide. */
function heading(model, w) {
  const [eq, from] = model.kind === "ode" ? rowsOf(model.steps[0].tex).map((r) => r.tex) : [`${model.kind === "rational" ? `${model.cap}(s)` : `${model.sig}(t)`} = ${model.typed}`];
  const line = h("div", { class: "eqs" }), el = h("div", { class: "phead" }, line, from ? h("span", { class: "from" }, "from ", tex(h("span"), from)) : null);
  return { el, set: () => { line.style.setProperty("max-width", `${w}px`); layMaths(line, eq, { width: w, size: 26, least: 18 }); } };
}

/** A page being set: columns of maths, laid out in the browser where nobody sees them. */
function typesetter(model, pick, alone) {
  const bench = h("div", { class: "mbench", "aria-hidden": "true" }), kept = new Map();
  document.body.append(bench);
  const column = (key, w, build) => {
    if (kept.has(key)) return kept.get(key);
    const el = h("div", { class: "psheet" });
    el.style.setProperty("width", `${w}px`);
    bench.append(el);
    const extra = build(el), out = { el, h: el.offsetHeight, ...extra };
    kept.set(key, out);
    return out;
  };
  const steps = shownSteps(model), [note, second] = pick ? noteOf(pick) : [];
  const two = pick?.p && second && (!pick.p.im || alone);
  return {
    count: steps.length,
    head: (w) => column(`h${w}`, w, (el) => { const head = heading(model, w); el.append(head.el); head.set(); }),
    /** The steps from a up to b, in a column w wide. */
    steps: (a, b, w) => column(`${a}-${b}-${w}`, w, (el) => {
      const list = h("ol", { class: `work${pick ? " picked" : ""}` });
      el.append(list);
      for (const step of steps.slice(a, b)) {
        const eqs = h("div", { class: "eqs" }), { title } = titleOf(step);
        list.append(h("li", { class: "step" }, h("div", { class: "t" }, prose(h("span"), title)), eqs));
        layMaths(eqs, step.mark, { width: w - 2, size: 22, small: 19, least: w < 420 ? 15 : undefined });
      }
      if (!pick) return {};
      for (const on of el.querySelectorAll(`.pk-${pick.id}`)) on.classList.add("pk-on");
      // the brace goes under the last step that has the term
      const last = b === steps.length ? [...list.children].filter((li) => li.querySelector(".pk-on")).at(-1) : null;
      if (!last) return {};
      const line = lineOf(last);
      line.classList.add("braced");
      line.classList.toggle("two", !!two);
      const o = el.getBoundingClientRect(), at = (r) => ({ x0: r.x0 - o.left, x1: r.x1 - o.left, y0: r.y0 - o.top, y1: r.y1 - o.top });
      const boxes = [...line.querySelectorAll(".pk-on")].map(boxOf).filter(Boolean).map(at), low = Math.max(...boxes.map((r) => r.y1));
      const braces = joined(boxes, 34).filter((r) => r.y1 > low - 12).map(braceUnder);
      if (!braces.length) return {};
      const words = h("div", { class: "note" }, prose(h("span"), note), two ? [h("br"), prose(h("span"), second)] : null), { m, y } = braces.at(-1);
      el.append(words);
      words.style.setProperty("left", `${Math.max(0, Math.min(w - words.offsetWidth, m - words.offsetWidth / 2))}px`);
      words.style.setProperty("top", `${y + 17}px`);
      return { brace: braces.map((b) => b.d).join("") };
    }),
    /** Forget what is laid out: the fonts have changed. */
    reset() { kept.clear(); bench.replaceChildren(); },
    done() { bench.remove(); },
  };
}

// Where everything goes on a page W wide: { columns: [{ …column, x, y }], figs: [{ id, x, y, w, h }], H }.
// room is the height there is to fill, if that is known.
function below(set, spec, W, room) {
  const w = W - 2 * PAD.x, columns = [];
  let y = PAD.top;
  if (spec.title) { const head = set.head(w); columns.push({ ...head, x: PAD.x, y }); y += head.h + 24; }
  const list = set.steps(0, set.count, w);
  columns.push({ ...list, x: PAD.x, y });
  y += list.h;
  const figs = [];
  if (spec.what === "both") {
    const stack = W < 700, each = Math.max(FIG, room ? (room - y - PAD.bottom - (stack ? GAP : 0)) / (stack ? 2 : 1) : 0), narrow = (w - GAP) / 2.5;
    if (stack) { figs.push({ id: "plane", x: PAD.x, y, w, h: each }, { id: "time", x: PAD.x, y: y + each + GAP, w, h: each }); y += 2 * each + GAP; }
    else { figs.push({ id: "plane", x: PAD.x, y, w: narrow, h: each }, { id: "time", x: PAD.x + narrow + GAP, y, w: 1.5 * narrow, h: each }); y += each; }
  }
  return { columns, figs, H: y + PAD.bottom };
}
function beside(set, spec, W, room) {
  const inner = W - 2 * PAD.x, gap = 48, w = Math.floor((inner - gap) * (spec.what === "both" ? 0.52 : 0.5)), x2 = PAD.x + w + gap, columns = [], figs = [];
  let y = PAD.top;
  if (spec.title) { const head = set.head(inner); columns.push({ ...head, x: PAD.x, y }); y += head.h + 24; }
  let tall;
  if (spec.what === "both") {
    const list = set.steps(0, set.count, w), space = Math.max(list.h, room ? room - y - PAD.bottom : 0, 2 * 210 + GAP), each = (space - GAP) / 2;
    columns.push({ ...list, x: PAD.x, y });
    figs.push({ id: "plane", x: x2, y, w: inner - w - gap, h: each }, { id: "time", x: x2, y: y + each + GAP, w: inner - w - gap, h: each });
    tall = space;
  } else {
    // two columns of steps, cut where the longer of them is shortest
    let best = null;
    for (let k = 1; k < set.count; k++) { const a = set.steps(0, k, w), b = set.steps(k, set.count, w), most = Math.max(a.h, b.h); if (!best || most < best.most) best = { most, a, b }; }
    columns.push({ ...best.a, x: PAD.x, y }, { ...best.b, x: x2, y });
    tall = best.most;
  }
  return { columns, figs, H: y + tall + PAD.bottom };
}

/** The narrowest page of this shape that holds everything, so that the writing is as large as it can be. */
function fit(set, spec) {
  const { base, ratio } = spec;
  if (!ratio) return { W: base, ...below(set, spec, base, 0) };
  const ways = spec.what === "both" || set.count > 1 ? [below, beside] : [below], WIDTHS = 32, at = (k) => Math.round(base * 1.055 ** k);
  let best = null;
  for (const way of ways) {
    const fits = (k) => way(set, spec, at(k), 0).H <= at(k) / ratio + 0.5;
    let lo = 0, hi = best ? best.k : WIDTHS;
    if (best && !fits(hi - 1 < 0 ? 0 : hi - 1)) continue;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (fits(mid)) hi = mid; else lo = mid + 1; }
    if (!best || lo < best.k) best = { k: lo, way };
  }
  const W = at(best.k);
  return { W, ...best.way(set, spec, W, W / ratio), H: W / ratio };
}

export async function compose(spec, state) {
  const pal = palette(spec.scheme), { model } = state, pick = spec.picked ? model.picks.find((q) => q.id === state.pick) ?? null : null;
  const set = typesetter(model, pick, spec.what === "working"), one = spec.what === "figure" ? view[spec.figure] : null;
  let page;
  const layOut = () => {
    if (!one) return fit(set, spec);
    const W = spec.base, H = W / (spec.ratio || 1.5), w = W - 2 * PAD.x, columns = [];
    let y = PAD.top - 12;
    if (spec.title) { const head = set.head(w); columns.push({ ...head, x: PAD.x, y }); y += head.h + 14; }
    if (spec.titles) y += LINE;
    return { W, H, columns, figs: [{ id: one.id, x: PAD.x, y, w, h: Math.max(60, H - y - PAD.bottom) }] };
  };
  // a font that hasn't been used before is only fetched now, and changes the widths
  page = layOut();
  for (let i = 0; i < 3 && document.fonts?.status === "loading"; i++) { await document.fonts.ready; set.reset(); page = layOut(); }
  const { W, H, columns, figs } = page, caches = {}, least = figs.length ? TICK : WORDS;

  // the part that is the same at every moment: the paper, the maths and the credit
  async function still(ctx) {
    if (!spec.transparent) { ctx.fillStyle = pal.page; ctx.fillRect(0, 0, W, H); }
    for (const c of columns) {
      const dim = pick && c.el.querySelector(".picked");
      await paintMath(ctx, c.el, c.x, c.y, { color: tintOf(pal, (node) => (dim && node.closest(".eq") && !node.closest(".pk-on") ? pal.dim : pal.ink)) });
      if (c.brace) { ctx.save(); ctx.translate(c.x, c.y); ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.5; ctx.stroke(new Path2D(c.brace)); ctx.restore(); }
    }
    ctx.font = `${TICK}px ${pal.text}`; ctx.fillStyle = pal.ink2; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`made by areeb · ${SITE}`, W - PAD.x, H - 14);
  }
  const options = { pick, cursor: spec.cursor, probe: !!one && spec.probe, key: spec.keys, panes: undefined, fit: state.fit };
  async function moving(ctx, now) {
    for (const f of figs) {
      const labels = labelCollector();
      ctx.save();
      ctx.translate(f.x, f.y);
      const g = { ctx, w: f.w, h: f.h, pal, math: labels.math, text: labels.text, clear: spec.transparent };
      view[f.id].paint(g, now, { ...options, panes: [{ x: 0, w: f.w, raised: !!one && spec.raised }] }, (caches[f.id] ??= {}));
      await labels.paint(ctx, pal, spec.transparent);
      ctx.restore();
    }
    if (!one) return;
    const put = (words, x, y, align) => { const el = mathElement(words, 16, false, true), b = el.getBoundingClientRect(); return paintMath(ctx, el, align === "right" ? x - b.width : x, y, { color: tintOf(pal, pal.ink) }); };
    if (spec.titles) await put([].concat(one.title(now)).join(" "), PAD.x, figs[0].y - LINE + 2);
    // which s and which t this is, where the figure itself doesn't say
    if (one.id === "sum" || one.id === "integrand") await put(`$s = ${texComplex(now.probe)},\\quad t = ${texTime(now.time.t, now.time.tMax)}\\text{ s}$`, PAD.x, H - 32);
  }

  let base = null;
  return {
    W, H, least, done: set.done,
    async draw(canvas, px, now) {
      const scale = px / W, py = Math.max(2, 2 * Math.round((H * scale) / 2)), size = (c) => { if (c.width !== px || c.height !== py) { c.width = px; c.height = py; } };
      const shown = { ...now, mode: "desk", page: one ? "integral" : "working", hover: null, held: null, first: false, big: null, crossed: false, rise: 1, error: null, raised: spec.raised };
      if (base?.width !== px || base.height !== py) {
        base = document.createElement("canvas");
        size(base);
        const ctx = base.getContext("2d");
        ctx.scale(scale, scale);
        await still(ctx);
      }
      size(canvas);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, py);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      await moving(ctx, shown);
      return canvas;
    },
  };
}
