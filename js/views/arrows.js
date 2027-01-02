// The signal taken apart: each pole p gives one arrow, its residue times e^(pt), turning
// at the pole's imaginary part and shrinking or growing at its real part. Down the left,
// a dial for each e^(pt), at the height of its pole in the s-plane, so a line from pole to
// dial is level. On the right the arrows laid tip to tail: conjugates cancel each other's
// imaginary parts, so their sum stays on the real axis, and from its tip the signal is
// drawn downwards, newest at the top, like a chart recorder.
import { frameOf, arrow, dot, inside, polyline, segment, stepFor, ticks, tickText, number } from "../draw.js";
import { texNum, signalTex } from "../lib/tex.js";
import { hasImpulses } from "../lib/analyse.js";
import { evalTerm, pickAt } from "../lib/terms.js";
import { planeBox } from "./plane.js";
import { hasPoles } from "./common.js";

const SPAN = 0.35; // how much of the window the recorder's paper holds
const HEAD = { above: "solid", below: "open", onAxis: "bar" };

// One entry per pole. With delays, every pole of every piece: a pole that cancels in F(s)
// as a whole still turns while its pieces are on.
const polesOf = (model) => (model.delayed ? model.allPoles : model.poles).map((p) => ({ ...p, role: p.s.im > 0 ? "above" : p.s.im < 0 ? "below" : "onAxis", id: pickAt(model, p.s)?.id }));

// The arrow of one pole at time t: (A₁ + A₂ t + A₃ t²/2 + …) e^(pt), or with delays, the
// same from each piece that has switched on, in t − T.
function arrowAt(p, t) {
  let x = 0, y = 0;
  for (const part of p.parts ?? [{ T: 0, res: p.res }]) {
    const tau = t - part.T;
    if (tau < 0) continue;
    let ar = 0, ai = 0, k = 1;
    for (let j = 0; j < part.res.length; j++) { ar += part.res[j].re * k; ai += part.res[j].im * k; k *= tau / (j + 1); }
    const m = Math.exp(p.s.re * tau), c = m * Math.cos(p.s.im * tau), s = m * Math.sin(p.s.im * tau);
    x += ar * c - ai * s; y += ar * s + ai * c;
  }
  return [x, y];
}

/**
 * Where each dial goes: [{ id, s, role, x, y, at, r }], at being its pole's own height.
 * Dials stand at their poles' heights where there's room, shrinking to a radius of 16; if
 * that isn't enough they are listed by height, in two columns when one is too short.
 */
export function dialsOf(state, w, h) {
  const list = polesOf(state.model).sort((p, q) => q.s.im - p.s.im || q.s.re - p.s.re), n = list.length;
  if (!n) return [];
  const b = planeBox(state, w, h), y = list.map((p) => b.Y(p.s.im)), lo = b.y, hi = b.y + b.h;
  const gap = Math.min(...y.slice(1).map((v, i) => v - y[i]), 200), fits = (r) => y.every((v) => v - r >= lo - 8 && v + r <= hi + 8);
  let r = Math.min(40, gap / 2 - 7, w * 0.13);
  if (r >= 16 && fits(Math.min(r, 24))) return list.map((p, i) => ({ ...p, x: r + 2, y: y[i], at: y[i], r }));
  const cols = (hi - lo) / n < 42 ? 2 : 1, rows = Math.ceil(n / cols), pitch = (hi - lo) / rows;
  r = Math.max(8, Math.min(40, pitch / 2 - 5, (w * 0.13) / (cols > 1 ? 1.3 : 1)));
  // as near to its pole's height as its neighbours allow
  const place = Array.from({ length: rows }, (_, i) => Math.min(hi - r, Math.max(lo + r, y[Math.min(n - 1, i * cols)])));
  for (let i = 1; i < rows; i++) place[i] = Math.max(place[i], place[i - 1] + 2 * r + 8);
  for (let i = rows - 1; i >= 0; i--) place[i] = Math.min(place[i], i === rows - 1 ? hi - r : place[i + 1] - 2 * r - 8);
  return list.map((p, i) => ({ ...p, x: r + 2 + (i % cols) * (2 * r + 8), y: place[Math.floor(i / cols)], at: y[i], r }));
}

// The chain of arrows: real poles first, then pairs; the picked term last, so that it
// ends at the tip. reach is how far it gets over the whole window.
function build(state, cache) {
  const { model, time } = state;
  if (cache.model === model && cache.tMax === time.tMax) return cache;
  const chain = polesOf(model).sort((p, q) => (p.s.im !== 0) - (q.s.im !== 0));
  let x0 = 0, x1 = 0, up = 1e-300;
  for (let i = 0; i <= 400; i++) {
    let x = 0, y = 0;
    for (const p of chain) { const v = arrowAt(p, (time.tMax * i) / 400); x += v[0]; y += v[1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); up = Math.max(up, Math.abs(y)); }
  }
  if (x1 - x0 < 1e-300) x1 = x0 + 1;
  return Object.assign(cache, { model, tMax: time.tMax, chain, x0, x1, up });
}
const sumAt = (chain, t) => chain.reduce((x, p) => x + arrowAt(p, t)[0], 0);

export function paintArrows(g, state, o, cache) {
  const { ctx, w, h, pal } = g, { model, time } = state, t = time.t, pick = o.pick?.p ? o.pick : null;
  if (!hasPoles(model)) { g.text("No poles, so no arrows", w / 2, h / 2, { align: "center", color: pal.ink2 }); return; }
  const c = build(state, cache), colour = (p) => (pick && p.id !== pick.id ? pal.ink3 : pal[p.role]);
  // ── the dials ──
  const dials = dialsOf(state, w, h);
  for (const p of dials) {
    const on = pick && p.id === pick.id, { x, y, r } = p;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = pal.plate; ctx.fill();
    ctx.strokeStyle = on ? pal.ink : pal.ink3; ctx.lineWidth = on ? 1.8 : 1; ctx.stroke();
    segment(ctx, x - r, y, x + r, y, pal.hair, 0.8);
    segment(ctx, x, y - r, x, y + r, pal.hair, 0.8);
    // e^(pt) itself. One that grows is drawn against its size now, so its tip stays on the rim
    const size = Math.max(1, Math.exp(Math.min(700, p.s.re * t))), from = Math.max(0, t - (p.s.im && Math.abs(p.s.re) < 1e-9 ? (2 * Math.PI) / Math.abs(p.s.im) : Infinity));
    const tip = (tau) => { const m = (Math.exp(Math.min(700, p.s.re * tau)) / size) * r * 0.92; return [x + m * Math.cos(p.s.im * tau), y - m * Math.sin(p.s.im * tau)]; };
    const turns = (Math.abs(p.s.im) * (t - from)) / (2 * Math.PI), N = Math.min(3000, 90 + Math.ceil(turns * 40));
    if (p.s.re || p.s.im) { ctx.globalAlpha = 0.75; polyline(ctx, { x: 0, y: 0, w, h }, Array.from({ length: N + 1 }, (_, i) => tip(from + ((t - from) * i) / N)), colour(p), 1); ctx.globalAlpha = 1; }
    arrow(g, x, y, ...tip(t), colour(p), 2.2, HEAD[p.role], Math.min(10, r * 0.3 + 2));
  }
  // ── the sum ──
  const left = Math.max(...dials.map((p) => p.x + p.r)) + 24, pad = 0.13 * (c.x1 - c.x0), b = frameOf(w, h, { x: [c.x0 - pad, c.x1 + pad], y: [0, 1], m: { l: left } });
  const room = b.h * 0.34, k = Math.min(b.w / (b.x1 - b.x0), room / (c.up * 1.15)), mid = (b.x0 + b.x1) / 2;
  b.X = (v) => b.x + b.w / 2 + (v - mid) * k;
  const y0 = b.y + b.h * 0.36, lo = mid - b.w / 2 / k, hi = mid + b.w / 2 / k, xs = ticks(lo, hi, stepFor(hi - lo, b.w, 90));
  const signal = pick && model.picks.length > 1 ? pal.ink3 : pal.signal;
  let x = 0, y = 0, from = null;
  ctx.fillStyle = pal.plate;
  if (!g.clear) ctx.fillRect(b.x, b.y, b.w, b.h);
  inside(ctx, b, () => {
    if (b.X(0) > b.x) segment(ctx, b.X(0), b.y, b.X(0), b.y + b.h, pal.ink3);
    segment(ctx, b.x, y0, b.x + b.w, y0, pal.ink3);
    const paper = b.y + b.h - y0 - 4, span = time.tMax * SPAN, past = Math.min(t, span);
    polyline(ctx, b, Array.from({ length: 401 }, (_, i) => { const q = (past * i) / 400; return [b.X(sumAt(c.chain, t - q)), y0 + (q / span) * paper]; }), signal, 1.7);
    const order = pick ? [...c.chain.filter((p) => p.id !== pick.id), ...c.chain.filter((p) => p.id === pick.id)] : c.chain;
    for (const p of order) {
      const v = arrowAt(p, t);
      if (pick && p.id === pick.id && from === null) from = x;
      arrow(g, b.X(x), y0 - y * k, b.X(x + v[0]), y0 - (y + v[1]) * k, colour(p), 2.6, HEAD[p.role], 11);
      x += v[0]; y += v[1];
    }
    if (pick) {
      // the one real number the picked arrows add up to
      const yb = y0 + Math.max(20, Math.min(c.up * k * 0.9, 36));
      segment(ctx, b.X(from), y0, b.X(from), yb + 5, pal.ink);
      segment(ctx, b.X(x), y0, b.X(x), yb + 5, pal.ink);
      segment(ctx, b.X(from), yb, b.X(x), yb, pal.ink, 3);
      g.math(texNum(evalTerm(pick, t), 3), Math.min(b.x + b.w - 44, Math.max(b.x + 44, b.X((from + x) / 2))), yb + 15, { align: "center" });
    }
    dot(g, b.X(x), y0, pal.signal);
  });
  const tip = Math.min(b.x + b.w - 30, Math.max(b.x + 30, b.X(x)));
  if (!pick || model.picks.length > 1) {
    segment(ctx, tip, b.y + 26, b.X(x), y0 - 8, pal.ink3);
    g.math(`${model.sig}(t)`, tip, b.y + 14, { align: "center", color: pick ? pal.ink2 : pal.ink });
  }
  for (const v of xs) { const px = b.X(v); segment(ctx, px, b.y + b.h, px, b.y + b.h - 5, pal.ink); number(ctx, tickText(v), px, b.y + b.h + 18, { align: "center", color: pal.ink2 }); }
  ctx.strokeStyle = pal.ink; ctx.lineWidth = 1; ctx.setLineDash(pal.stale ? [5, 4] : []);
  ctx.strokeRect(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5, Math.round(b.w), Math.round(b.h)); ctx.setLineDash([]);
  // impulses have no pole and no arrow
  if (hasImpulses(model)) g.text(`plus the impulses, $${signalTex(model.signal.filter((q) => q.d !== undefined))}$`, b.x + 10, b.y + b.h - 15, { size: 14, color: pal.ink2 });
}
