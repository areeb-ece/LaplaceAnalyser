// The s-plane, flat: poles, zeros, and, on The integral, the half-plane where the
// integral converges and the point s. The only figure with a grid, because points are
// placed on it.
import { frameOf, axes, inside, hatch, segment, cross, ring, arrow, probeMark, number, tickText, numberWidth } from "../draw.js";
import { onPole, coordTex } from "../lib/reading.js";
import { hasPoles } from "./common.js";

/** The part of the plane to show first: every pole and zero, with room round them. */
export function homeWindow(model) {
  let lo = 0, hi = 0, im = 0;
  for (const { s } of [...(model.delayed ? model.allPoles : model.poles), ...model.zeros]) { lo = Math.min(lo, s.re); hi = Math.max(hi, s.re); im = Math.max(im, Math.abs(s.im)); }
  const cx = (lo + hi) / 2, far = (hi - lo) / 2;
  return { cx: far > 2 ? cx : 0, cy: 0, half: Math.max(2.4, 1.53 * im, im + 1), wide: Math.max(1.6, (far > 2 ? far : Math.max(hi, -lo)) * 1.25 + 0.5) };
}
export const planeBox = (state, w, h) => frameOf(w, h, state.win);

/** o: probe (show s and the region), pick, linked (the page's ruled lines join on), held (s is being dragged), first, crossed. */
export function paintPlane(g, state, o, cache) {
  const { ctx, pal } = g, { model, probe } = state, pick = o.pick?.p ? o.pick : null, b = planeBox(state, g.w, g.h);
  const ims = pick ? (pick.p.im ? [pick.p.im, -pick.p.im] : [0]) : [], hx = pick ? [pick.p.re] : [], hy = [...ims];
  if (o.held) { hx.push(probe.re); hy.push(probe.im); }
  const top = axes(g, b, { im: true, same: true, gx: 46, grid: true, hx, hy });
  const edge = b.X(model.roc), right = b.x + b.w, bottom = b.y + b.h, none = !hasPoles(model);
  inside(ctx, b, () => {
    if (o.probe || none) hatch(g, b, none ? -Infinity : edge);
    if (o.probe && !none) segment(ctx, edge, b.y, edge, bottom, pal.ink, o.crossed ? 3 : 1.6, [7, 4]);
    if (pick) {
      const x = b.X(pick.p.re);
      segment(ctx, x, b.Y(Math.max(...ims)), x, bottom, pal.ink);
      if (!o.linked) for (const v of ims) segment(ctx, b.x, b.Y(v), x, b.Y(v), pal.ink);
    }
    if (o.held) { segment(ctx, b.X(probe.re), b.Y(probe.im), b.X(probe.re), bottom, pal.probe); segment(ctx, b.x, b.Y(probe.im), b.X(probe.re), b.Y(probe.im), pal.probe); }
    for (const z of model.zeros) ring(g, b.X(z.s.re), b.Y(z.s.im), 6.5, pal.ink);
    for (const p of model.poles) {
      const on = pick && p.s.re === pick.p.re && Math.abs(p.s.im) === Math.abs(pick.p.im);
      cross(g, b.X(p.s.re), b.Y(p.s.im), on ? 8 : 6.5, on ? 3.4 : 2, pick && !on ? pal.ink2 : pal.ink);
    }
  });
  top();
  for (const q of [...model.zeros, ...model.poles]) if (q.mult > 1 && b.has(b.X(q.s.re), b.Y(q.s.im))) g.math(`\\times ${q.mult}`, b.X(q.s.re) + 11, b.Y(q.s.im) - 13, {});
  // the two sides, named; the side s is on is in ink
  const isIn = none || probe.re > model.roc;
  if (none) g.text("No poles: it converges everywhere", b.x + b.w / 2, bottom - 18, { align: "center", italic: true });
  else if (o.probe) {
    if (right - edge > 92 && edge > b.x - 60) g.text("converges", Math.max(edge, b.x) + 9, bottom - 16, { italic: true, color: isIn ? pal.ink : pal.ink2 });
    if (edge - b.x > 82 && edge < right + 60) g.text("diverges", Math.min(edge, right) - 9, bottom - 16, { italic: true, align: "right", color: isIn ? pal.ink2 : pal.ink });
  }
  // a delay factor e^(−sT) gives F(s) zeros without end, so none are drawn
  if (model.delayed) g.text("Zeros without end, not drawn", b.x + 10, b.y + 15, { color: pal.ink2, size: 14 });
  // what is picked, large on the plane's edges; s, in red, while it is dragged
  const edges = (re, list, size, color, show) => {
    if (b.X(re) > b.x - 2 && b.X(re) < right + 2) number(ctx, show(re), b.X(re), bottom + 18.5, { align: "center", size, color, halo: g.clear ? null : pal.page });
    for (const v of list) if (b.Y(v) > b.y - 2 && b.Y(v) < bottom + 2) number(ctx, show(v, true), b.x - 7, b.Y(v) + size / 3, { align: "right", size, color, halo: g.clear ? null : pal.page });
  };
  if (pick) edges(pick.p.re, ims, numberWidth(ctx, short(pick.p.im, true), 17) > 34 ? 13 : 17, pal.ink, short);
  if (o.held) edges(probe.re, [probe.im], numberWidth(ctx, fixed(probe.im, true), 15) > 34 ? 12 : 15, pal.probe, fixed);
  if (!o.probe) return;
  // the point s, or an arrow at the edge towards it
  const px = b.X(probe.re), py = b.Y(probe.im), ox = Math.min(right - 12, Math.max(b.x + 12, px)), oy = Math.min(bottom - 12, Math.max(b.y + 12, py));
  cache.lost = ox !== px || oy !== py;
  cache.at = [ox, oy];
  if (cache.lost) {
    const a = Math.atan2(py - oy, px - ox), left = ox > b.x + b.w / 2;
    arrow(g, ox - 14 * Math.cos(a), oy - 14 * Math.sin(a), ox + 8 * Math.cos(a), oy + 8 * Math.sin(a), pal.probe, 2.5);
    g.math("s", ox + (left ? -20 : 20), oy, { align: left ? "right" : "left", color: pal.probe, size: 18 });
  } else if (onPole(model, probe)) {
    ring(g, px, py, 14, pal.probe, 2.2);
    cross(g, px, py, 6.5, 2.6, pal.ink);
  } else probeMark(g, px, py, o.first ? 13 : 9);
  if (cache.lost || o.held) return;
  if (o.first) g.text("drag $s$", px + 21, py, { color: pal.probe, size: 18 });
  else { const left = px > right - 40 || (px < edge && edge - px < 36); g.math("s", px + (left ? -13 : 13), py - 15, { align: left ? "right" : "left", color: pal.probe, size: 18 }); }
}
const short = (v, im) => tickText(Number(v.toPrecision(4)), im);
const fixed = (v, im) => v.toFixed(2).replace("-", "−") + (im ? "i" : "");
export const planeTitle = () => "$s$-plane";
export { coordTex };
