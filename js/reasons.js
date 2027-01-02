// The left page of The integral: the point s, the verdict, why, and F(s). On a first
// visit, three sentences and one thing to do stand there instead.
import { h } from "./ui.js";
import { tex, prose, tint } from "./math.js";
import { verdictAt, valueTex } from "./figures.js";
import { why, onPole, transformTex } from "./lib/reading.js";
import { evalTransformAt } from "./lib/analyse.js";
import { convergence } from "./lib/integrate.js";

const S = tint("probe", "s");

export function createReasons(store, actions) {
  const { state } = store;
  // ── s, as two numbers: the exact way to place it ──
  const field = (key, label) => h("input", { class: "num", type: "number", step: "0.05", id: key === "re" ? "probeRe" : "probeIm", "aria-label": label, "aria-describedby": "probeBad" });
  const re = field("re", "Real part of s"), im = field("im", "Imaginary part of s"), bad = h("p", { class: "error", id: "probeBad", role: "alert", hidden: true });
  const sbox = h("div", { class: "sbox" }, tex(h("span"), `${S} =`), re, tex(h("span"), "+"), im, tex(h("span"), "i"));
  const read = () => {
    const wrong = [re, im].map((b) => b.value.trim() === "" || !Number.isFinite(Number(b.value)));
    [re, im].forEach((b, i) => b.setAttribute("aria-invalid", String(wrong[i])));
    bad.hidden = !wrong.includes(true);
    bad.textContent = bad.hidden ? "" : "That isn't a number, so s stays where it was.";
    if (bad.hidden) actions.setProbe(Number(re.value), Number(im.value));
  };
  for (const b of [re, im]) {
    b.addEventListener("input", read);
    b.addEventListener("blur", () => { if (!bad.hidden) { bad.hidden = true; for (const x of [re, im]) x.setAttribute("aria-invalid", "false"); } fill(); });
  }
  const fill = () => { for (const [b, v] of [[re, state.probe.re], [im, state.probe.im]]) if (b !== document.activeElement) b.value = String(Number(v.toPrecision(6))); };

  const word = h("p", { class: "word", "aria-live": "polite" }), reason = h("p"), formula = h("span", { class: "m" }), value = h("span", { class: "m" }), big = h("div", { class: "big" }, formula, value), never = h("p");
  const lines = h("section", { class: "lines", "aria-label": "Why" });

  // ── the first visit ──
  const two = () => h("button", { class: "ref", type: "button", on: { click: () => actions.pick("p0"), pointerenter: () => actions.hover("p0"), pointerleave: () => actions.hover(null) } });
  const def = h("p", { class: "eq" }), lead = h("p"), first = h("p", { class: "a" }), then = h("p", { class: "b" }), swap = h("div", { class: "swap" }, first, then);
  const intro = h("section", { class: "intro", "aria-label": "What this shows" }, lead, def, swap);
  let wrote = "";
  function writeIntro() {
    const phone = state.mode === "phone";
    if (wrote === state.mode) return;
    wrote = state.mode;
    prose(lead, phone ? `The Laplace transform $F(${S})$ multiplies $\\cos t$ by $e^{-${S}t}$ and adds up the result.` : `The Laplace transform multiplies $\\cos t$ by $e^{-${S}t}$ and adds up the result from $t = 0$ on.`);
    prose(first, `Drag $${S}$ across the dashed line and watch the ${phone ? "sum" : "integral"}.`);
    const ref = prose(two(), phone ? "the poles of $\\cos t$, at $\\pm i$" : "two poles, at $\\pm i$");
    then.replaceChildren(...(phone ? ["That line runs through ", ref, "."] : ["That line runs through ", ref, ". They are ", tex(h("span", { class: "m" }), "\\cos t"), " itself."]));
    def.hidden = phone;
  }

  let model = null;
  return {
    sbox, word, lines, intro, bad,
    /** What stands in the lines at this width: on a phone s and the verdict are above, beside the plane. */
    fillLines(phone) { lines.replaceChildren(...(phone ? [] : [sbox, bad, word]), reason, big, never); },
    update(s, dirty) {
      if (!["model", "probe", "page", "first", "layout", "time"].some((k) => dirty.has(k))) return;
      fill();
      const verdict = verdictAt(s), pole = onPole(s.model, s.probe), F = evalTransformAt(s.model, s.probe), cap = `${s.model.cap}(${S})`, phone = s.mode === "phone";
      if (word.textContent !== verdict) word.textContent = verdict;
      if (s.first) {
        writeIntro();
        if (!phone) { const ok = convergence(s.model, s.probe) === "converges"; prose(def, `$F(${S}) = \\displaystyle\\int_0^\\infty \\cos t\\;e^{-${S}t}\\,dt${ok ? ` = ${tint("exact", valueTex(F))}` : ""}$${ok ? "" : verdict === "Never settles" ? " never settles" : " diverges"}`); }
        swap.classList.toggle("met", !!s.met);
        first.setAttribute("aria-hidden", String(!!s.met));
        then.setAttribute("aria-hidden", String(!s.met));
        return;
      }
      prose(reason, why(s.model, s.probe, S));
      big.hidden = pole;
      if (model !== s.model) { model = s.model; tex(formula, `\\displaystyle ${tint("exact", `${s.model.cap}(s)`)} = ${transformTex(s.model)}`); }
      value.hidden = phone;
      if (!pole) tex(value, `= ${tint("exact", valueTex(F))}`);
      prose(never, pole ? `$${S}$ is on a pole${phone ? "." : `, where $${cap}$ blows up.`}` : convergence(s.model, s.probe) === "converges" ? "" : "The formula still gives a number, but the integral never reaches it.");
      never.hidden = !never.textContent;
    },
  };
}
