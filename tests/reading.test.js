// What the page says about a model in words: the verdict, the reasons, a pole's numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { analyse, evalTransformAt, evalSignal } from "../js/lib/analyse.js";
import { verdict, why, onPole, noteOf, fadeOf, aloud, spoken, startTime, simplest, sameTex } from "../js/lib/reading.js";
import { PRESETS } from "../js/lib/presets.js";

const fn = (fn) => { const m = analyse({ mode: "function", fn }); assert.ok(m.ok, m.message); return m; };
const at = (re, im = 0) => ({ re, im });
const settled = (model, s) => verdict(model, s, evalTransformAt(model, s));

test("the verdict, either side of the line and on it", () => {
  const cos = fn("cos(t)");
  assert.equal(settled(cos, at(0.5, 1)), "Converges");
  assert.equal(verdict(cos, at(0.01, 0), at(0, 0)), "Converging slowly", "not there yet by the end of the window");
  assert.equal(settled(cos, at(-0.3, 1)), "Diverges");
  assert.equal(settled(cos, at(0, 2)), "Never settles");
  assert.equal(settled(cos, at(0, 1)), "Diverges", "on a pole");
  assert.equal(settled(fn("t"), at(0, 2)), "Diverges", "on the line, with a repeated pole there");
  assert.equal(settled(fn("delta(t)"), at(-50, 3)), "Converges", "an impulse converges everywhere");
});

test("why, in words that agree with the verdict", () => {
  const f = fn("e^(-0.5t) sin(3t)");
  assert.match(why(f, at(0.5, 2)), /shrinks like \$e\^\{-0\.5t\}\$, and .* shrinks like \$e\^\{-0\.5t\}\$\. Their product shrinks like \$e\^\{-t\}\$/);
  assert.match(why(f, at(-2, 2)), /product grows like \$e\^\{1\.5t\}\$/);
  assert.match(why(f, at(-0.5, 2)), /keeps its size, so the sum goes round for ever/);
  assert.match(why(f, at(-0.5, 3)), /keeps pushing one way/);
  assert.match(why(fn("t"), at(0, 2)), /product grows like \$t\$/);
  assert.match(why(fn("delta(t)"), at(0, 0)), /over at \$t = 0\$/);
  assert.match(why(fn("u(t) - u(t - 2)"), at(0, 0)), /stops after \$t = 2\$/);
  // the sentence and the verdict never disagree, at any point, for any example
  for (const p of PRESETS) {
    const m = analyse(p.input), edge = Number.isFinite(m.roc) ? m.roc : 0;
    for (const re of [edge - 1, edge - 0.1, edge + 0.1, edge + 1]) {
      const s = at(re, 0.37), words = why(m, s), says = settled(m, s);
      if (!Number.isFinite(m.roc)) { assert.equal(says, "Converges", p.id); continue; }
      assert.equal(/product shrinks/.test(words), says === "Converges", `${p.id} at ${re}: ${says}, but ${words}`);
      assert.ok(!/NaN|undefined|Infinity/.test(words), words);
    }
  }
});

test("what each number in a pole does", () => {
  const [q] = fn("e^(-0.5t) sin(3t)").picks;
  assert.deepEqual(noteOf(q), ["poles $-0.5 \\pm 3i$", "the $-0.5$ is the decay, the $3$ is the wiggle"]);
  assert.match(fadeOf(q), /dies away like \$e\^\{-0\.5t\}\$/);
  assert.deepEqual(noteOf(fn("cos(t)").picks[0]), ["poles $\\pm i$", "no decay; it wiggles at $1$"]);
  assert.match(noteOf(fn("t").picks[0])[0], /pole \$0\$ \(\$\\times 2\$\)/);
  assert.match(noteOf(fn("e^(2t)").picks[0])[1], /growth/);
  for (const p of PRESETS) for (const pick of analyse(p.input).picks) {
    const said = spoken(pick);
    assert.ok(!/[\\{}$^_]|NaN|undefined/.test(said), `${p.id}: ${said}`);
  }
  assert.equal(aloud("-e^{-t}\\,\\cos(3t)"), "minus e to the minus t cos 3 t");
});

test("on a pole, and close to one", () => {
  const f = fn("cos(t)");
  assert.ok(onPole(f, at(0, 1)) && onPole(f, at(0, -1)));
  assert.ok(!onPole(f, at(0, 1.001)));
});

test("an input in its simplest form, and whether that is what was typed", () => {
  const same = (input) => { const m = analyse(input); return sameTex(simplest(m), m.typed); };
  assert.ok(same({ mode: "rational", rational: "1/(s + 1)" }));
  assert.ok(!same({ mode: "rational", rational: "1/(s^(2 + 4))" }));
  assert.ok(same({ mode: "function", fn: "cos(t)" }));
  for (const p of PRESETS) assert.ok(simplest(analyse(p.input)).length, p.id);
});

test("time starts inside the window, where the signal has something to show", () => {
  for (const p of PRESETS) {
    const m = analyse(p.input), tMax = p.tMax ?? m.tWindow, t = startTime(m, tMax);
    assert.ok(t > 0 && t < tMax, `${p.id}: ${t} of ${tMax}`);
    assert.ok(Number.isFinite(evalSignal(m, t)), p.id);
  }
});
