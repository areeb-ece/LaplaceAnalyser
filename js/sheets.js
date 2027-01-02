// The two sheets over the page: Examples, and Help.
import { h, sheet } from "./ui.js";
import { m, prose } from "./math.js";
import { PRESETS } from "./lib/presets.js";
import { analyse } from "./lib/analyse.js";

/** Every example by field, each with its maths and what it models. load(id) is called for the one chosen. */
export function createExamples(load) {
  const find = h("input", { class: "find", type: "search", "aria-label": "Search the examples", placeholder: "Search", autocomplete: "off", spellcheck: "false" });
  const list = h("div"), none = h("p", { role: "status" });
  let groups = null;
  const typedOf = (p) => p.input[{ function: "fn", rational: "rational", ode: "ode" }[p.input.mode]];
  // made when the sheet is first opened: eighty inputs to read and typeset
  function build() {
    const by = Map.groupBy ? Map.groupBy(PRESETS, (p) => p.group) : PRESETS.reduce((map, p) => map.set(p.group, [...(map.get(p.group) ?? []), p]), new Map());
    groups = [...by].map(([name, items]) => {
      const rows = items.map((p) => {
        const el = h("button", { class: "ex", type: "button", "data-id": p.id, on: { click: () => load(p.id) } }, h("span", { text: p.name }), m(analyse(p.input).typed ?? ""), prose(h("span", { class: "say" }), p.note));
        return { el, words: `${p.name} ${p.group} ${p.note} ${typedOf(p)}`.toLowerCase() };
      });
      const el = h("section", {}, h("h3", { text: name }), rows.map((r) => r.el));
      list.append(el);
      return { el, rows };
    });
  }
  function filter() {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const g of groups) {
      let some = false;
      for (const r of g.rows) { const on = words.every((w) => r.words.includes(w)); r.el.hidden = !on; some ||= on; }
      g.el.hidden = !some;
      any ||= some;
    }
    none.textContent = any ? "" : `No example has “${find.value.trim()}” in it.`;
  }
  find.addEventListener("input", filter);
  // Escape in a search field would only empty it; here it closes the sheet, as everywhere in it
  find.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); made.close(); } });
  const made = sheet("Examples", h("div", { class: "sheetbody" }, find, none, list), () => { if (!groups) build(); find.value = ""; filter(); find.focus(); });
  return made;
}

// What can be typed, what each kind takes, and the keys. Maths between $ signs.
const HELP = [
  ["In the box", [
    ["/", "Starts a fraction. What stands just before it goes on top; select more first to put all of it there."],
    ["^", "Starts a power. Everything typed next is raised, until you step out."],
    ["Space or →", "Steps out of a power or a fraction. ↑ and ↓ go between the top and the bottom."],
    ["(", "Brings its closing bracket with it, in grey until you type it."],
    ["⌫", "At the start of a fraction or a power, takes it apart again."],
    ["Ctrl Z", "Undo. With Shift, redo."],
  ]],
  ["What you can type", [
    ["2t, 3 sin(t), (s+1)(s+2)", "Things side by side are multiplied. * works too."],
    ["t^2, (s+1)^3", "Whole-number powers."],
    ["e^(-2t), exp(-2t)", "Exponentials, $e^{-2t}$. The closing bracket ends the power."],
    ["sin(3t), cos(2t + pi/4)", "Sines and cosines, with a phase if you like. Also sinh and cosh."],
    ["1/2, pi, e, sqrt(2)", "Numbers, anywhere a number is wanted."],
    ["u(t), u(t - 2)", "A step that switches on at $0$ or at $t = 2$. Anything multiplied by it is off before then: sin(t - 2) u(t - 2) is $\\sin t$ delayed by $2$."],
    ["delta(t), delta(t - 2), delta'(t)", "An impulse at $0$ or at $t = 2$, and its derivatives. Also δ(t) and dirac(t)."],
    ["diff(f), int(f), conv(f, g)", "The derivative $f'$, the running integral $\\int_{0^-}^{t} f(\\tau)\\,d\\tau$ and the convolution $f * g$."],
    ["y', y'', y^(4), dy/dt, d^2y/dt^2", "Derivatives of $y$, in an equation."],
    ["e^(-2s)", "In a transform, a delay by $2$."],
  ]],
  ["What each kind takes", [
    ["Equation", "A linear equation in $y$ with number coefficients, up to order 8, and its starting values. With an impulse on the right, those are the values just before it, at $t = 0^-$."],
    ["Function $f(t)$", "Sums and products of numbers, powers of $t$, exponentials, sines and cosines, steps and impulses at any time, and the three operators. It starts at $t = 0$."],
    ["Transform $F(s)$", "A ratio of polynomials in $s$. When the top's degree isn't the lower one, $f(t)$ has impulses at $t = 0$. Delay factors may multiply any part."],
  ]],
  ["Keys", [
    ["Space", "Play or pause."],
    ["[ and ]", "Step through the poles."],
    ["Esc", "Let go of what is picked, or go back from full size."],
    ["← ↑ ↓ →", "On the $s$-plane, move $s$ by $0.1$; with Shift, $1$; with Alt, $0.01$. On the time figure, move in time."],
    ["+ − 0", "On the $s$-plane, zoom in, zoom out and fit."],
  ]],
];
export function createHelp() {
  const body = h("div", { class: "sheetbody" }, HELP.map(([title, rows]) => h("section", { class: title === "Keys" ? "hw" : null }, h("h3", { text: title }), h("table", {}, h("tbody", {}, rows.map(([a, b]) => h("tr", {}, prose(h("td"), a), prose(h("td"), b))))))),
    h("p", {}, h("a", { class: "quiet src", href: "https://github.com/areeb-ece/LaplaceAnalyser", rel: "noopener noreferrer", text: "Source on GitHub" })));
  return sheet("Help", body);
}
