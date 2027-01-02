// Breaking a long line of maths: what is written stays the same, and each line fits.
import test from "node:test";
import assert from "node:assert/strict";
import { rowsOf, piecesOf, breakRow, splitFraction } from "../js/lib/lines.js";
import { analyse } from "../js/lib/analyse.js";
import { unmark } from "../js/lib/tex.js";
import { PRESETS } from "../js/lib/presets.js";

const same = (tex) => unmark(tex).replace(/\s+/g, "");

test("the pieces of every row of every example, put together, are the row", () => {
  for (const p of PRESETS) for (const step of analyse(p.input).steps) for (const row of rowsOf(step.mark ?? step.tex)) {
    const pieces = piecesOf(row.tex);
    assert.ok(pieces.length, `${p.id}: ${step.title}`);
    assert.equal(same(pieces.map((x) => x.tex).join("")), same(row.tex), `${p.id}: ${step.title}`);
    assert.ok(!/(^|[^\\])&/.test(row.tex.replace(/\\begin\{(\w+)\}.*?\\end\{\1\}/gs, "")), `${p.id}: an & left over in ${row.tex}`);
    for (const x of pieces) assert.equal((x.tex.match(/(?<!\\)\{/g) ?? []).length, (x.tex.match(/(?<!\\)\}/g) ?? []).length, `balanced: ${x.tex}`);
  }
});

test("rows of an aligned step, and the equations of a system", () => {
  assert.deepEqual(rowsOf("a = b"), [{ tex: "a = b", system: false }]);
  assert.deepEqual(rowsOf("\\begin{aligned}a &= b\\\\c &= \\frac{d}{e}\\end{aligned}").map((r) => r.tex), ["a = b", "c = \\frac{d}{e}"]);
  const [, sys] = rowsOf("\\begin{aligned}&x\\\\&\\left\\{\\begin{aligned}A + B &= 1\\\\3A &= 2\\end{aligned}\\right.\\end{aligned}");
  assert.equal(sys.system, true);
  assert.match(sys.tex, /A \+ B = 1,\\quad 3A = 2/);
  // in one with two columns, the second equation of a row is set apart, not run on
  assert.match(rowsOf("\\begin{aligned}A &= 1 & B &= 2\\end{aligned}")[0].tex, /A\s*= 1\s*\\quad B\s*= 2/);
});

test("a break comes before = + or −, never inside brackets, a fraction or an exponent", () => {
  assert.deepEqual(piecesOf("f(t) = -e^{-t} + 2(a + b) - \\frac{1 + x}{2 - y}").map((p) => [p.tex.trim(), p.at]), [["f(t)", ""], ["= -e^{-t}", "rel"], ["+ 2(a + b)", "bin"], ["- \\frac{1 + x}{2 - y}", "bin"]]);
  // a mark round two terms goes round each of them
  const marked = piecesOf("y = \\htmlClass{pk pk-p0}{a + b} + c");
  assert.deepEqual(marked.map((p) => unmark(p.tex).trim()), ["y", "= a", "+ b", "+ c"]);
  assert.ok(marked.slice(1, 3).every((p) => p.tex.includes("\\htmlClass{pk pk-p0}{")));
});

test("the lines chosen cover the row, in order, and fit", () => {
  const row = (widths, ats) => { let x = 0; return widths.map((w, i) => ({ x0: x, x1: (x += w), at: ats[i], lead: ats[i] === "rel" ? 20 : 0 })); };
  const pieces = row([40, 120, 90, 90, 110, 70], ["", "rel", "bin", "bin", "rel", "bin"]);
  for (const width of [200, 260, 340, 600]) {
    const lines = breakRow(pieces, width);
    assert.equal(lines[0].from, 0);
    assert.equal(lines.at(-1).to, pieces.length);
    lines.forEach((l, i) => {
      if (i) assert.equal(l.from, lines[i - 1].to);
      assert.ok(l.indent + pieces[l.to - 1].x1 - pieces[l.from].x0 <= width, `line ${i} at ${width}`);
    });
  }
  assert.equal(breakRow(pieces, 600).length, 1, "a row that fits isn't broken");
  // an indent gives way to a piece that would only fit without it
  const tight = breakRow(row([60, 130, 195], ["", "rel", "bin"]), 200);
  assert.ok(tight.at(-1).indent <= 5);
});

test("a fraction too long for a line is split inside, top and bottom, and nothing is lost", () => {
  const two = splitFraction("= \\frac{400s + 2000}{s(s^{2} + 1.304s + 8.416)(s^{2} + 10.7s + 237.6)}");
  assert.match(two, /gathered/);
  const flat = two.replace(/\\begin\{gathered\}|\\end\{gathered\}|\\\\\{\}/g, "");
  assert.equal(same(flat).replace(/[{}]/g, ""), same("= \\frac{400s + 2000}{s(s^{2} + 1.304s + 8.416)(s^{2} + 10.7s + 237.6)}").replace(/[{}]/g, ""));
  assert.equal(splitFraction("= \\frac{1}{s + 1}"), null, "a short one is left alone");
  assert.equal(splitFraction("= a"), null);
});
