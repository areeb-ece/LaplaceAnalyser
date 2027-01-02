// The five figures as they stand on the page: what each is called, what it says to a
// screen reader, its tools, and what the pointer and the keyboard do in it. The drawing is
// in views/, which knows none of this.
import { paintPlane, planeBox, planeTitle, homeWindow } from "./views/plane.js";
import { paintArrows, dialsOf } from "./views/arrows.js";
import { paintTime, timeBox } from "./views/time.js";
import { paintIntegral } from "./views/integral.js";
import { paintIntegrand } from "./views/integrand.js";
import { valueAt, zeroOf } from "./views/common.js";
import { evalTransformAt } from "./lib/analyse.js";
import { evalTerm } from "./lib/terms.js";
import { verdict, spoken, aloud, onPole } from "./lib/reading.js";
import { texNum, texComplex, texTime } from "./lib/tex.js";
import { probePath, indexAt } from "./probe.js";
import { tint } from "./math.js";

export const pickOf = (state) => state.model.picks.find((q) => q.id === (state.hover ?? state.pick)) ?? null;
/** A complex value as it is printed everywhere: three decimals, or powers of ten once it is huge. */
export const valueTex = (z) => (Math.hypot(z.re, z.im) < 1e4 ? texComplex(z, 3) : `${texNum(z.re, 3)} ${z.im < 0 ? "-" : "+"} ${texNum(Math.abs(z.im), 3)}i`);
const S = tint("probe", "s");
export const verdictAt = (state) => { const path = probePath(state); return verdict(state.model, state.probe, { re: path.ir[path.n], im: path.ii[path.n] }); };
export const secondsTex = (time) => `${texTime(time.t, time.tMax)}`;
const position = (canvas, e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const MOUSE = 14, FINGER = 34; // how near the point s a press takes hold of it

// The steps s moves in: hundredths in a window of a few units, and in proportion for a
// circuit whose poles are at 10^5.
export const stepOf = (win) => 10 ** Math.round(Math.log10(win.half / 500));
export const snap = (x, step) => { const v = Math.round(x / step) * step; return Number(v.toFixed(Math.max(0, Math.min(15, -Math.floor(Math.log10(step) + 1e-9))))); };

/** The id of the term whose pole is within r pixels of (x, y), or null. */
function poleAt(state, size, x, y, r) {
  const b = planeBox(state, size.w, size.h);
  let best = null, d = r;
  for (const q of state.model.picks) if (q.p) for (const im of [q.p.im, -q.p.im]) { const far = Math.hypot(b.X(q.p.re) - x, b.Y(im) - y); if (far < d) { d = far; best = q.id; } }
  return best;
}

export const plane = {
  id: "plane", paint: paintPlane, role: "application", title: planeTitle,
  needs: ["probe", "win", "pick", "hover", "held", "page", "first"],
  hidden: (s) => s.raised && s.page === "integral",
  options: (s) => ({ probe: s.page === "integral", pick: pickOf(s), linked: s.page === "working" && s.mode === "desk" && !s.big, held: s.held === "s", first: s.first && !s.touched, crossed: s.crossed }),
  describe(s) {
    const q = pickOf(s), picked = q ? ` Picked: ${spoken(q)}.` : "", keys = "Square brackets step through the poles.";
    if (s.page === "working") return `The poles and zeros on the s-plane.${picked} ${keys}`;
    return `The s-plane. s is ${aloud(texComplex(s.probe, 2))}. ${verdictAt(s)}.${picked} Arrow keys move s. ${keys}`;
  },
  tools: [{ icon: "fit", label: () => "Fit", show: (s, c) => (s.page === "integral" && c.lost) || s.moved, run: null }],
  wire(fig, store, actions) {
    const { canvas, size, cache } = fig, { state } = store;
    fig.el.querySelector('[data-tool="fit"]').addEventListener("click", () => actions.fitPlane());
    canvas.setAttribute("aria-roledescription", "plane");
    const box = () => planeBox(state, size.w, size.h), drives = () => state.page === "integral", off = (p) => (drives() && cache.at ? Math.hypot(p[0] - cache.at[0], p[1] - cache.at[1]) : Infinity);
    const put = (x, y) => { const b = box(), step = stepOf(state.win); actions.setProbe(snap(b.iX(x), step), snap(b.iY(y), step)); };
    let drag = null;
    const fingers = new Map();
    const zoom = (k, x, y) => {
      const b = box(), { win } = state, half = Math.min(1e7, Math.max(1e-3, win.half * k)), r = half / win.half, px = x == null ? win.cx : b.iX(x), py = y == null ? win.cy : b.iY(y);
      actions.setWindow({ cx: px + (win.cx - px) * r, cy: py + (win.cy - py) * r, half, wide: win.wide * r });
    };
    fig.zoom = zoom;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button || plane.hidden(state)) return;
      const p = position(canvas, e), touch = e.pointerType === "touch";
      if (touch) {
        fingers.set(e.pointerId, p);
        if (fingers.size === 2) { const [a, b] = [...fingers.values()]; drag = { kind: "pinch", far: Math.hypot(a[0] - b[0], a[1] - b[1]) }; if (state.held) actions.hold(null); return; }
      }
      const near = off(p);
      if (near <= (touch ? FINGER : MOUSE)) drag = { kind: "s", dx: cache.at[0] - p[0], dy: cache.at[1] - p[1] };
      else drag = { kind: touch ? "tap" : "pan", p, win: state.win, moved: false, pole: poleAt(state, size, ...p, touch ? 24 : 15) };
      canvas.toggleAttribute("data-held", true);
      if (drag.kind === "tap") return; // a swipe scrolls the page
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
      if (drag.kind === "s") actions.hold("s");
    });
    // only a finger that lands on the point holds it: everywhere else the page scrolls
    canvas.addEventListener("touchstart", (e) => { if (drag?.kind === "s" || drag?.kind === "pinch") e.preventDefault(); }, { passive: false });
    canvas.addEventListener("pointermove", (e) => {
      if (plane.hidden(state)) return;
      const p = position(canvas, e);
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, p);
      if (!drag) {
        if (e.pointerType === "touch") return;
        const pole = poleAt(state, size, ...p, 15), hold = off(p) <= MOUSE;
        canvas.dataset.over = hold ? "s" : pole ? "pole" : "";
        actions.hover(hold ? null : pole);
      } else if (drag.kind === "s") put(p[0] + drag.dx, p[1] + drag.dy);
      else if (drag.kind === "pinch" && fingers.size === 2) { const [a, b] = [...fingers.values()], far = Math.hypot(a[0] - b[0], a[1] - b[1]); if (far > 8) { zoom(drag.far / far, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); drag.far = far; } }
      else if (drag.kind === "pan") {
        if (!drag.moved && Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) < 4) return;
        drag.moved = true;
        const { k } = box();
        actions.setWindow({ ...drag.win, cx: drag.win.cx - (p[0] - drag.p[0]) / k, cy: drag.win.cy + (p[1] - drag.p[1]) / k });
      } else if (drag.kind === "tap" && Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) > 10) drag.moved = true;
    });
    const end = (e) => {
      fingers.delete(e.pointerId);
      if (!drag) return;
      const was = drag, done = e.type === "pointerup";
      if (was.kind === "pinch" && fingers.size) return;
      drag = null;
      canvas.toggleAttribute("data-held", false);
      if (was.kind === "s") actions.hold(null);
      if (!done || was.moved || (was.kind !== "pan" && was.kind !== "tap")) return;
      if (was.pole) actions.pick(was.pole);
      else if (drives()) put(...was.p);
      else actions.pick(null);
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("pointerleave", (e) => { if (!drag && e.pointerType !== "touch") actions.hover(null); });
    canvas.addEventListener("wheel", (e) => {
      // a plain wheel scrolls a page that scrolls, and zooms one that doesn't
      if (plane.hidden(state) || (!e.ctrlKey && document.documentElement.scrollHeight > innerHeight + 1)) return;
      e.preventDefault();
      zoom(Math.exp(e.ctrlKey ? Math.max(-0.3, Math.min(0.3, e.deltaY * 0.01)) : Math.sign(e.deltaY) * 0.12), ...position(canvas, e));
    }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      canvas.toggleAttribute("data-held", false);
      if (e.ctrlKey || e.metaKey || plane.hidden(state)) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], unit = stepOf(state.win), step = e.shiftKey ? 100 * unit : e.altKey ? unit : 10 * unit;
      if (d && drives()) actions.setProbe(snap(state.probe.re + d[0] * step, unit / 100), snap(state.probe.im + d[1] * step, unit / 100));
      else if (e.key === "+" || e.key === "=") zoom(1 / 1.25);
      else if (e.key === "-" || e.key === "_") zoom(1.25);
      else if (e.key === "0") actions.fitPlane();
      else return;
      e.preventDefault();
    });
  },
};

export const arrows = {
  id: "arrows", paint: paintArrows, title: () => "One arrow per pole",
  needs: ["time", "win", "pick", "hover"],
  options: (s) => ({ pick: pickOf(s) }),
  describe(s) { const n = (s.model.delayed ? s.model.allPoles : s.model.poles).length; return n ? `${n} rotating arrow${n > 1 ? "s" : ""}, one for each pole. Their sum is ${aloud(texNum(valueAt(s), 4))}.` : "No poles, so no arrows."; },
  wire(fig, store, actions) {
    const { canvas, size } = fig, at = (e) => { const [x, y] = position(canvas, e); return dialsOf(store.state, size.w, size.h).find((d) => Math.hypot(x - d.x, y - d.y) <= d.r + 4)?.id ?? null; };
    canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const id = at(e); canvas.dataset.over = id ? "pole" : ""; actions.hover(id); });
    canvas.addEventListener("pointerleave", () => actions.hover(null));
    canvas.addEventListener("click", (e) => { const id = at(e); if (id) actions.pick(id); });
  },
};

export const time = {
  id: "time", paint: paintTime, role: "slider", title: (s) => `$${s.model.sig}(t)$`,
  needs: ["time", "pick", "hover"],
  options: (s) => ({ cursor: true, pick: pickOf(s) }),
  describe: () => "Time",
  after(canvas, s) {
    const { t, tMax } = s.time;
    for (const [k, v] of Object.entries({ valuemin: 0, valuemax: tMax, valuenow: Number(t.toPrecision(4)), valuetext: `${aloud(texTime(t, tMax))} seconds, ${s.model.sig} is ${aloud(texNum(valueAt(s), 4, zeroOf(1)))}` })) canvas.setAttribute("aria-" + k, v);
  },
  tools: [
    { icon: "less", label: () => "Half the time", later: true, run: null },
    { icon: "twice", label: () => "Twice the time", later: true, run: null },
  ],
  wire(fig, store, actions) {
    const { canvas, size } = fig, { state } = store, box = () => timeBox(state, size.w, size.h, fig.cache);
    fig.el.querySelector('[data-tool="less"]').addEventListener("click", () => actions.zoomTime(0.5));
    fig.el.querySelector('[data-tool="twice"]').addEventListener("click", () => actions.zoomTime(2));
    const curveAt = (x, y) => {
      const b = box(), t = b.iX(x);
      if (t < 0 || t > state.time.tMax) return null;
      let best = null, d = 12;
      for (const q of state.model.picks) { const far = Math.abs(b.Y(evalTerm(q, t)) - y); if (far < d) { d = far; best = q.id; } }
      return best;
    };
    let drag = null;
    const scrub = (x) => actions.setTime(Math.min(state.time.tMax, Math.max(0, box().iX(x))));
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const p = position(canvas, e), b = box();
      drag = { x: p[0], y: p[1], on: p[0] >= b.x - 4 ? curveAt(...p) : null, touch: e.pointerType === "touch", live: false };
      canvas.toggleAttribute("data-held", true);
      canvas.focus({ preventScroll: true });
      if (drag.touch) return; // a swipe up or down scrolls the page; one across scrubs
      canvas.setPointerCapture(e.pointerId);
      if (!drag.on) { drag.live = true; scrub(p[0]); }
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = position(canvas, e);
      if (!drag) { if (e.pointerType !== "touch") { const id = state.model.picks.length > 1 ? curveAt(...p) : null; canvas.dataset.over = id ? "pole" : ""; actions.hover(id); } return; }
      if (!drag.live && Math.abs(p[0] - drag.x) > 3) { drag.live = true; drag.on = null; if (drag.touch) canvas.setPointerCapture(e.pointerId); }
      if (drag.live) scrub(p[0]);
    });
    const end = (e) => {
      const was = drag;
      drag = null;
      canvas.toggleAttribute("data-held", false);
      if (!was || e.type !== "pointerup" || was.live) return;
      if (was.on) actions.pick(was.on); else scrub(was.x);
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("pointerleave", (e) => { if (!drag && e.pointerType !== "touch") actions.hover(null); });
    canvas.addEventListener("keydown", (e) => {
      canvas.toggleAttribute("data-held", false);
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { t, tMax } = state.time, step = tMax / (e.shiftKey ? 10 : 100);
      const next = { ArrowLeft: t - step, ArrowDown: t - step, ArrowRight: t + step, ArrowUp: t + step, Home: 0, End: tMax }[e.key];
      if (next == null) return;
      actions.setTime(Math.min(tMax, Math.max(0, next)));
      e.preventDefault();
    });
  },
};

export const sum = {
  id: "sum", paint: paintIntegral,
  needs: ["probe", "time", "fit"],
  title(s) {
    const path = probePath(s), i = indexAt(path, s.time.t), total = `Integral so far $= ${tint("running", valueTex({ re: path.ir[i], im: path.ii[i] }))}$`;
    if (s.mode !== "phone") return total;
    const F = `${s.model.cap}(${S})`;
    return [total, onPole(s.model, s.probe) ? `$${F}$ blows up` : `$${F} = ${tint("exact", valueTex(evalTransformAt(s.model, s.probe)))}$`];
  },
  options: (s) => ({ fit: s.fit }),
  describe: (s) => `The integral so far, as a chain of arrows, at ${aloud(texTime(s.time.t, s.time.tMax))} seconds. ${verdictAt(s)}.`,
  tools: [{ icon: "fit", label: (s) => (s.fit ? "Hold the scale" : "Fit the whole path"), show: (s, c) => s.fit || c.spill, pressed: (s) => s.fit, run: null }],
  wire(fig, store, actions) { fig.el.querySelector('[data-tool="fit"]').addEventListener("click", () => actions.fitPath()); },
};

export const integrand = {
  id: "integrand", paint: paintIntegrand,
  needs: ["probe", "time", "fit"],
  title(s) { const path = probePath(s), i = indexAt(path, s.time.t); return `Integrand $${s.model.sig}(t)\\,e^{-${S}t} = ${tint("integrand", valueTex({ re: path.zr[i], im: path.zi[i] }))}$`; },
  options: (s) => ({ fit: s.fit }),
  describe: () => "The path of the integrand in the complex plane.",
};
export const FIGURES = [plane, arrows, time, sum, integrand];
export { homeWindow };
