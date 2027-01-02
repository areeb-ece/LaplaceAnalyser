// Which part of each step came from which pole, and that marking it changes nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { analyse, evalSignal } from "../js/lib/analyse.js";
import { evalTerm } from "../js/lib/terms.js";
import { unmark } from "../js/lib/tex.js";
import { PRESETS } from "../js/lib/presets.js";

const models = PRESETS.map((p) => [p.id, analyse(p.input)]);
const idsIn = (tex) => new Set([...tex.matchAll(/\\htmlClass\{pk pk-(\w+)\}/g)].map((m) => m[1]));

test("a marked step, with its marks taken out, is the step", () => {
  for (const [id, model] of models) for (const step of model.steps) assert.equal(unmark(step.mark ?? step.tex), step.tex, `${id}: ${step.title}`);
});

test("a mark is a class and nothing else, and names a term there is", () => {
  for (const [id, model] of models) {
    const known = new Set(model.picks.map((q) => q.id));
    for (const step of model.steps) {
      assert.ok(!/\\html(?!Class\{pk pk-)|\\href|\\url|\\includegraphics/.test(step.mark ?? ""), `${id}: ${step.title}`);
      for (const pk of idsIn(step.mark ?? "")) assert.ok(known.has(pk), `${id}: ${step.title} marks ${pk}`);
    }
  }
});

test("every term can be picked somewhere in the working", () => {
  for (const [id, model] of models) {
    const seen = new Set(model.steps.flatMap((s) => [...idsIn(s.mark ?? "")]));
    for (const q of model.picks) assert.ok(seen.has(q.id), `${id}: ${q.id} (${q.tex})`);
  }
});

test("the terms add up to the signal", () => {
  for (const [id, model] of models) {
    if (!model.picks.length) continue;
    let size = 0;
    const at = Array.from({ length: 23 }, (_, i) => ((i + 0.37) * model.tWindow) / 23), whole = at.map((t) => evalSignal(model, t));
    for (const v of whole) size = Math.max(size, Math.abs(v));
    at.forEach((t, i) => {
      const sum = model.picks.reduce((a, q) => a + evalTerm(q, t), 0);
      assert.ok(Math.abs(sum - whole[i]) <= 1e-7 * (1 + size), `${id} at ${t}: ${sum} against ${whole[i]}`);
    });
  }
});
