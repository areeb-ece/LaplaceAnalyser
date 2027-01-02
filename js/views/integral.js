// The Laplace integral as a sum of arrows: each slice of time adds a small one,
// f(t) e^(-st) Δt, tip to tail. Where the integral converges they spiral in on F(s);
// where it doesn't, they wander off the page, though the closed form for F(s) still has a
// value there. Impulses come all at once, as one arrow: the first, or a long one in the
// chain at its time.
import { frameOf, axes, inside, polyline, segment, ahead, arrow, diamond, edgeMark, hold } from "../draw.js";
import { evalTransformAt, impulseAt } from "../lib/analyse.js";
import { convergence } from "../lib/integrate.js";
import { onPole } from "../lib/reading.js";
import { impTex, texNum } from "../lib/tex.js";
import { probePath, indexAt } from "../probe.js";

const PIECES = 40; // never fewer than this over the window
const TURN = 0.34; // and never so few that one piece turns by more than this (20°)

/** The path of the integral at the time t (between samples, on the line joining them). */
function at(path, t) {
  const q = Math.min(path.n, Math.max(0, t / path.dt)), i = Math.min(path.n - 1, Math.floor(q)), k = q - i;
  return [path.ir[i] + (path.ir[i + 1] - path.ir[i]) * k, path.ii[i] + (path.ii[i + 1] - path.ii[i]) * k];
}
/** How long one piece of the chain lasts. */
export function pieceOf(model, s, tMax) {
  const turn = Math.max(0.3, ...model.terms.map((x) => Math.abs(x.lam.im - s.im)), ...model.terms.map((x) => Math.abs(x.lam.im + s.im)));
  return Math.min(tMax / PIECES, TURN / turn);
}

// How much the frame has to hold: F(s) with a little room where the integral gets there,
// and enough to see it leave where it doesn't.
function needOf(state, path, fit) {
  const { model, probe, time } = state, end = indexAt(path, time.tMax);
  let far = 0;
  for (let i = 0; i <= end; i++) { const r = Math.hypot(path.ir[i], path.ii[i]); if (r > far) far = r; }
  if (fit) return far * 1.06;
  const F = evalTransformAt(model, probe), size = Math.hypot(F.re, F.im), lands = convergence(model, probe) === "converges";
  if (!Number.isFinite(size) || onPole(model, probe)) return Math.hypot(...at(path, time.tMax * 0.35)) * 1.2;
  const target = Math.max(size, 0.2 * (lands ? far : 0)); // a zero of F(s) still needs a frame
  if (!lands) return target * 1.9 || far;
  return Math.max(target * 1.13, Math.min(target * 1.9, far * 1.06));
}

/** o.fit: show the whole path instead of holding the scale. */
export function paintIntegral(g, state, o, cache) {
  const { ctx, pal } = g, { model, time, probe } = state, path = probePath(state), { t, tMax } = time;
  if (cache.path !== path || cache.fit !== o.fit) {
    if (cache.model !== model) { cache.model = model; cache.half = 0; }
    Object.assign(cache, { path, fit: o.fit, need: needOf(state, path, o.fit) });
    if (!o.fit) hold(cache, cache.need);
  }
  const half = (o.fit ? cache.need : cache.half) || 1, b = frameOf(g.w, g.h, { half }), gap = Math.max(40, Math.min(84, g.h / 4.8));
  const top = axes(g, b, { im: true, same: true, gx: gap }), P = (q) => { const z = at(path, q); return [b.X(z[0]), b.Y(z[1])]; };
  const F = evalTransformAt(model, probe), pole = onPole(model, probe) || !Number.isFinite(F.re + F.im), lands = convergence(model, probe) === "converges";
  const i = indexAt(path, t), tip = P(t), O = [b.X(0), b.Y(0)], out = !b.has(...tip), px = (k) => [b.X(path.ir[k]), b.Y(path.ii[k])];
  const piece = pieceOf(model, probe, tMax), K = Math.floor(t / piece + 1e-6), pts = [];
  for (let k = 0; k <= K; k++) pts.push(P(k * piece));
  if (t - K * piece > 1e-6 * tMax) pts.push(tip);
  const end = indexAt(path, tMax), skip = Math.max(1, Math.floor((end - i) / 4000)), rest = [tip];
  for (let k = i + 1; k < end; k += skip) rest.push(px(k));
  if (end > i) rest.push(px(end));
  const kicks = model.kicks.filter((k) => k.T <= t);
  inside(ctx, b, () => {
    ahead(g, b, rest);
    if (model.kicks.some((k) => k.T === 0)) arrow(g, ...O, ...pts[0], pal.running, 2.5, "solid", 10);
    let run = 0;
    for (let k = 1; k < pts.length; k++) {
      const p = pts[k - 1], q = pts[k], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      run += L;
      if (run > 13 && L < 4 * b.w) { arrow(g, ...p, ...q, pal.running, 1.7, "solid", 8); run = 0; } else if (L >= 4 * b.w) polyline(ctx, b, [p, q], pal.running, 1.7); else segment(ctx, ...p, ...q, pal.running, 1.7);
    }
    if (out) polyline(ctx, b, [O, tip], pal.running, 3.4); else arrow(g, ...O, ...tip, pal.running, 3.4, "solid", 14);
    // the integrand now: the direction the sum moves next
    const z = [path.zr[i], path.zi[i]], L = Math.hypot(...z), long = Math.min(46, 60 * Math.sqrt((L * tMax) / 20 / half));
    if (!out && long > 7) arrow(g, ...tip, tip[0] + (z[0] / L) * long, tip[1] - (z[1] / L) * long, pal.integrand, 2.2, "solid", 9);
  });
  top();
  if (!pole) {
    const x = b.X(F.re), y = b.Y(F.im);
    if (b.has(x, y)) {
      diamond(g, x, y, 8, !lands);
      const right = x < b.x + b.w - 60, up = tip[1] > y - 4;
      g.math(`${model.cap}(s)`, x + (right ? 13 : -13), y + (up ? -14 : 15), { align: right ? "left" : "right", size: 16, color: pal.exact });
    }
  }
  // what each impulse added, named beside its own arrow
  for (const k of kicks) {
    const a = k.T ? P(k.T) : [b.X(path.kick.re), b.Y(path.kick.im)], v = k.T ? impulseAt(k, probe) : path.kick, x = a[0] - (v.re * b.k) / 2, y = a[1] + (v.im * b.k) / 2;
    if (b.has(x, y) && Math.hypot(v.re, v.im) * b.k > 24) g.math(impTex(k.imp, k.T), x + 8, y + (tip[1] > y ? -12 : 12), { color: pal.running }); // on the side the sum isn't
  }
  if (out) {
    let left = 0;
    while (left < i && b.has(...px(left))) left++;
    edgeMark(g, b, ...tip, pal.running, `left the page at $t = ${texNum(path.t[left], 2)}$`, pts.length > 600 ? pts.filter((_, k) => k % 4 === 0) : pts);
  }
  cache.spill = !!o.fit || [...pts, ...rest].some((p) => !b.has(...p));
}
