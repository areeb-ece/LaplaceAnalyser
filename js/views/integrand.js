// The thing being integrated, f(t) e^(-st), as a curve in the complex plane: e^(-st)
// spins and shrinks (or grows) the real value f(t) as t advances. One arrow from 0 is its
// value now, with the way it came behind it and the way still to go dotted.
import { frameOf, axes, inside, polyline, ahead, arrow, edgeMark, hold } from "../draw.js";
import { convergence } from "../lib/integrate.js";
import { signalTex, single } from "../lib/tex.js";
import { hasImpulses } from "../lib/analyse.js";
import { probePath, indexAt } from "../probe.js";

export function paintIntegrand(g, state, o, cache) {
  const { ctx, pal } = g, { model, time, probe } = state, path = probePath(state), i = indexAt(path, time.t), end = indexAt(path, time.tMax);
  if (cache.path !== path || cache.fit !== o.fit) {
    if (cache.model !== model) { cache.model = model; cache.half = 0; }
    // where it grows, the frame fits the first fifth of the window
    const upTo = o.fit || convergence(model, probe) !== "diverges" ? end : Math.round(end / 5);
    let far = 0;
    for (let k = 0; k <= upTo; k++) { const r = Math.hypot(path.zr[k], path.zi[k]); if (r > far) far = r; }
    Object.assign(cache, { path, fit: o.fit, need: far * 1.08 });
    if (!o.fit) hold(cache, cache.need);
  }
  const b = frameOf(g.w, g.h, { half: (o.fit ? cache.need : cache.half) || 1 }), top = axes(g, b, { im: true, same: true, gx: Math.max(40, Math.min(84, g.h / 4.8)) });
  const px = (k) => [b.X(path.zr[k]), b.Y(path.zi[k])], run = (from, to) => { const out = [], skip = Math.max(1, Math.floor((to - from) / 4000)); for (let k = from; k < to; k += skip) out.push(px(k)); out.push(px(to)); return out; };
  const past = run(0, i), tip = px(i), out = !b.has(...tip);
  inside(ctx, b, () => {
    ahead(g, b, run(i, end));
    polyline(ctx, b, past, pal.integrand, 1.9);
    if (out) polyline(ctx, b, [[b.X(0), b.Y(0)], tip], pal.integrand, 2.6); else arrow(g, b.X(0), b.Y(0), ...tip, pal.integrand, 2.6, "solid", 11);
  });
  top();
  if (out) edgeMark(g, b, ...tip, pal.integrand, "off the page", past.length > 600 ? past.filter((_, k) => k % 6 === 0) : past);
  // an impulse has no point to plot: say it is there, and what it is
  if (hasImpulses(model)) {
    const imp = signalTex(model.signal.filter((x) => x.d !== undefined));
    g.text(`not drawn: $${single(imp) ? `${imp}\\,e^{-st}` : `\\left(${imp}\\right) e^{-st}`}$`, b.x + 10, b.y + b.h - 15, { size: 14, color: pal.ink2 });
  }
}
