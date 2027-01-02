// What can be picked. A term is one real pole or one pair of complex poles, with every
// term of the signal that comes from it. When a delayed signal has no poles left (a
// pulse), each delayed piece is a term instead.
//
// A pick is { id, kind: "pole" | "piece", p, mult, T, terms, tex }:
//   p      the pole with im ≥ 0 (null for a piece); mult its order
//   T      when the piece starts (pieces only)
//   terms  its part of the signal, in the engine's own form, so its value can be found
//   tex    the same as TeX
import { C, add, mul, exp, scale, abs, conj } from "./complex.js";
import { samePole } from "./laplace.js";
import { evalEP } from "./expoly.js";
import { signalTex } from "./tex.js";

export function termsOf(model) {
  if (!model.poles.length) {
    if (!model.delayed) return [];
    const starts = [...new Set(model.terms.map((x) => x.on ?? 0))].sort((a, b) => a - b);
    return starts.map((T, k) => { const terms = model.terms.filter((x) => (x.on ?? 0) === T); return { id: `d${k}`, kind: "piece", p: null, mult: 0, T, terms, tex: signalTex(terms) }; });
  }
  const out = [];
  for (const q of model.delayed ? model.allPoles : model.poles) {
    if (q.s.im < 0) continue;
    const terms = model.terms.filter((x) => samePole(x.lam, q.s) || samePole(x.lam, conj(q.s)));
    if (terms.length) out.push({ id: `p${out.length}`, kind: "pole", p: q.s, mult: q.mult, T: 0, terms, tex: signalTex(terms) });
  }
  return out;
}
/** How tex.js should mark a model's steps: { of(pole) → id, piece(T) → id }. */
export const markerFor = (picks) => ({
  of: (s) => picks.find((q) => q.p && (samePole(s, q.p) || samePole(s, conj(q.p))))?.id ?? null,
  piece: (T) => picks.find((q) => q.kind === "piece" && Math.abs(q.T - T) <= 1e-12 * (1 + T))?.id ?? null,
});

/** A picked term's own value at t. */
export const evalTerm = (pick, t) => evalEP(pick.terms, t).re;
/** How far a pair's term can swing at t: the size of its envelope there. */
export function envelope(pick, t) {
  let sum = C();
  for (const x of pick.terms) {
    const tau = t - (x.on ?? 0);
    if (x.lam.im <= 0 || tau < 0) continue;
    sum = add(sum, scale(mul(x.c, exp(scale(x.lam, tau))), x.n ? tau ** x.n : 1));
  }
  return 2 * abs(sum);
}
/** The term whose poles include s, or undefined. */
export const pickAt = (model, s) => model.picks.find((q) => q.p && (samePole(s, q.p) || samePole(s, conj(q.p))));
