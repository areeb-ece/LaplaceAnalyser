// Where a long line of maths may be broken. Pure: rowsOf() takes a step's TeX apart into
// rows, piecesOf() a row into pieces that may each start a new line, and breakRow()
// chooses the breaks once the pieces have been measured. Put back together the pieces are
// the row, so a line break changes nothing that is written.

const closing = (s, i) => { // s[i] is "{": the index after the matching "}"
  let depth = 0;
  for (; i < s.length; i++) { if (s[i] === "\\") i++; else if (s[i] === "{") depth++; else if (s[i] === "}" && !--depth) return i + 1; }
  return i;
};
const CLASS = "\\htmlClass{";
/** The end of the token at i: a command, a braced group, or one character. */
function tokenEnd(s, i) {
  if (s[i] === "{") return closing(s, i);
  if (s[i] !== "\\") return i + 1;
  const name = /^\\(?:[a-zA-Z]+|.)/.exec(s.slice(i))[0];
  return i + name.length;
}
// walk(s, see): see(token, index) for each token outside every bracket, group, \left…\right
// and \begin…\end. What is inside those is passed over.
function walk(s, see) {
  let depth = 0;
  for (let i = 0; i < s.length; ) {
    const end = tokenEnd(s, i), tok = s.slice(i, end);
    if (tok === "\\begin" || tok === "\\left" || tok === "(") depth++;
    if (!depth) see(tok, i, end);
    if (tok === "\\end" || tok === "\\right" || tok === ")") depth--;
    i = end;
  }
}
const inner = (s, env) => (s.startsWith(`\\begin{${env}}`) && s.endsWith(`\\end{${env}}`) ? s.slice(env.length + 8, -(env.length + 6)) : null);
function splitRows(s) {
  const cuts = [], out = [];
  walk(s, (tok, i, end) => { if (tok === "\\\\") cuts.push([i, end]); });
  let from = 0;
  for (const [a, b] of [...cuts, [s.length, s.length]]) { out.push(s.slice(from, a)); from = b; }
  return out;
}
// A row without its & signs. They come in pairs: the first of each lines rows up, and the
// second sets another equation apart from the one before it.
const plain = (row) => {
  const at = [];
  walk(row, (tok, i) => { if (tok === "&") at.push(i); });
  return [-1, ...at].map((i, k) => { const part = row.slice(i + 1, at[k] ?? row.length); return k && k % 2 === 0 ? `\\quad ${part.trim()}` : part; }).join("").trim();
};
const SYSTEM = "\\left\\{\\begin{aligned}";
/**
 * The rows of a step: [{ tex, system }]. A system of equations, which the step stacks
 * behind a brace, becomes one row that lists them.
 */
export function rowsOf(tex) {
  const body = inner(tex.trim(), "aligned");
  if (body === null) return [{ tex, system: false }];
  return splitRows(body).map((row) => {
    const t = plain(row);
    if (!t.startsWith(SYSTEM)) return { tex: t, system: false };
    return { tex: splitRows(t.slice(SYSTEM.length, t.lastIndexOf("\\end{aligned}"))).map(plain).join(",\\quad "), system: true };
  });
}

/**
 * The pieces of a row, [{ tex, at }], with at saying what a line that starts there starts
 * with: "" (the row itself), "list" (the next of several things), "rel" (an equals sign)
 * or "bin" (a plus or a minus). A mark (\htmlClass) round several pieces goes round each.
 */
export function piecesOf(row) {
  const out = [{ tex: "", at: "" }];
  let fresh = true; // nothing yet that a minus sign could be subtracted from
  (function read(s, wrap) {
    const add = (t) => { const p = out.at(-1); if (wrap && p.open === wrap) p.tex = p.tex.slice(0, -1) + t + "}"; else { p.tex += wrap ? wrap.head + t + "}" : t; p.open = wrap; } };
    const cut = (at) => { if (out.at(-1).tex.trim()) out.push({ tex: "", at }); else out.at(-1).at ||= at; };
    let depth = 0, comma = false;
    for (let i = 0; i < s.length; ) {
      if (!depth && !wrap && s.startsWith(CLASS, i)) {
        const a = closing(s, i + CLASS.length - 1), b = closing(s, a);
        read(s.slice(a + 1, b - 1), { head: s.slice(i, a) + "{" });
        i = b;
        continue;
      }
      const end = tokenEnd(s, i), tok = s.slice(i, end);
      if (tok === "\\begin" || tok === "\\left" || tok === "(") depth++;
      if (!depth && tok === "=") { cut("rel"); add(tok); fresh = true; }
      else if (!depth && (tok === "+" || tok === "-")) { if (!fresh) cut("bin"); add(tok); fresh = true; }
      else {
        add(tok);
        if (tok.trim() && !/^\\[,;]$/.test(tok)) fresh = false;
        if (!depth && comma && tok === "\\quad") { cut("list"); fresh = true; }
      }
      if (tok.trim()) comma = !depth && tok === ",";
      if (tok === "\\end" || tok === "\\right" || tok === ")") depth--;
      i = end;
    }
  })(row, null);
  return out.filter((p) => p.tex.trim()).map(({ tex, at }, i) => ({ tex, at: i ? at : "" }));
}

/**
 * Choose the breaks. Each piece has its left and right edge, x0 and x1, as measured on one
 * long line. Breaks come before an equals sign first, then before a plus or a minus; a
 * line that carries on starts under the first right-hand side.
 * Returns [{ from, to, indent }], to not included.
 */
export function breakRow(pieces, width) {
  const n = pieces.length, left = pieces[0]?.x0 ?? 0, many = pieces.filter((p) => p.at === "list").length > 1 || (pieces.some((p) => p.at === "list") && pieces.filter((p) => p.at === "rel").length > 1);
  if (!n || pieces[n - 1].x1 - left <= width) return [{ from: 0, to: n, indent: 0 }];
  const rel = pieces.findIndex((p) => p.at === "rel"), rhs = rel > 0 ? pieces[rel].x0 - left + pieces[rel].lead : 0;
  const hang = many ? 0 : rhs > 0 && rhs < width * 0.4 ? rhs : Math.min(28, width * 0.08);
  const lines = [{ from: 0, to: 0, indent: 0 }], last = () => lines.at(-1);
  const fits = (to) => pieces[to - 1].x1 - pieces[last().from].x0 + last().indent <= width;
  const turn = (i, indent = hang) => { if (last().to > last().from) lines.push({ from: i, to: i, indent: Math.max(0, Math.min(indent, width - (pieces[i].x1 - pieces[i].x0))) }); };
  const until = (i, ...kinds) => { let j = i + 1; while (j < n && !kinds.includes(pieces[j].at)) j++; return j; };
  for (let i = 0; i < n; ) {
    const item = until(i, "list");
    if (pieces[i].at === "list" && !fits(item)) turn(i);
    if (fits(item)) { last().to = item; i = item; continue; }
    // one thing that is too long for a line: an equals sign at a time, then a term at a time
    for (let first = true; i < item; ) {
      const side = Math.min(item, until(i, "rel", "list"));
      if (pieces[i].at === "rel") { if (!first && !fits(side)) turn(i); first = false; }
      for (; i < side; i++) { if (pieces[i].at !== "rel" && !fits(i + 1)) turn(i); else if (pieces[i].at === "rel" && !fits(i + 1)) turn(i); last().to = i + 1; }
    }
  }
  return lines;
}

// The factors of a product: a new one starts at each bracket outside every other, and at
// each mark.
function factorsOf(s) {
  const cuts = [0];
  let depth = 0;
  for (let i = 0; i < s.length; ) {
    const mark = s.startsWith(CLASS, i), end = mark ? closing(s, closing(s, i + CLASS.length - 1)) : tokenEnd(s, i), tok = s.slice(i, end), opens = tok === "(" || tok === "\\left" || tok === "\\begin";
    if ((opens || mark) && !depth && i) cuts.push(i);
    if (opens) depth++; else if (tok === ")" || tok === "\\right" || tok === "\\end") depth--;
    i = end;
  }
  return cuts.map((from, k) => s.slice(from, cuts[k + 1] ?? s.length));
}
// A sum or a product on two lines, as near halfway as it will go. Unchanged if it is short.
function onTwo(s) {
  let parts = piecesOf(s).map((p) => p.tex);
  if (parts.length < 3) parts = parts.length === 1 ? factorsOf(s) : [s];
  if (parts.length < 2 || s.length < 30) return s;
  const half = parts.join("").length / 2;
  let k = 1, run = parts[0].length;
  while (k < parts.length - 1 && run + parts[k].length / 2 < half) run += parts[k++].length;
  return `\\begin{gathered}${parts.slice(0, k).join("")}\\\\{}${parts.slice(k).join("")}\\end{gathered}`;
}
/** A piece with a fraction too long for a line, its top and its bottom on two lines each; or null. */
export function splitFraction(piece) {
  const i = piece.indexOf("\\frac{");
  if (i < 0) return null;
  const a = i + 5, b = closing(piece, a), c = closing(piece, b), top = piece.slice(a + 1, b - 1), low = piece.slice(b + 1, c - 1);
  const out = `${piece.slice(0, a)}{${onTwo(top)}}{${onTwo(low)}}${piece.slice(c)}`;
  return out === piece ? null : out;
}
