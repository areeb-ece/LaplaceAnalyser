// Engine results as TeX (for KaTeX) and as plain text (for canvas labels and readouts).
// Numbers print the way a textbook would write them when they are simple fractions or
// surds, and to four significant figures otherwise. A number that isn't simple never
// prints as one that is: 1.0001 is not 1, and 10^(-12) is not 0.
//
// The same functions can also say which pole each part of their TeX came from: run
// inside marking(), they wrap those parts in \htmlClass{pk pk-…}{…}. The marks are
// transparent: unmark() takes them out and leaves exactly the string made without them.
import { abs, conj, mul } from "./complex.js";

// ── marks ──
// While marking, { of(s), piece(T) }: the term a pole belongs to, or the term a whole
// delayed piece is. Either may be null (that part is left unmarked).
let marks = null;
/** Run fn with the parts that came from each term marked. */
export function marking(how, fn) {
  const before = marks;
  marks = how;
  try { return fn(); } finally { marks = before; }
}
const plainly = (fn) => marking(null, fn);
const termOf = (s) => marks?.of(s) ?? null;
const wrapMark = (id, tex) => (id ? `\\htmlClass{pk pk-${id}}{${tex}}` : tex);
const OPEN = /\\htmlClass\{[^{}]*\}\{/;
/** The same TeX without its marks. */
export function unmark(tex) {
  for (let m; (m = tex.search(OPEN)) >= 0; ) {
    const start = m + OPEN.exec(tex.slice(m))[0].length;
    let depth = 1, i = start;
    for (; depth; i++) if (tex[i] === "\\") i++; else if (tex[i] === "{") depth++; else if (tex[i] === "}") depth--;
    tex = tex.slice(0, m) + tex.slice(start, i - 1) + tex.slice(i);
  }
  return tex;
}
// A leading minus sign, which may stand just inside a mark: { open, rest }, or null.
const minusOf = (tex) => { const m = /^((?:\\htmlClass\{[^{}]*\}\{)*)-/.exec(tex); return m && { open: m[1], rest: tex.slice(m[0].length) }; };
// Pieces { neg, tex, id } in a row with their signs. Neighbours of the same term share
// one mark, with a minus sign inside it and a plus sign outside.
function signed(pieces) {
  let out = "";
  for (let i = 0; i < pieces.length; ) {
    const { neg, id } = pieces[i], sign = (x, k) => (k === 0 ? (x.neg ? "-" : "") : x.neg ? " - " : " + ");
    let body = pieces[i].tex, j = i + 1;
    while (id && j < pieces.length && pieces[j].id === id) { body += sign(pieces[j], j) + pieces[j].tex; j++; }
    out += neg ? wrapMark(id, sign(pieces[i], i) + body) : sign(pieces[i], i) + wrapMark(id, body);
    i = j;
  }
  return out;
}

// The fraction p/q with q ≤ maxDen that x is (to 1e-10 of its size), by continued fractions.
function asFraction(x, maxDen) {
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = x;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(b), h = a * h1 + h0, k = a * k1 + k0;
    if (k > maxDen || h > 1e7) return null;
    [h0, h1, k0, k1] = [h1, h, k1, k];
    if (h > 0 && Math.abs(x - h / k) <= 1e-10 * x) return [h, k];
    const f = b - a;
    if (f < 1e-13) return null;
    b = 1 / f;
  }
  return null;
}
const frac = (top, q) => (q === 1 ? top : `\\tfrac{${top}}{${q}}`);

// How many significant figures a number that isn't simple gets. Poles that lie close
// together need more than four before they stop looking like the same pole.
let figures = 4;
const MOST = 8;
/** Run fn with enough figures that the poles given print as the different numbers they are. */
export function tellingApart(poles, fn) {
  const before = figures;
  try {
    for (; figures < MOST; figures++) if (new Set(poles.map((p) => cplx(p.s))).size === poles.length) break;
    return fn();
  } finally { figures = before; }
}
// x to `figures` significant figures, or to as many more as it takes to show that it
// isn't the round number those would make it (1.0001 to four figures is 1).
function rounded(x) {
  const digits = (v) => v.toExponential().replace(/e.*|\./g, "").length;
  if (digits(Number(x.toPrecision(6))) <= 6 && Math.abs(x - Number(x.toPrecision(6))) <= 1e-13 * x) return Number(x.toPrecision(6)); // a short decimal, as typed
  const short = Number(x.toPrecision(figures));
  if (digits(short) > 2 || Math.abs(x - short) <= 1e-8 * x) return short;
  for (let n = figures + 1; n <= MOST; n++) { const r = Number(x.toPrecision(n)); if (digits(r) === n) return r; }
  return short;
}
// r, already rounded, as m × 10^e. The digits come from toExponential, so m is never 10.
function power(r, one) {
  const [m, e] = r.toExponential().split("e");
  return `${one && m === "1" ? "" : m + "\\times"}10^{${Number(e)}}`;
}

/** |x| as TeX. */
export function mag(x) {
  x = Math.abs(x);
  if (x === 0) return "0";
  const f = asFraction(x, 99);
  if (f) return frac(String(f[0]), f[1]);
  for (const n of [2, 3, 5, 6, 7, 10]) {
    const g = asFraction(x / Math.sqrt(n), 12);
    if (g && g[0] <= 24) return frac(`${g[0] === 1 ? "" : g[0]}\\sqrt{${n}}`, g[1]);
  }
  const g = asFraction(x / Math.PI, 12);
  if (g && g[0] <= 24) return frac(`${g[0] === 1 ? "" : g[0]}\\pi`, g[1]);
  const r = rounded(x);
  return r >= 1e5 || r < 1e-3 ? power(r, true) : String(r);
}
/** A signed real number as TeX. */
export const num = (x) => (x < 0 ? "-" : "") + mag(x);

/** A complex number as TeX. */
export function cplx(z) {
  const tol = 1e-10 * abs(z);
  if (Math.abs(z.im) <= tol) return num(z.re);
  const im = (mag(z.im) === "1" ? "" : mag(z.im)) + "i";
  if (Math.abs(z.re) <= tol) return (z.im < 0 ? "-" : "") + im;
  return `${num(z.re)} ${z.im < 0 ? "-" : "+"} ${im}`;
}

// Σ k · body, with the signs and the invisible 1s handled. parts: [{ k, body, id? }]. Every
// part that isn't zero is written: what is only roundoff is made zero where it arises.
function sum(parts) {
  const kept = parts.filter((p) => p.k !== 0);
  if (!kept.length) return "0";
  return signed(kept.map((p) => {
    const m = mag(p.k);
    return { neg: p.k < 0, id: p.id, tex: !p.body ? m : m === "1" ? p.body : m + (/^\d/.test(p.body) ? "\\cdot " : /\d$/.test(m) ? "" : "\\,") + p.body };
  }));
}

// A coefficient that is only roundoff left by a sum that cancelled is zero. Its size is
// judged against its neighbours on both sides, because the coefficients of a polynomial
// whose roots are near 10^5 rightly run from 1 to 10^10 and beyond.
export function tidyPoly(coefs) {
  const size = coefs.map(Math.abs), big = Math.max(...size);
  return coefs.map((c, k) => {
    if (size[k] <= 1e-14 * big && k < coefs.length - 1 && !size.slice(0, k).some((x) => x > 1e-14 * big)) return 0;
    for (let i = 0; i < k; i++) for (let j = k + 1; j < coefs.length; j++) {
      if (size[i] && size[j] && size[k] <= 1e-11 * size[i] ** ((j - k) / (j - i)) * size[j] ** ((k - i) / (j - i))) return 0;
    }
    return c;
  });
}
/** A real polynomial (ascending) in v, highest power first. */
export function polyTex(all, v = "s") {
  const parts = [], coefs = tidyPoly(all);
  for (let k = coefs.length - 1; k >= 0; k--) parts.push({ k: coefs[k], body: k === 0 ? "" : k === 1 ? v : `${v}^{${k}}` });
  return sum(parts);
}

// Powers and products of the time variable v: t, or (t − 2) for a piece that starts at 2.
const tPower = (n, v = "t") => (n === 0 ? "" : n === 1 ? v : `${v}^{${n}}`);
const kt = (k, v = "t") => (mag(k) === "1" ? "" : mag(k)) + v;
const expo = (sigma, v = "t") => (sigma === 0 ? "" : `e^{${sigma < 0 ? "-" : ""}${kt(sigma, v)}}`);

// A complex number without the part that is only roundoff beside the other.
const tidy = (z) => { const tol = 1e-10 * abs(z); return { re: Math.abs(z.re) <= tol ? 0 : z.re, im: Math.abs(z.im) <= tol ? 0 : z.im }; };

// δ(t), δ'(t), δ''(t), δ⁽³⁾(t), δ(t − 2): the unit impulse and its derivatives.
const deltaTex = (k, arg = "t") => `\\delta${k === 0 ? "" : k <= 2 ? "'".repeat(k) : `^{(${k})}`}(${arg})`;

/**
 * A real signal as a sum of impulses at t = 0, then t^n e^(σt) cos(ωt) and sin(ωt).
 * The impulses are the terms of the list that are impulses, and imp[k], the size of
 * δ^(k)(t), when given.
 */
export function timeTex(terms, imp = [], v = "t") {
  const parts = [], arg = v === "t" ? "t" : v.slice(1, -1);
  imp.forEach((d, k) => { if (d) parts.push({ k: d, body: deltaTex(k, arg) }); });
  for (const x of terms) {
    if (x.d !== undefined) { parts.push({ k: x.c.re, body: deltaTex(x.d, arg) }); continue; }
    if (x.lam.im < 0) continue; // counted with its conjugate
    const id = termOf(x.lam);
    const head = [tPower(x.n, v), expo(x.lam.re, v)].filter(Boolean).join("\\,");
    if (x.lam.im === 0) { parts.push({ k: x.c.re, body: head, id }); continue; }
    // inside the brackets of cos and sin, t − 2 needs no brackets of its own
    const w0 = kt(x.lam.im, v), w = w0 === v && v.startsWith("(") ? v.slice(1, -1) : w0, join = head ? head + "\\," : "";
    const c = tidy(x.c);
    parts.push({ k: 2 * c.re, body: `${join}\\cos(${w})`, id });
    parts.push({ k: -2 * c.im, body: `${join}\\sin(${w})`, id });
  }
  return sum(parts);
}

// The factors of a denominator given by its roots: real roots as (s − p), conjugate
// pairs as one real quadratic. j overrides the power (for partial fractions).
function factors(poles) {
  const out = [];
  for (const p of poles) {
    if (p.s.im < 0) continue;
    const id = termOf(p.s);
    if (p.s.im === 0 && p.s.re === 0) out.unshift({ inner: "s", atom: true, pow: p.mult, id });
    else if (p.s.im === 0) out.push({ inner: `s ${p.s.re < 0 ? "+" : "-"} ${mag(p.s.re)}`, pow: p.mult, id });
    else out.push({ inner: polyTex([p.s.re * p.s.re + p.s.im * p.s.im, -2 * p.s.re, 1]), pow: p.mult, id });
  }
  return out;
}
function product(fs) {
  if (!fs.length) return "1";
  const alone = fs.length === 1 && fs[0].pow === 1;
  return fs.map((f) => wrapMark(marks && f.id, (f.atom || alone ? f.inner : `(${f.inner})`) + (f.pow > 1 ? `^{${f.pow}}` : ""))).join("");
}
/** Π (s − p)^m with real factors. */
export const denTex = (poles) => product(factors(poles));

// The one term all of these poles belong to, or null.
export const onlyTerm = (poles) => { const ids = new Set(poles.map((p) => termOf(p.s))); return ids.size === 1 ? [...ids][0] : null; };

/** num / (lead · Π (s − p)^m) as one fraction; num is real, ascending. */
export function fractionTex(numReal, lead, poles) {
  const top = polyTex(numReal.map((x) => x / lead));
  if (!poles.length) return top;
  // all of a proper fraction whose poles are one term's is that term
  const id = numReal.findLastIndex((x) => x !== 0) < poles.reduce((n, p) => n + p.mult, 0) ? onlyTerm(poles) : null;
  return id ? wrapMark(id, `\\frac{${top}}{${plainly(() => denTex(poles))}}`) : `\\frac{${top}}{${denTex(poles)}}`;
}

/** The impulses alone, Σ imp[k] δ^(k)(t − T) (for labels on the plots). */
export const impTex = (imp, T = 0) => timeTex([], imp, T ? `(t - ${mag(T)})` : "t");

// Joins pieces that may each start with a minus sign.
const joinSigned = (pieces) => pieces.filter((p) => p && p !== "0").map((p, i) => { const m = i && minusOf(p); return i === 0 ? p : m ? `${m.open} - ${m.rest}` : ` + ${p}`; }).join("") || "0";
// Does this sum have more than one term at the top level (outside every brace)?
function several(marked) {
  const tex = unmark(marked);
  let depth = 0;
  for (let i = 1; i < tex.length; i++) {
    const c = tex[i];
    if (c === "{" || c === "(") depth++;
    else if (c === "}" || c === ")") depth--;
    else if (depth === 0 && (c === "+" || c === "-") && tex[i - 1] === " ") return true;
  }
  return false;
}
/** Is this a single term (no + or − outside brackets)? */
export const single = (tex) => !several(tex);
const stepTex = (T) => `u(${T ? `t - ${mag(T)}` : "t"})`;
const delayTex = (T) => `e^{-${mag(T) === "1" ? "" : mag(T)}s}`;

/**
 * A whole signal, steps and delays included: the plain part first, then each piece that
 * a step switches on, written in t − T and multiplied by u(t − T).
 */
export function signalTex(signal) {
  const plain = signal.filter((x) => x.on === undefined), at0 = marks?.piece(0);
  const pieces = [at0 && plain.length ? wrapMark(at0, plainly(() => timeTex(plain))) : timeTex(plain)];
  const starts = [...new Set(signal.filter((x) => x.on !== undefined).map((x) => x.on))].sort((a, b) => a - b);
  for (const T of starts) {
    const here = signal.filter((x) => x.on === T), v = T ? `(t - ${mag(T)})` : "t";
    const imps = here.filter((x) => x.d !== undefined), terms = here.filter((x) => x.d === undefined);
    if (imps.length) pieces.push(timeTex(imps, [], v));
    if (!terms.length) continue;
    // where the whole delayed piece is one term, its switch is part of it
    const id = marks?.piece(T), body = id ? plainly(() => timeTex(terms, [], v)) : timeTex(terms, [], v), bare = unmark(body);
    const own = id || (marks && onlyTerm(terms.map((x) => ({ s: x.lam }))));
    if (bare === "1") pieces.push(wrapMark(own, stepTex(T)));
    else if (bare === "-1") pieces.push(wrapMark(own, "-" + stepTex(T)));
    else pieces.push(wrapMark(id, several(body) ? `\\left[${body}\\right]${stepTex(T)}` : `${body}\\,${stepTex(T)}`));
  }
  return joinSigned(pieces);
}

/**
 * A transform made of delayed pieces, Σ e^(−sT) N_T(s) / D_T(s), each as one fraction
 * with its delay in the numerator: groups [{ T, num (real), lead, poles }].
 */
export function delayedTex(groups) {
  return joinSigned(groups.map((g) => {
    const top = g.num.findLast((x) => x !== 0) ?? 0, minus = top / g.lead < 0;
    const id = marks?.piece(g.T), den = id ? plainly(() => denTex(g.poles)) : denTex(g.poles);
    const N = polyTex((minus ? g.num.map((x) => -x) : g.num).map((x) => x / g.lead));
    const lifted = !g.T ? N : N === "1" ? delayTex(g.T) : several(N) ? `\\left(${N}\\right)${delayTex(g.T)}` : `${N}\\,${delayTex(g.T)}`;
    return wrapMark(id, (minus ? "-" : "") + (g.poles.length ? `\\frac{${lifted}}{${den}}` : lifted));
  }));
}
/** The same, each piece as its polynomial part and partial fractions: groups [{ T, imp, poles }]. */
export function delayedPartsTex(groups) {
  return joinSigned(groups.map((g) => {
    const id = marks?.piece(g.T), parts = id ? plainly(() => partsTex(g.imp, g.poles)) : partsTex(g.imp, g.poles), bare = unmark(parts);
    if (!g.T) return wrapMark(id, parts);
    if (bare === "1" || bare === "-1") return wrapMark(id, (bare === "-1" ? "-" : "") + delayTex(g.T));
    if (several(parts)) return wrapMark(id, `${delayTex(g.T)}\\left(${parts}\\right)`);
    const m = minusOf(parts);
    return wrapMark(id, m ? `-${delayTex(g.T)}\\,${m.open}${m.rest}` : `${delayTex(g.T)}\\,${parts}`);
  }));
}

/**
 * Partial fractions the way they are done by hand: one unknown per term, both sides
 * multiplied by the denominator, coefficients of each power of s equated, and the
 * system's solution. For a proper N/(lead · Π (s − p)^m) whose poles are real (any
 * multiplicity) or simple complex pairs, with 2 to 5 unknowns; otherwise null.
 * The solution comes from the poles' residues, and is checked against the system.
 */
export const equateTex = (rest, lead, poles) => equate(rest, lead, poles)?.tex ?? null;
/** The same as { tex, values }, with the value of each unknown in order. */
export function equate(rest, lead, poles) {
  const top = poles.filter((p) => p.s.im >= 0);
  if (top.some((p) => p.s.im > 0 && p.mult > 1)) return null;
  const rmul = (a, b) => { const o = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };
  const rpow = (a, k) => { let r = [1]; for (let i = 0; i < k; i++) r = rmul(r, a); return r; };
  const fs = plainly(() => factors(poles)).map((f, i) => ({ ...f, id: null, term: termOf(top[i].s), poly: top[i].s.im === 0 ? [-top[i].s.re, 1] : [top[i].s.re ** 2 + top[i].s.im ** 2, -2 * top[i].s.re, 1], p: top[i] }));
  // the factors other than f, and f to the power left over, as a polynomial and as TeX
  const rest_ = (f, keep) => {
    const list = fs.map((g) => (g === f ? { ...g, pow: keep } : g)).filter((g) => g.pow > 0);
    return { poly: list.reduce((a, g) => rmul(a, rpow(g.poly, g.pow)), [1]), tex: list.map((g) => (g.atom ? g.inner : `(${g.inner})`) + (g.pow > 1 ? `^{${g.pow}}` : "")).join("") };
  };
  const names = "ABCDEFG", unknowns = [];
  for (const f of fs) {
    const p = f.p;
    if (p.s.im === 0) {
      for (let j = 1; j <= f.pow; j++) {
        const name = names[unknowns.length], other = rest_(f, f.pow - j);
        unknowns.push({ name, value: p.res[j - 1].re, basis: other.poly, frac: `\\frac{${name}}{${product([{ ...f, pow: j }])}}`, times: name + other.tex, id: f.term });
      }
    } else {
      const B = names[unknowns.length], Cn = names[unknowns.length + 1], other = rest_(f, 0), A = tidy(p.res[0]);
      const pair = `${B}s + ${Cn}`, frac = `\\frac{${pair}}{${f.inner}}`, times = `(${pair})${other.tex}`;
      unknowns.push({ name: B, value: 2 * A.re, basis: rmul(other.poly, [0, 1]), frac, times, pair: true, id: f.term });
      unknowns.push({ name: Cn, value: constantOf(A, p.s), basis: other.poly, skip: true, id: f.term });
    }
  }
  if (unknowns.length < 2 || unknowns.length > 5) return null;
  const deg = unknowns[0].basis.length, N = tidyPoly(Array.from({ length: deg }, (_, k) => (rest[k] ?? 0) / lead));
  // the solution must satisfy the system it is shown with, each equation at its own size
  for (let k = 0; k < deg; k++) {
    const terms = unknowns.map((u) => u.value * (u.basis[k] ?? 0)), size = terms.reduce((m, x) => Math.max(m, Math.abs(x)), Math.abs(N[k]));
    if (Math.abs(terms.reduce((a, b) => a + b, 0) - N[k]) > 1e-8 * size) return null;
  }
  const shown = unknowns.filter((u) => !u.skip);
  const rows = [];
  for (let k = deg - 1; k >= 0; k--) {
    const left = sum(unknowns.map((u) => ({ k: u.basis[k] ?? 0, body: u.name })));
    if (left !== "0") rows.push(`${left} &= ${num(N[k])}`);
  }
  // neighbours of the same term share a mark here too
  const runs = [];
  for (const u of unknowns) { const text = `${u.name} = ${num(u.value)}`, last = runs.at(-1); if (last && u.id && last.id === u.id) last.texts.push(text); else runs.push({ id: u.id, texts: [text] }); }
  const solved = runs.map((r) => wrapMark(r.id, r.texts.join(",\\quad "))).join(",\\quad ");
  const each = (key) => signed(shown.map((u) => ({ id: u.id, tex: u[key] })));
  const tex = [
    `\\begin{aligned}`,
    `\\frac{${polyTex(N)}}{${plainly(() => denTex(poles))}} &= ${each("frac")}\\\\`,
    `${polyTex(N)} &= ${each("times")}\\\\`,
    `&\\left\\{\\begin{aligned}${rows.join("\\\\")}\\end{aligned}\\right.\\\\`,
    `&${solved}`,
    `\\end{aligned}`,
  ].join("");
  return { tex, values: unknowns.map((u) => u.value) };
}

// The constant C of (Bs + C) for a conjugate pair with residue A at p: −2 Re(A p̄), zero
// when its two halves cancel.
function constantOf(A, p) {
  const v = mul(A, conj(p)).re;
  return Math.abs(v) <= 1e-10 * abs(A) * abs(p) ? 0 : -2 * v;
}

/** A polynomial part (the impulses' transform) and then the partial fractions. */
export function partsTex(imp, poles) {
  const head = imp.some((d) => d) ? polyTex(imp) : "", tail = poles.length ? fractionsTex(poles) : "";
  if (!tail || tail === "0") return head || "0";
  if (!head) return tail;
  const m = minusOf(tail);
  return `${head} ${m ? m.open + "- " + m.rest : "+ " + tail}`;
}

/** Partial fractions, with each conjugate pair of simple terms combined into a real one. */
export function fractionsTex(poles) {
  const pieces = [];
  for (const p of poles) {
    if (p.s.im < 0) continue;
    p.res.forEach((res, j) => {
      const A = tidy(res);
      if (abs(A) === 0) return;
      const id = termOf(p.s), den = plainly(() => product(factors([{ s: p.s, mult: j + 1 }])));
      if (p.s.im === 0) { pieces.push({ id, neg: A.re < 0, tex: `\\frac{${mag(A.re)}}{${den}}` }); return; }
      if (j === 0) {
        // A/(s − p) + Ā/(s − p̄) = (2Re(A) s − 2Re(A p̄)) / (s² − 2σs + |p|²)
        let top = [constantOf(A, p.s), 2 * A.re];
        const lead = top[1] || top[0];
        if (lead < 0) top = top.map((v) => -v);
        pieces.push({ id, neg: lead < 0, tex: `\\frac{${polyTex(top)}}{${den}}` });
        return;
      }
      // repeated complex poles: left as the conjugate pair they are
      const away = (s) => (s.re === 0 ? `s ${s.im < 0 ? "+" : "-"} ${cplx({ re: 0, im: Math.abs(s.im) })}` : `s - (${cplx(s)})`);
      const one = (a, s) => `\\frac{${cplx(a)}}{(${away(s)})^{${j + 1}}}`;
      pieces.push({ id, neg: false, tex: `${one(A, p.s)} + ${one(conj(A), conj(p.s))}` });
    });
  }
  if (!pieces.length) return "0";
  return signed(pieces);
}

const yTex = (k, arg = "") => (k <= 3 ? "y" + "'".repeat(k) : `y^{(${k})}`) + arg;

/** Σ a_k y^(k) = g(t). */
export function odeTex(coefs, forcing) {
  const parts = [];
  for (let k = coefs.length - 1; k >= 0; k--) parts.push({ k: coefs[k], body: yTex(k) });
  return `${sum(parts)} = ${signalTex(forcing)}`;
}
/** y(0) = …, y'(0) = …; at 0⁻ (just before an impulse) when before is set. */
export const icsTex = (ics, before = false) => ics.map((v, k) => `${yTex(k, before ? "(0^-)" : "(0)")} = ${num(v)}`).join(",\\quad ");

/**
 * The equation after transforming both sides, with the initial values written in:
 * each a_k y^(k) becomes a_k [ s^k Y(s) − (the initial-value polynomial) ]. id is the
 * term the left side belongs to, when its poles are all one term's.
 */
export function transformedTex(coefs, ics, rhsTex, id = null) {
  const pieces = [];
  for (let k = coefs.length - 1; k >= 0; k--) {
    const a = coefs[k];
    if (a === 0) continue;
    const init = [];
    for (let j = 0; j < k; j++) init[k - 1 - j] = ics[j] ?? 0;
    const sY = (k === 0 ? "" : k === 1 ? "s" : `s^{${k}}`) + "Y(s)";
    const has = init.some((v) => v !== 0);
    const initTex = has ? polyTex(init) : "";
    const inner = !has ? sY : `${sY} - ${init.filter((v) => v !== 0).length > 1 || /^-/.test(initTex) ? `\\left(${initTex}\\right)` : initTex}`;
    const m = mag(a), body = m === "1" ? (has && pieces.length ? `\\left[${inner}\\right]` : inner) : `${m}${has ? `\\left[${inner}\\right]` : inner}`;
    pieces.push((pieces.length ? (a < 0 ? " - " : " + ") : a < 0 ? "-" : "") + body);
  }
  return `${wrapMark(marks && id, pieces.join(""))} = ${rhsTex}`;
}

// ── what was typed, set as maths (the preview under the input box) ──
const NAMES = { e: "e", pi: "\\pi", t: "t", s: "s" };
const isSum = (n) => n.t === "bin" && (n.op === "+" || n.op === "-");
const wrap = (n, on) => (on ? `\\left(${astTex(n)}\\right)` : astTex(n));
export function astTex(n) {
  switch (n.t) {
    case "num": return String(n.v).replace(/e([+-]?\d+)/, "\\times10^{$1}");
    case "var": return NAMES[n.name];
    case "y": return yTex(n.order);
    case "neg": return "-" + wrap(n.a, isSum(n.a));
    case "call":
      if (n.fn === "sqrt") return `\\sqrt{${astTex(n.arg)}}`;
      if (n.fn === "exp") return `e^{${astTex(n.arg)}}`;
      if (n.fn === "u") return `u(${astTex(n.arg)})`;
      if (n.fn === "delta") return `\\delta${n.order <= 2 ? "'".repeat(n.order) : `^{(${n.order})}`}\\left(${astTex(n.arg)}\\right)`;
      if (n.fn === "diff") return `\\frac{d}{dt}\\left[${astTex(n.arg)}\\right]`;
      if (n.fn === "int") return `\\int_{0^-}^{t}\\left[${astTex(n.arg).replace(/(?<![a-z\\])t(?![a-z])/g, "\\tau")}\\right]d\\tau`;
      if (n.fn === "conv") return `\\left(${astTex(n.arg)}\\right) * \\left(${astTex(n.arg2)}\\right)`;
      return `\\${n.fn}\\left(${astTex(n.arg)}\\right)`;
    case "bin": {
      const { a, b } = n;
      if (n.op === "+") return `${astTex(a)} + ${astTex(b)}`;
      if (n.op === "-") return `${astTex(a)} - ${wrap(b, isSum(b))}`;
      if (n.op === "/") return `\\frac{${astTex(a)}}{${astTex(b)}}`;
      if (n.op === "^") {
        const simple = a.t === "num" || a.t === "var" || a.t === "y";
        return `${simple ? astTex(a) : `\\left(${astTex(a)}\\right)`}^{${astTex(b)}}`;
      }
      if (a.t === "neg" && !a.paren) return "-" + astTex({ t: "bin", op: "*", a: a.a, b });
      const left = wrap(a, isSum(a) || a.t === "neg"), right = wrap(b, isSum(b) || b.t === "neg");
      const digits = /^[\d.]/.test(right) || (b.t === "bin" && b.op === "^" && b.a.t === "num");
      const tight = a.t === "num" && !digits && (b.t === "var" || b.t === "y" || b.t === "call" || (b.t === "bin" && b.op === "^"));
      return left + (digits ? " \\cdot " : tight ? "" : "\\,") + right;
    }
  }
  return "";
}

// ── plain text ──
/** A number to a few significant figures, without an exponent where one isn't needed. */
export function fmt(x, sig = 3) {
  if (!Number.isFinite(x)) return x > 0 ? "∞" : x < 0 ? "−∞" : "?";
  if (x === 0) return "0";
  const a = Math.abs(x);
  const s = a >= 1e5 || a < 1e-3 ? x.toExponential(sig - 1).replace("e", "×10^").replace("+", "") : String(Number(x.toPrecision(sig)));
  return s.replace("-", "−");
}
// ── numbers as TeX, for labels that change as something is dragged ──
/** A number to a few significant figures. Anything below `zero` in size is zero: what is
 *  roundoff depends on the size of what it is read from. */
export function texNum(x, sig = 3, zero = 1e-12) {
  if (!Number.isFinite(x)) return x > 0 ? "\\infty" : x < 0 ? "-\\infty" : "?";
  const r = Number(x.toPrecision(sig)), a = Math.abs(r);
  if (Math.abs(x) < zero || r === 0) return "0";
  return a >= 1e5 || a < 1e-3 ? power(r, false) : String(r);
}
/** A time within a window tMax long: two decimals, or as many as a short window needs. */
export function texTime(t, tMax) {
  if (tMax >= 1) return t.toFixed(tMax >= 100 ? 1 : 2);
  const e = Math.floor(Math.log10(tMax) + 1e-9);
  return e >= -3 ? t.toFixed(2 - e) : t === 0 ? "0" : `${(t / 10 ** e).toFixed(2)}\\times10^{${e}}`;
}
/** A complex number with fixed decimals: 0.06 + 0.78i. One too small for them to show
 *  (but not zero) gets significant figures instead. */
export function texComplex(z, places = 2) {
  const size = abs(z);
  if (size > 1e-15 && size < 0.5 * 10 ** -places) {
    const zero = 1e-3 * size, im_ = texNum(Math.abs(z.im), 2, zero);
    return `${texNum(z.re, 2, zero)} ${z.im < 0 && im_ !== "0" ? "-" : "+"} ${im_}i`;
  }
  const re = z.re.toFixed(places), im = Math.abs(z.im).toFixed(places);
  return `${/^-0\.?0*$/.test(re) ? re.slice(1) : re} ${z.im < 0 ? "-" : "+"} ${im}i`;
}
