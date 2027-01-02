// What the page says about a model, in words: whether the integral converges and why, what
// the numbers in a pole do, where time starts. Words hold maths between $ signs; the point
// s is written S, which a caller can give a colour. Pure, like the rest of the engine.
import { abs, dist } from "./complex.js";
import { evalTransformAt, evalSignal } from "./analyse.js";
import { convergence } from "./integrate.js";
import { evalTerm } from "./terms.js";
import * as T from "./tex.js";

// A rate or a frequency: a short decimal, as on the axes.
const coord = (x) => T.texNum(x, 4);

/** Is s on a pole (to rounding)? */
export const onPole = (model, s) => model.poles.some((p) => dist(p.s, s) <= 1e-9 * (1 + abs(p.s)));

/**
 * The verdict at s: "Converges", "Converging slowly", "Never settles" or "Diverges".
 * last is where the numerical integral had got to by the end of the time it was given.
 */
export function verdict(model, s, last) {
  const status = convergence(model, s);
  if (onPole(model, s) || status === "diverges") return "Diverges";
  if (status === "boundary") return grows(model) ? "Diverges" : "Never settles";
  const F = evalTransformAt(model, s);
  return Math.hypot(last.re - F.re, last.im - F.im) <= 0.01 * Math.max(abs(F), 1e-300) ? "Converges" : "Converging slowly";
}
// On the line itself: the product keeps its size when the poles there are simple, and
// grows like a power of t when one is repeated.
const order = (model) => Math.max(...model.poles.filter((p) => p.s.re >= model.roc - 1e-9 * (1 + Math.abs(model.roc))).map((p) => p.mult));
const grows = (model) => order(model) > 1;

const power = (n) => (n > 1 ? "t" : n === 1 ? "t" : "") + (n > 1 ? `^{${n}}` : "");
// like $t^2 e^{-0.5t}$; a number this close to 1 is left out
function rate(x, n = 0) {
  const k = coord(x), e = `e^{${k === "1" ? "" : k === "-1" ? "-" : k}t}`;
  return n ? `${power(n)}\\,${e}` : e;
}
const tiny = (x) => Math.abs(x) <= 1e-9;
// "shrinks like …", "grows like …" or "keeps its size"
const pace = (x, n = 0) => (tiny(x) ? (n ? `grows like $${power(n)}$` : "keeps its size") : `${x < 0 ? "shrinks" : "grows"} like $${rate(x, n)}$`);

/** Why the integral does what it does at s, in a sentence or two. */
export function why(model, s, S = "s") {
  const f = `$${model.sig}(t)$`;
  if (model.roc === -Infinity) {
    const end = Math.max(0, ...model.kicks.map((k) => k.T), ...model.terms.map((x) => x.on ?? 0));
    return end ? `${f} stops after $t = ${T.num(end)}$, so the sum always settles.` : `${f} is over at $t = 0$, so the sum always settles.`;
  }
  const n = order(model) - 1, gap = convergence(model, s) === "boundary" ? 0 : model.roc - s.re;
  const both = `${f} ${pace(model.roc, n)}, and $e^{-${S}t}$ ${pace(-s.re)}.`;
  if (onPole(model, s)) return `${both} Their product never shrinks and keeps pushing one way, so the sum grows without end.`;
  if (gap === 0) return n ? `${both} Their product grows like $${power(n)}$.` : `${both} Their product keeps its size, so the sum goes round for ever.`;
  return `${both} Their product ${pace(gap, n)}.`;
}

/** F(s) or Y(s) as one expression, in TeX. */
export const transformTex = (model) => (model.delayed ? T.delayedTex(model.groups) : T.fractionTex(model.num, model.lead, model.poles));

/** What an input means, in its simplest form: the transform, the signal or the equation. */
export const simplest = (model) => (model.kind === "rational" ? transformTex(model) : model.kind === "ode" ? /^\\begin\{aligned\}&(.*?)\\\\&/.exec(model.steps[0].tex)?.[1] ?? "" : T.signalTex(model.signal));
const bare = (tex) => tex.replace(/\\(?:left|right|,|;|quad|cdot)/g, "").replace(/\\tfrac/g, "\\frac").replace(/[\s{}()[\]]/g, "");
/** Do two pieces of TeX say the same, but for spacing and brackets? */
export const sameTex = (a, b) => bare(a) === bare(b);

// ── one term ──
/** ["poles $-1 \pm 3i$", "the $-1$ is the decay, the $3$ is the wiggle"] */
export function noteOf(pick) {
  if (pick.kind === "piece") return [pick.T ? `switched on at $t = ${coord(pick.T)}$` : "there from $t = 0$", ""];
  const { re, im } = pick.p, times = pick.mult > 1 ? ` ($\\times ${pick.mult}$)` : "";
  if (!im) {
    const head = `pole $${coord(re)}$${times}`;
    if (tiny(re)) return [head, pick.mult > 1 ? "no decay and no wiggle" : "no decay and no wiggle: a constant"];
    return [head, `the $${coord(re)}$ is the ${re < 0 ? "decay" : "growth"}`];
  }
  const size = coord(im);
  if (tiny(re)) return [`poles $\\pm ${size === "1" ? "" : size}i$${times}`, `no decay; it wiggles at $${size}$`];
  return [`poles $${coord(re)} \\pm ${size === "1" ? "" : size}i$${times}`, `the $${coord(re)}$ is the ${re < 0 ? "decay" : "growth"}, the $${size}$ is the wiggle`];
}
/** What the envelope of a term does: "dies away like $e^{-t}$", or "" for one that keeps its size. */
export function fadeOf(pick) {
  const { re } = pick.p, n = pick.mult - 1;
  if (tiny(re)) return n ? `grows like $${power(n)}$` : "";
  return `the $${coord(re)}$: ${re < 0 ? "dies away" : "grows"} like $${rate(re, n)}$`;
}
export const coordTex = coord;

// ── aloud ──
const FRACTIONS = { "1/2": "a half", "1/3": "a third", "1/4": "a quarter", "2/3": "two thirds", "3/4": "three quarters" };
/** TeX such as the engine writes for a term, as words: "minus e to the minus t cos 3 t". */
export function aloud(tex) {
  return T.unmark(tex)
    .replace(/\\sqrt\{([^{}]*)\}/g, " root $1 ")
    .replace(/\\tfrac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => ` ${FRACTIONS[`${a}/${b}`] ?? `${a} over ${b}`} `)
    .replace(/\\times10/g, " times 10 ").replace(/\(\$?\\times (\d+)\$?\)/g, " repeated $1 times ").replace(/\b([uyf])\(/g, " $1 of ").replace(/\\pi/g, " pi ").replace(/\\infty/g, " infinity ").replace(/\\pm/g, " plus and minus ")
    .replace(/\^\{2\}/g, " squared ").replace(/\^\{3\}/g, " cubed ").replace(/\^\{/g, " to the ").replace(/\\(cos|sin)/g, " $1 ").replace(/\\(?:delta|cdot|left|right|,|quad)/g, (c) => (c === "\\delta" ? " delta " : " "))
    .replace(/-/g, " minus ").replace(/\+/g, " plus ").replace(/=/g, " is ").replace(/\[|\]|[{}()\\]/g, " ").replace(/'/g, " prime ").replace(/(\d)([a-z])/g, "$1 $2").replace(/\s+/g, " ").trim();
}
/** A term for a screen reader: "poles minus 1 plus and minus 3 i, the term …". */
export const spoken = (pick) => `${aloud(noteOf(pick)[0].replaceAll("$", ""))}, the term ${aloud(pick.tex)}`;

// ── where time starts ──
/**
 * A telling moment to start at: the signal's turning point nearest to one decay time of
 * the slowest pole that decays, or, if none does, nearest to an eighth of the window.
 */
export function startTime(model, tMax) {
  const fading = model.allPoles.map((p) => p.s.re).filter((re) => re < -1e-9), from = Math.min(...model.terms.map((x) => x.on ?? 0), ...model.kicks.map((k) => k.T), tMax);
  const aim = Math.min(0.9 * tMax, from + (fading.length ? 1 / -Math.max(...fading) : tMax / 8));
  const N = 2000, f = (i) => evalSignal(model, (tMax * i) / N);
  let best = aim, off = Infinity, size = 0;
  const v = Array.from({ length: N + 1 }, (_, i) => f(i));
  for (const x of v) size = Math.max(size, Math.abs(x));
  for (let i = 1; i < N; i++) {
    const a = v[i] - v[i - 1], b = v[i + 1] - v[i];
    if (!(a * b < 0) || Math.max(Math.abs(a), Math.abs(b)) < 1e-12 * size) continue;
    // the top of the parabola through the three samples, or the jump between them
    const jump = model.terms.find((x) => x.on && Math.abs((x.on * N) / tMax - i) <= 1);
    const t = jump ? jump.on : (tMax * (i + (0.5 * (a + b)) / (a - b))) / N;
    if (Math.abs(t - aim) < off) { off = Math.abs(t - aim); best = t; }
  }
  return best;
}
/** The first top of a term that turns, and how long one turn takes: where to measure it. */
export function turnOf(pick, tMax) {
  const period = (2 * Math.PI) / pick.p.im, from = Math.min(...pick.terms.map((x) => x.on ?? 0)), N = 400;
  let at = from, top = -Infinity;
  for (let i = 0; i <= N; i++) { const t = from + (period * i) / N, v = evalTerm(pick, t); if (t <= tMax && v > top) { top = v; at = t; } }
  return { at, period };
}
