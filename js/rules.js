// The signature: a brace under the picked term, and a thin ruled line from it to each of
// its poles, on to their dials, and down to where its curve begins. One SVG over the
// spread that ignores the pointer, measured from the page after layout, on scroll and on
// resize, in one animation frame.
import { h } from "./ui.js";
import { prose } from "./math.js";
import { boxOf } from "./views/steps.js";
import { noteOf } from "./lib/reading.js";
import { evalTerm } from "./lib/terms.js";
import { planeBox } from "./views/plane.js";
import { dialsOf } from "./views/arrows.js";
import { timeBox } from "./views/time.js";
import { numberWidth, tickText } from "./draw.js";

const NS = "http://www.w3.org/2000/svg";
const shape = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };

/** The brace under a box, as a path: M x y … with its point at m, and the y it hangs from. */
export function braceUnder(r) {
  const x1 = r.x0 - 2, x2 = Math.max(r.x1 + 2, r.x0 + 20), m = (x1 + x2) / 2, y = r.y1 + 3, a = Math.min(9, (x2 - x1) / 4);
  return { m, y, d: `M${x1} ${y}q0 7 ${a} 7H${m - a}q${a} 0 ${a} 8q0 -8 ${a} -8H${x2 - a}q${a} 0 ${a} -7` };
}

/** Boxes on one line that are nearly touching, as one box. KaTeX cuts a marked part at its equals signs. */
export function joined(boxes, gap) {
  const out = [];
  for (const r of boxes) {
    const near = out.at(-1);
    if (near && r.x0 - near.x1 < gap && r.x0 >= near.x0 - 1 && r.y0 < near.y1 && r.y1 > near.y0) { near.x1 = Math.max(near.x1, r.x1); near.y0 = Math.min(near.y0, r.y0); near.y1 = Math.max(near.y1, r.y1); } else out.push({ ...r });
  }
  return out;
}

/** The line of a step that gets the brace: the last with the picked term in it. Room is made under it. */
export const lineOf = (step) => [...step.querySelectorAll(".eq")].filter((e) => e.querySelector(".pk-on")).at(-1);

/** spread() → { main, steps, mode, figure(id) → its plot element or null, big } for the page now on show. */
export function createRules(store, spread) {
  const svg = shape("svg", { class: "rules", "aria-hidden": "true" }), note = h("div", { class: "note", hidden: true });
  const ctx = document.createElement("canvas").getContext("2d");
  let anchor = null, drawn = "", timer = 0;

  // The step that gets the brace: the one the term was picked in, otherwise the lowest
  // that is wholly on screen. It doesn't change as the page scrolls.
  function stepFor(q, main, steps, key) {
    const all = [...steps.querySelectorAll(".step")].filter((e) => e.querySelector(`.pk-${q.id}`) && !e.querySelector(".eqs[hidden]"));
    if (!all.length) return null;
    if (anchor?.key !== key || !all.includes(anchor.el)) {
      const from = all.find((e) => Number(e.dataset.i) === store.state.from);
      const seen = all.filter((e) => { const r = e.querySelector(".eqs").getBoundingClientRect(); return r.top > 80 && r.bottom + 44 < innerHeight; });
      anchor = { key, el: from ?? seen.at(-1) ?? all.at(-1) };
    }
    return anchor.el;
  }

  function draw() {
    const page = spread(), { state } = store;
    if (!page) { svg.remove(); note.remove(); return; }
    const { main, steps, mode } = page, q = state.model.picks.find((x) => x.id === (state.hover ?? state.pick));
    if (svg.parentNode !== main) main.append(note, svg);
    steps.classList.toggle("picked", !!q);
    const on = [];
    for (const el of steps.querySelectorAll(".pk")) { const mine = !!q && el.classList.contains(`pk-${q.id}`); el.classList.toggle("pk-on", mine); if (mine) on.push(el); }
    const step = q ? stepFor(q, main, steps, `${q.id}|${state.from}|${mode}|${innerHeight}`) : null, two = q && needsTwo(q, state, mode);
    const line = step && lineOf(step);
    for (const el of steps.querySelectorAll(".eq")) { el.classList.toggle("braced", el === line); el.classList.toggle("two", el === line && !!two); }
    const o = main.getBoundingClientRect(), at = (r) => r && { x0: r.x0 - o.left, x1: r.x1 - o.left, y0: r.y0 - o.top, y1: r.y1 - o.top }, out = [];
    // a dotted line under what can be picked
    let dots = "";
    if (!state.error) for (const line of steps.querySelectorAll(".eqs:not([hidden]) .eq")) for (const p of state.model.picks) {
      if (p === q) continue;
      for (const r of joined([...line.querySelectorAll(`.pk-${p.id}`)].map((el) => at(boxOf(el))).filter(Boolean), 14)) dots += `M${r.x0.toFixed(1)} ${(r.y1 + 1).toFixed(1)}H${r.x1.toFixed(1)}`;
    }
    if (dots) out.push(shape("path", { class: "dots", d: dots }));
    note.hidden = !step;
    if (step) brace(q, step, two, page, at, o, out, on);
    svg.replaceChildren(...out);
    // the lines are drawn from the brace outwards, once for each pick
    const key = step ? q.id + "|" + state.from : "";
    if (key !== drawn) {
      drawn = key;
      svg.classList.remove("fresh");
      if (key) { void svg.getBoundingClientRect(); svg.classList.add("fresh"); clearTimeout(timer); timer = setTimeout(() => svg.classList.remove("fresh"), 300); }
    }
  }

  function brace(q, step, two, { main, steps, mode, figure, big }, at, o, out, on) {
    // one brace if the term's parts are next to each other, and one each if not
    const mine = on.filter((el) => step.contains(el) && !el.closest("[hidden]"));
    const boxes = mine.map((el) => at(boxOf(el))).filter(Boolean), low = Math.max(...boxes.map((r) => r.y1));
    const last = joined(boxes, 34).filter((r) => r.y1 > low - 12);
    if (!last.length) { note.hidden = true; return; }
    const braces = last.map(braceUnder), { m, y } = braces.at(-1);
    out.push(shape("path", { class: "brace", d: braces.map((b) => b.d).join("") }));
    const [one, other] = noteOf(q);
    prose(note, one);
    if (two && other) { const line = prose(h("span"), other); delete note.dataset.prose; note.append(h("br"), line); }
    const wl = steps.offsetLeft, wr = wl + steps.offsetWidth;
    note.style.setProperty("max-width", `${wr - wl}px`);
    const wide = note.offsetWidth, left = Math.max(wl, Math.min(wr - wide, m - wide / 2));
    note.style.setProperty("left", `${left.toFixed(1)}px`);
    note.style.setProperty("top", `${(y + 17).toFixed(1)}px`);
    if (mode !== "desk" || big) return;
    // ── the lines, in the gutter and across to the figures ──
    const place = (id) => { const el = figure(id); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: el.clientWidth, h: el.clientHeight }; };
    const plane = place("plane"), arrows = place("arrows"), time = place("time");
    if (!plane || !time || !time.w) return;
    const G = plane.x - 30, ny = y + 28, sx = left + wide + 10, ys = [ny];
    let d = `M${sx.toFixed(1)} ${ny.toFixed(1)}H${G}`;
    const tb = timeBox(store.state, time.w, time.h), start = Math.min(...q.terms.map((x) => x.on ?? 0));
    const tx = time.x + tb.X(start), ty = time.y + Math.min(tb.y + tb.h, Math.max(tb.y, tb.Y(evalTerm(q, start + 1e-9))));
    if (q.p) {
      const pb = planeBox(store.state, plane.w, plane.h), dials = dialsOf(store.state, arrows.w, arrows.h).filter((p) => p.id === q.id);
      for (const dial of dials) {
        const px = plane.x + pb.X(dial.s.re), py = plane.y + pb.Y(dial.s.im);
        if (!pb.has(pb.X(dial.s.re), pb.Y(dial.s.im))) continue;
        ys.push(py);
        const label = numberWidth(ctx, tickText(Number(dial.s.im.toPrecision(4)), true), 17);
        d += `M${G} ${py.toFixed(1)}H${(plane.x + pb.x - label - 12).toFixed(1)}M${(plane.x + pb.x).toFixed(1)} ${py.toFixed(1)}H${(px - 11).toFixed(1)}`;
        // level to the dial, or with one bend where it isn't at its pole's height
        const dx = arrows.x + dial.x - dial.r, dy = arrows.y + dial.y, bend = plane.x + pb.x + pb.w + 14 + (dials.indexOf(dial) % 4) * 3;
        d += `M${(px + 11).toFixed(1)} ${py.toFixed(1)}` + (Math.abs(dy - py) < 1.5 ? `H${dx.toFixed(1)}` : `H${bend.toFixed(1)}V${dy.toFixed(1)}H${dx.toFixed(1)}`);
      }
    }
    ys.push(ty);
    d += `M${G} ${Math.min(...ys).toFixed(1)}V${Math.max(...ys).toFixed(1)}M${G} ${ty.toFixed(1)}H${(time.x + tb.x - 34).toFixed(1)}M${(time.x + tb.x).toFixed(1)} ${ty.toFixed(1)}H${tx.toFixed(1)}`;
    out.push(shape("path", { class: "line", pathLength: 1, d }), shape("circle", { class: "end", cx: tx.toFixed(1), cy: ty.toFixed(1), r: 3 }));
  }

  let queued = 0;
  const later = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
  addEventListener("scroll", () => { if (svg.isConnected) later(); }, { passive: true });
  addEventListener("resize", later);
  return { draw, later };
}
// What each number does is written on the curve; under the brace only when no curve in
// view can say it.
const needsTwo = (q, state, mode) => q.p && (!q.p.im || (mode === "phone" && state.figure !== "time"));
