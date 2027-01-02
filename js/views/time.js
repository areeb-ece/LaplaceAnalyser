// f(t) or y(t) against time. Its own axis is the time slider, so it has two axes and no
// grid: the value now is written at the dot. Impulses are arrows standing on the axis,
// with their weight beside the head (an impulse has no height to plot, only an area).
// Where a piece switches on, the curve jumps at that instant. With a term picked, the
// term's own curve, its envelope, and the length of one turn.
import { frameOf, axes, inside, polyline, segment, dot, arrow, wordsWidth, numberWidth, leastCovering } from "../draw.js";
import { evalSignal } from "../lib/analyse.js";
import { evalTerm, envelope } from "../lib/terms.js";
import { fadeOf, turnOf, coordTex } from "../lib/reading.js";
import { texNum, impTex } from "../lib/tex.js";
import { zeroOf } from "./common.js";

function samples(state, px, cache) {
  const { model, time } = state, n = Math.min(2400, Math.max(300, Math.round(px * 2)));
  if (cache.model === model && cache.tMax === time.tMax && cache.n === n) return cache;
  // even steps, and at each switch-on time the values just before and just after it
  const ts = [];
  for (let i = 0; i <= n; i++) ts.push((time.tMax * i) / n);
  for (const T of new Set(model.terms.map((x) => x.on ?? 0).filter((v) => v > 0 && v < time.tMax))) ts.push(T * (1 - 1e-12), T);
  ts.sort((a, b) => a - b);
  const ys = new Float64Array(ts.length);
  let lo = 0, hi = 0;
  ts.forEach((t, i) => { const v = evalSignal(model, t); ys[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; });
  // the terms' own curves belong in the frame too, unless they are far larger than their sum
  const own = hi - lo || 1;
  let tlo = lo, thi = hi;
  if (model.picks.length > 1) for (const q of model.picks) for (let i = 0; i <= 200; i++) { const v = evalTerm(q, (time.tMax * i) / 200); tlo = Math.min(tlo, v); thi = Math.max(thi, v); }
  if (thi - tlo <= 2.4 * own) { lo = tlo; hi = thi; } else { lo = Math.max(tlo, lo - 0.4 * own); hi = Math.min(thi, hi + 0.4 * own); }
  const size = hi - lo;
  // an impulse's arrow needs the zero line at least halfway from the edge it points to
  const dirs = new Set(model.kicks.map(upward));
  if (dirs.has(true)) hi = Math.max(hi, -lo);
  if (dirs.has(false)) lo = Math.min(lo, -hi);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.1;
  return Object.assign(cache, { model, tMax: time.tMax, n, ts, ys, size, lo: lo - pad, hi: hi + pad });
}
// Which way an impulse's arrow points: by the sign of δ's size, or of the first
// derivative's when there's no plain impulse there.
const upward = (kick) => kick.imp.find((d) => d !== 0) > 0;

export function timeBox(state, w, h, cache = {}) {
  const s = samples(state, w, cache);
  return frameOf(w, h, { x: [0, state.time.tMax], y: [s.lo, s.hi], m: { r: 12 } });
}

/** o: cursor (mark the time), pick. */
export function paintTime(g, state, o, cache) {
  const { ctx, pal } = g, { model, time } = state, { tMax, t } = time, s = samples(state, g.w, cache), b = timeBox(state, g.w, g.h, cache), pick = o.pick;
  const top = axes(g, b, { gx: 110, gy: 50, open: true }), other = pick && model.picks.length > 1, pair = pick?.p?.im > 0;
  const curve = (f) => s.ts.map((v) => [b.X(v), b.Y(f(v))]), bottom = b.y + b.h, signal = (v) => evalSignal(model, v);
  const turn = pair ? turnOf(pick, tMax) : null, val = (v) => evalTerm(pick, v), bound = (v) => envelope(pick, v);
  const clear = pick ? [signal, val, ...(pair ? [bound, (v) => -bound(v)] : [])] : [signal], ink = clear.map((f) => (px) => b.Y(f(b.iX(px))));
  const cut = (c, wide) => o.cursor && c.x < b.X(t) + 5 && c.x + wide > b.X(t) - 5; // across the line of the time now
  const words = [];
  inside(ctx, b, () => {
    polyline(ctx, b, s.ts.map((v, i) => [b.X(v), b.Y(s.ys[i])]), other ? pal.ink3 : pal.signal, other ? 1.6 : pal.signalWidth);
    if (!pick) return;
    if (pair) for (const k of [1, -1]) polyline(ctx, b, curve((v) => (bound(v) || NaN) * k), pal.ink2, 1.2, [5, 4]);
    if (other) polyline(ctx, b, curve(val), pal.ink, pal.signalWidth);
  });
  if (pair) {
    const x1 = b.X(turn.at), x2 = b.X(turn.at + turn.period), y = bottom - 13;
    const text = `the $${coordTex(pick.p.im)}$: one turn in $${texNum(turn.period, 3)}$ s`, wide = wordsWidth(ctx, pal, text);
    if (x2 - x1 > 24 && x2 <= b.x + b.w) {
      segment(ctx, x1, y, x2, y, pal.ink);
      for (const [x, v] of [[x1, turn.at], [x2, turn.at + turn.period]]) { segment(ctx, x, y - 5, x, y + 5, pal.ink); segment(ctx, x, y - 5, x, b.Y(val(v)), pal.ink3, 1, [2, 3]); }
      if (x2 + 9 + wide < b.x + b.w) words.push([text, x2 + 9, y]);
      else if (x1 - 9 - wide > b.x) words.push([text, x1 - 9 - wide, y]);
      else words.push([text, Math.max(b.x + 6, Math.min(b.x + b.w - wide - 4, (x1 + x2 - wide) / 2)), y - 16]);
    }
  }
  const fade = pick?.p ? fadeOf(pick) : "";
  if (fade) {
    // beside the envelope it describes, near where that has fallen to a quarter
    const wide = wordsWidth(ctx, pal, fade), edge = pair ? (v) => -bound(v) : val, spots = [];
    for (const q of [0.08, 0.14, 0.17, 0.2, 0.24, 0.28, 0.36, 0.5]) for (const dy of [6, -26]) { const x = b.x + b.w * q; spots.push({ x, y: b.Y(edge(b.iX(x + 8))) + dy + (dy > 0 ? 4 : 0), cost: q * 8 + (dy > 0 ? 0 : 3) }); if (pair) spots.push({ x, y: b.Y(bound(b.iX(x + 8))) - 26, cost: q * 8 + 2 }); }
    const spot = leastCovering(b, wide, 20, spots.filter((c) => !words.some((q) => c.y + 20 > q[2] - 12)).map((c) => ({ ...c, cost: c.cost + (cut(c, wide) ? 12 : 0) })), ink);
    if (spot) { words.push([fade, spot.x, spot.y + 10]); ink.push((px) => (px > spot.x - 4 && px < spot.x + wide + 4 ? spot.y + 10 : -99)); }
  }
  for (const [text, x, y] of words) g.text(text, x, y, {});
  if (other) {
    // the whole signal, named where it is clear of the rest
    const spot = leastCovering(b, 30, 18, [0.72, 0.8, 0.6, 0.88, 0.5].flatMap((q) => [-24, 8].map((dy) => ({ x: b.x + b.w * q - 15, y: b.Y(signal(b.iX(b.x + b.w * q))) + dy }))), ink);
    if (spot) { g.math(`${model.sig}(t)`, spot.x + 15, spot.y + 9, { align: "center", color: pal.ink2 }); words.push([`$${model.sig}(t)$`, spot.x, spot.y + 9]); } // the value now keeps clear of it
  }
  for (const kick of model.kicks) {
    if (kick.T > tMax) continue;
    const up = upward(kick), x = b.X(kick.T), y0 = b.Y(0), tip = y0 + (up ? -(y0 - b.y) : bottom - y0) * 0.82, right = x < b.x + b.w - 120;
    arrow(g, x, y0, x, tip, pal.signal, 2.5, "solid", 11);
    g.math(impTex(kick.imp, kick.T), x + (right ? 10 : -10), tip + (up ? 2 : -2), { align: right ? "left" : "right", valign: up ? "top" : "bottom" });
  }
  top();
  if (!o.cursor) return;
  const v = signal(t), x = b.X(t), y = b.Y(v);
  segment(ctx, x, b.y, x, bottom, pal.ink);
  ctx.beginPath(); ctx.moveTo(x - 6, bottom + 1); ctx.lineTo(x + 6, bottom + 1); ctx.lineTo(x, bottom - 8); ctx.closePath(); ctx.fillStyle = pal.ink; ctx.fill();
  inside(ctx, { x: b.x - 7, y: b.y - 7, w: b.w + 14, h: b.h + 14 }, () => {
    if (other) dot(g, x, b.Y(val(t)), pal.ink, 4.5);
    dot(g, x, y, other ? pal.ink2 : pal.signal);
  });
  // where an impulse is, the signal has no value: what is shown is the value just after it
  const text = texNum(v, 4, zeroOf(s.size)) + (model.kicks.some((k) => k.T === t) ? "\\;(t^+)" : ""), wide = numberWidth(ctx, text.replace(/\\[a-z]+|[{}^\\;]/g, ""), 16) + 6, spots = [];
  for (const [side, dy] of [[0, -14], [0, 26], [0, -30], [0, 44], [1, -12], [-1, -12], [1, 5], [-1, 5], [1, 24], [-1, 24], [1, -32], [-1, -32], [1, 40], [-1, 40]])
    spots.push({ x: side ? (side > 0 ? x + 10 : x - 10 - wide) : x - wide / 2, y: y + dy - 15, cost: Math.abs(dy) * 0.06 + (side ? 0 : 1.5) });
  const clash = (c) => words.some(([q, wx, wy]) => c.y < wy + 12 && c.y + 19 > wy - 12 && c.x < wx + wordsWidth(ctx, pal, q) && c.x + wide > wx);
  const spot = leastCovering(b, wide, 19, spots.filter((c) => !clash(c)), ink) ?? leastCovering(b, wide, 19, spots, ink);
  if (spot) g.math(text, spot.x + wide / 2, spot.y + 9.5, { align: "center" });
}
