// What the figures share: a canvas that fills its box, a ruled frame with its numbers
// outside it, and the marks. Each quantity has one shape here as well as one colour in
// palette.js, so a figure still reads without colour.
//
// Every figure is drawn by a paint(g, state, o, cache), where g is
//   { ctx, w, h, pal, math(tex, x, y, o), text(words, x, y, o) }
// and draws in CSS pixels. Words may hold maths between $ signs.
import { h } from "./ui.js";

/**
 * A canvas that fills box at the screen's pixel density and calls draw whenever its
 * size changes. Returns { canvas, ctx, size: { w, h } }.
 */
export function fitCanvas(box, draw) {
  const canvas = h("canvas"), ctx = canvas.getContext("2d"), size = { w: 0, h: 0 };
  box.append(canvas);
  new ResizeObserver(() => {
    const w = Math.floor(box.clientWidth), hgt = Math.floor(box.clientHeight);
    if (!w || !hgt) { size.w = size.h = 0; return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size.w = w; size.h = hgt;
    draw();
  }).observe(box);
  return { canvas, ctx, size };
}

// ── numbers on axes ──
const nice = (x) => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
/** A tick spacing of 1, 2 or 5 × 10^k at least gap pixels wide, when span covers px pixels. */
export const stepFor = (span, px, gap) => nice((span * gap) / px);
const tidy = (v, step) => { const r = Math.round(v / step) * step; return Math.abs(r) < step / 1e6 ? 0 : Number(r.toPrecision(10)); };
/** The multiples of step from a to b. */
export function ticks(a, b, step) {
  const out = [];
  for (let k = Math.ceil(a / step - 1e-9); k * step <= b + step * 1e-9; k++) out.push(tidy(k * step, step));
  return out;
}
const plain = (v) => { const a = Math.abs(v); return (a >= 1e5 || (a > 0 && a < 1e-4) ? v.toExponential().replace("e+", "e") : String(v)).replace("-", "−").replace("-", "−"); };
/** A tick's number; with im, followed by i, so that 1i reads i. */
export const tickText = (v, im) => (im && v !== 0 ? (v === 1 ? "i" : v === -1 ? "−i" : plain(v) + "i") : plain(v));
// Digits upright and i italic, in KaTeX's own faces, so they match the typeset labels.
const runs = (text) => text.split(/(i|e(?=[−\d]))/).filter(Boolean);
const faceOf = (run, size) => (run === "i" ? `italic ${size}px KaTeX_Math, serif` : `${size}px KaTeX_Main, serif`);
export function numberWidth(ctx, text, size) { let w = 0; for (const r of runs(text)) { ctx.font = faceOf(r, size); w += ctx.measureText(r).width; } return w; }
/** Draw a number. o: align (left, center, right), size, color, halo (a colour to outline it with). */
export function number(ctx, text, x, y, { align = "left", size = 13, color, halo } = {}) {
  const w = numberWidth(ctx, text, size), left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";
  for (const outline of halo ? [true, false] : [false]) {
    let at = left;
    for (const r of runs(text)) {
      ctx.font = faceOf(r, size);
      if (outline) { ctx.strokeStyle = halo; ctx.lineWidth = 5; ctx.strokeText(r, at, y); } else { ctx.fillStyle = color; ctx.fillText(r, at, y); }
      at += ctx.measureText(r).width;
    }
  }
}

// ── frames ──
const MARGIN = { l: 40, r: 6, t: 8, b: 26 };
/**
 * A ruled frame inside a w × h box, its numbers outside it. Either { x: [lo, hi], y: [lo, hi] },
 * or a plane with the same scale on both axes: { half, wide, cx, cy }, which shows at
 * least half up and down from the centre and at least wide (half if it isn't given) to
 * each side. X, Y go from values to pixels, and iX, iY back.
 */
export function frameOf(w, hgt, o) {
  const m = { ...MARGIN, ...o.m }, b = { x: m.l, y: m.t, w: Math.max(20, w - m.l - m.r), h: Math.max(20, hgt - m.t - m.b) };
  if (o.half) {
    b.k = Math.min(b.h / 2 / o.half, b.w / 2 / (o.wide ?? o.half));
    const hx = b.w / 2 / b.k, hy = b.h / 2 / b.k, cx = o.cx ?? 0, cy = o.cy ?? 0;
    b.x0 = cx - hx; b.x1 = cx + hx; b.y0 = cy - hy; b.y1 = cy + hy;
  } else { [b.x0, b.x1] = o.x; [b.y0, b.y1] = o.y; }
  b.X = (v) => b.x + ((v - b.x0) / (b.x1 - b.x0)) * b.w;
  b.Y = (v) => b.y + ((b.y1 - v) / (b.y1 - b.y0)) * b.h;
  b.iX = (p) => b.x0 + ((p - b.x) / b.w) * (b.x1 - b.x0);
  b.iY = (p) => b.y1 - ((p - b.y) / b.h) * (b.y1 - b.y0);
  b.has = (x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  return b;
}
export function segment(ctx, x1, y1, x2, y2, color, width = 1, dash = null) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "butt";
  ctx.setLineDash(dash ?? []);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
}
/** A straight line across the pixel grid is drawn on it, so it stays sharp. */
const sharp = (v) => Math.round(v) + 0.5;
/**
 * The plate, its grid and zero lines. Returns a function that draws the frame and its
 * numbers, to be called once the figure is drawn. o: im (the y axis is imaginary), same
 * (one spacing for both axes), grid, open (two axes instead of a frame), gx, gy (the
 * least pixels between numbers), hx, hy (values whose neighbours are left out, because
 * something else is printed there).
 */
export function axes(g, b, o = {}) {
  const { ctx, pal } = g, dx = stepFor(b.x1 - b.x0, b.w, o.gx ?? 54), dy = o.same ? dx : stepFor(b.y1 - b.y0, b.h, o.gy ?? 44);
  const xs = ticks(b.x0, b.x1, dx), ys = o.noY ? [] : ticks(b.y0, b.y1, dy), px = b.w / (b.x1 - b.x0), py = b.h / (b.y1 - b.y0);
  if (!g.clear) { ctx.fillStyle = pal.plate; ctx.fillRect(b.x, b.y, b.w, b.h); }
  for (const v of xs) if (o.grid || (v === 0 && !o.open)) segment(ctx, sharp(b.X(v)), b.y, sharp(b.X(v)), b.y + b.h, v === 0 ? pal.ink3 : pal.hair);
  for (const v of ys) if (o.grid || v === 0) segment(ctx, b.x, sharp(b.Y(v)), b.x + b.w, sharp(b.Y(v)), v === 0 ? pal.ink3 : pal.hair);
  // the widest numbers decide how many fit
  const clash = (list, v, scale, room) => (list ?? []).some((q) => Math.abs(q - v) * scale < room);
  const wide = Math.max(...xs.map((v) => numberWidth(ctx, tickText(v), 13)), 0), every = Math.max(1, Math.ceil((wide + 10) / (dx * px)));
  return () => {
    for (const v of xs) {
      const x = sharp(b.X(v));
      segment(ctx, x, b.y + b.h, x, b.y + b.h - 5, pal.ink);
      if (Math.round(v / dx) % every === 0 && !clash(o.hx, v, px, 28)) { const half = numberWidth(ctx, tickText(v), 13) / 2; number(ctx, tickText(v), Math.min(x, g.w - half - 0.5), b.y + b.h + 18, { align: "center", color: pal.ink2 }); }
    }
    for (const v of ys) {
      const y = sharp(b.Y(v));
      segment(ctx, b.x, y, b.x + 5, y, pal.ink);
      if (!clash(o.hy, v, py, 18)) number(ctx, tickText(v, o.im), b.x - 7, y + 4.5, { align: "right", color: pal.ink2 });
    }
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 1;
    ctx.setLineDash(pal.stale ? [5, 4] : []);
    const x0 = sharp(b.x), y1 = sharp(b.y + b.h);
    ctx.beginPath();
    if (o.open) { ctx.moveTo(x0, b.y); ctx.lineTo(x0, y1); ctx.lineTo(b.x + b.w, y1); } else ctx.rect(x0, sharp(b.y), Math.round(b.w), y1 - sharp(b.y));
    ctx.stroke();
    ctx.setLineDash([]);
  };
}
/** Run draw with everything outside the frame cut off. */
export function inside(ctx, b, draw) {
  ctx.save();
  ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
  draw();
  ctx.restore();
}
/** Hatching from x to the frame's right side. */
export function hatch(g, b, x) {
  const { ctx, pal } = g, from = Math.max(b.x, x);
  if (from >= b.x + b.w) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(from, b.y, b.x + b.w - from, b.h); ctx.clip();
  ctx.strokeStyle = pal.hatch; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let d = b.x; d < b.x + b.w + b.h; d += 9.9) { ctx.moveTo(d, b.y); ctx.lineTo(d - b.h, b.y + b.h); }
  ctx.stroke();
  ctx.restore();
}

// ── lines ──
// Pieces of a long path far outside the frame are left out: browsers give up on dots over
// very long paths, and a value such as 1e300 can't be drawn to at all.
function near(b, pts) {
  const out = [], ok = (p) => p[0] > b.x - b.w && p[0] < b.x + 2 * b.w && p[1] > b.y - b.h && p[1] < b.y + 2 * b.h;
  let run = [];
  for (let i = 0; i < pts.length; i++) {
    if (ok(pts[i])) { if (!run.length && i && Number.isFinite(pts[i - 1][0] + pts[i - 1][1])) run.push(held(b, pts[i], pts[i - 1])); run.push(pts[i]); }
    else if (run.length) { if (Number.isFinite(pts[i][0] + pts[i][1])) run.push(held(b, pts[i - 1], pts[i])); out.push(run); run = []; }
  }
  if (run.length) out.push(run);
  return out;
}
// the point on the way from p to q where it gets too far away
function held(b, p, q) {
  const dx = q[0] - p[0], dy = q[1] - p[1], k = Math.min(1, (2 * b.w) / (Math.abs(dx) || 1), (2 * b.h) / (Math.abs(dy) || 1));
  return [p[0] + dx * k, p[1] + dy * k];
}
export function polyline(ctx, b, pts, color, width = 1, dash = null) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "butt";
  ctx.setLineDash(dash ?? []);
  for (const run of near(b, pts)) {
    if (run.length < 2) continue;
    ctx.beginPath(); ctx.moveTo(run[0][0], run[0][1]);
    for (let i = 1; i < run.length; i++) ctx.lineTo(run[i][0], run[i][1]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
/** The path still to come: dotted, in grey. */
export const ahead = (g, b, pts) => polyline(g.ctx, b, pts, g.pal.ink3, 1.5, [1.5, 3.5]);

// ── marks ──
/** An arrow. head: "solid", "open" or "bar" (a double shaft), so the three kinds differ without colour. */
export function arrow(g, x1, y1, x2, y2, color, width = 2, head = "solid", size = 9) {
  const { ctx, pal } = g, L = Math.hypot(x2 - x1, y2 - y1);
  if (!(L >= 0.8) || L > 1e6) return;
  const u = (x2 - x1) / L, v = (y2 - y1) / L, hl = Math.min(size, L * 0.62), bx = x2 - u * hl, by = y2 - v * hl, k = hl * 0.42;
  if (head === "bar") for (const o of [1.9, -1.9]) segment(ctx, x1 - v * o, y1 + u * o, bx - v * o, by + u * o, color, width * 0.62);
  else segment(ctx, x1, y1, bx, by, color, width);
  ctx.beginPath(); ctx.moveTo(bx - v * k, by + u * k); ctx.lineTo(x2, y2); ctx.lineTo(bx + v * k, by - u * k); ctx.closePath();
  ctx.fillStyle = head === "open" ? pal.plate : color;
  ctx.fill();
  if (head === "open") { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.stroke(); }
}
export function cross(g, x, y, r, width, color) {
  const { ctx, pal } = g;
  for (const [w, c] of [[width + 4, pal.plate], [width, color]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "butt";
    ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x - r, y + r); ctx.lineTo(x + r, y - r); ctx.stroke();
  }
}
export function ring(g, x, y, r, color, width = 2) {
  const { ctx, pal } = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = pal.plate; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}
/** A dot with a ring of the plate's colour round it. */
export function dot(g, x, y, color, r = 5) {
  const { ctx, pal } = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = pal.plate; ctx.lineWidth = 2; ctx.stroke();
}
/** The exact value: a filled diamond, or dashed and hollow where the integral never reaches it. */
export function diamond(g, x, y, r, hollow) {
  const { ctx, pal } = g;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
  ctx.fillStyle = hollow ? pal.plate : pal.exact; ctx.fill();
  ctx.strokeStyle = hollow ? pal.exact : pal.plate; ctx.lineWidth = 2;
  ctx.setLineDash(hollow ? [3, 2.2] : []); ctx.stroke(); ctx.setLineDash([]);
}
/** The point s: a ring with a dot in it. */
export function probeMark(g, x, y, r = 9) {
  const { ctx, pal } = g;
  ring(g, x, y, r, pal.probe, 2.2);
  ctx.beginPath(); ctx.arc(x, y, r / 3, 0, 2 * Math.PI); ctx.fillStyle = pal.probe; ctx.fill();
}

// Roughly how wide words with $maths$ in them are, without laying them out.
export function wordsWidth(ctx, pal, words, size = 15) {
  return words.split("$").reduce((w, part, i) => {
    ctx.font = i % 2 ? `${size * 1.06}px KaTeX_Main, serif` : `${size}px ${pal.text}`;
    return w + ctx.measureText(i % 2 ? part.replace(/\\[a-z]+|[{}^\\]/g, "") : part).width;
  }, 0);
}
/**
 * Where a label w × hgt covers least: each candidate { x, y } (its top left corner) costs
 * its own cost plus 2 for every 4 pixels of any curve behind it. curves are functions from a
 * pixel x to a pixel y. Returns the best one that fits inside the frame, or null.
 */
export function leastCovering(b, w, hgt, candidates, curves) {
  let best = null;
  for (const c of candidates) {
    if (c.x < b.x + 4 || c.x + w > b.x + b.w - 4 || c.y < b.y + 3 || c.y + hgt > b.y + b.h - 8) continue;
    let cost = c.cost ?? 0;
    for (let q = c.x; q <= c.x + w; q += 4) for (const f of curves) { const y = f(q); if (y > c.y - 3 && y < c.y + hgt + 3) cost += 2; }
    if (!best || cost < best.total) best = { ...c, total: cost };
  }
  return best;
}
/** An arrow at the frame's edge pointing to (X, Y), which is outside it, with words where they cover least of path. */
export function edgeMark(g, b, X, Y, color, words, path) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, L = Math.hypot(X - cx, Y - cy) || 1, u = (X - cx) / L, v = (Y - cy) / L;
  const k = Math.min((b.w / 2 - 5) / Math.max(Math.abs(u), 1e-9), (b.h / 2 - 5) / Math.max(Math.abs(v), 1e-9)), x = cx + u * k, y = cy + v * k;
  arrow(g, x - u * 20, y - v * 20, x, y, color, 3, "solid", 13);
  const tw = wordsWidth(g.ctx, g.pal, words) + 2, th = 20;
  let best = null;
  for (const side of [1, -1, 3, -3]) for (const up of [0, -34, -68, 34, 68]) {
    const x0 = Math.max(b.x + 10, Math.min(b.x + b.w - 10 - tw, side > 0 ? x + 14 * side : x + 14 * side - tw)), y0 = Math.max(b.y + 8, Math.min(b.y + b.h - 10 - th, y - th / 2 + up));
    const hits = (px, py, pad) => px > x0 - pad && px < x0 + tw + pad && py > y0 - pad && py < y0 + th + pad;
    let cost = Math.abs(up) * 0.03 + Math.abs(side) * 0.3;
    for (const p of path) if (hits(p[0], p[1], 3)) cost++;
    for (let q = 0; q <= 1; q += 0.05) if (hits(b.X(0) + (x - b.X(0)) * q, b.Y(0) + (y - b.Y(0)) * q, 5)) cost += 3;
    if (!best || cost < best[0]) best = [cost, x0, y0];
  }
  g.text(words, best[1], best[2] + th / 2, {});
}

// ── scales that hold still ──
const ROUND = [1, 1.25, 1.6, 2, 2.5, 3.2, 4, 5, 6.4, 8, 10];
const roundUp = (x) => { const e = 10 ** Math.floor(Math.log10(x)); return ROUND.find((v) => v * e >= x * 0.999) * e; };
/** The frame's half-width: it changes only when what it must show no longer fits, or has shrunk by 2.7 times. */
export function hold(cache, need) {
  if (!(need > 0) || !Number.isFinite(need)) return (cache.half ??= 1);
  if (cache.half && need <= cache.half && need > cache.half / 2.7) return cache.half;
  return (cache.half = roundUp(need));
}
