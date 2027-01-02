// The worked steps: each one's title and its maths, with the parts that came from each
// pole marked so that they can be picked. One Tab stop: up and down move through the
// terms, Enter keeps, Escape lets go.
import { h, clear, sheet } from "../ui.js";
import { tex, prose } from "../math.js";
import { layMaths } from "../lines.js";
import { spoken, sameTex } from "../lib/reading.js";

// The engine's titles name the rule. Some say more: that part is set apart, and the maths
// in both is typeset.
const SPLIT = [
  [/^Transform term by term \((.*)\)$/, "Transform term by term"],
  [/^(Exponential scaling): (.*)$/],
  [/^(Multiplication by t): (.*)$/],
  [/^(Invert each term), and delay each piece: it is (.*)$/, null, (s) => `each piece is delayed: it's ${s}`],
  [/^(Transform each piece); (.*)$/],
  [/^(The transform): (.*)$/],
  [/^(Partial fractions), (.*)$/],
  [/^(The transform), (.*)$/],
];
const typeset = (s) => s.replace(/\b([YF]\(s\)|t|s|T)(?=$|[^\w'’])/g, "$$$1$$");
export function titleOf(step) {
  for (const [re, title, say] of SPLIT) {
    const hit = re.exec(step.title);
    if (hit) { const rule = hit.at(-1); return { title: typeset(title ?? hit[1]), rule: typeset(say ? say(rule) : rule) }; }
  }
  return { title: typeset(step.title), rule: "" };
}

/** The steps to show on the page: the first is left out when it only repeats the problem. */
export function shownSteps(model) {
  const [first, ...rest] = model.steps;
  if (!rest.length) return model.steps;
  if (model.kind === "ode") return rest;
  return sameTex(first.tex.slice(first.tex.indexOf("=") + 1).split(",\\quad")[0], model.typed) ? rest : model.steps;
}

export function createSteps(store, actions) {
  const list = h("ol", { class: "work", tabindex: 0, "aria-label": "The working. Use the up and down arrows to pick a term." });
  const told = h("p", { class: "sr", "aria-live": "polite" });
  let model = null, width = 0;

  // ── the maths, in the width there is ──
  const size = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  function lay() {
    width = list.clientWidth;
    if (!width) return;
    const o = { width: width - 2, size: size("--m-display"), small: size("--m-small"), least: store.state.mode === "phone" ? 15 : undefined };
    for (const el of list.children) {
      const eqs = el.querySelector(".eqs"), step = el.step;
      if (!eqs.hidden) el.classList.toggle("wide", layMaths(eqs, step.mark, o));
    }
  }
  new ResizeObserver(() => { if (list.clientWidth && list.clientWidth !== width) { lay(); store.touch("steps"); } }).observe(list);
  // the one step that no break can fit: on a sheet of its own, as wide as the window
  let wide = null;
  function showWide(step) {
    wide?.el.remove();
    wide = sheet(step.title, h("div", { class: "sheetbody eqs" }, tex(h("div", { class: "eq" }), step.tex, true)));
    wide.el.classList.add("widest");
    wide.open();
  }

  function draw() {
    model = store.state.model;
    clear(list);
    shownSteps(model).forEach((step, i) => {
      const { title, rule } = titleOf(step), eq = h("div", { class: "eqs" });
      const say = prose(h("span", { class: "rule" }), step.trivial ? "already one simple fraction" : rule), head = h("div", { class: "t" }, prose(h("span"), title), say.textContent ? say : null);
      const el = h("li", { class: "step", "data-i": i }, head, eq, h("button", { class: "quiet full-step", type: "button", on: { click: () => showWide(step) } }, "Show this step full width"));
      el.step = step;
      if (step.trivial) {
        eq.hidden = true;
        const more = h("button", { class: "quiet", type: "button", text: "Show", "aria-expanded": "false" });
        more.addEventListener("click", () => { eq.hidden = !eq.hidden; more.textContent = eq.hidden ? "Show" : "Hide"; more.setAttribute("aria-expanded", String(!eq.hidden)); lay(); store.touch("steps"); });
        head.append(more);
      }
      list.append(el);
    });
    lay();
  }

  // ── which term is under the pointer: its glyphs' box, with a little room ──
  function termAt(e) {
    for (const el of list.querySelectorAll(".pk")) {
      const r = boxOf(el);
      if (r && e.clientX > r.x0 - 4 && e.clientX < r.x1 + 4 && e.clientY > r.y0 - 2 && e.clientY < r.y1 + 6) return { id: idOf(el), from: Number(el.closest(".step").dataset.i) };
    }
    return null;
  }
  list.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const hit = termAt(e);
    list.classList.toggle("over", !!hit);
    actions.hover(hit?.id ?? null, hit?.from);
  });
  list.addEventListener("pointerleave", () => { list.classList.remove("over"); actions.hover(null); });
  list.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    const hit = termAt(e);
    actions.pick(hit?.id ?? null, hit?.from);
  });
  list.addEventListener("keydown", (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (e.target !== list || e.altKey || e.ctrlKey || e.metaKey) return;
    if (d && model.picks.length) { actions.nextPick(d); e.preventDefault(); }
    else if (e.key === "Enter" && store.state.hover) { actions.pick(store.state.hover); e.preventDefault(); }
  });

  return {
    el: list, told, termAt,
    update(state, dirty) {
      if (dirty.has("model") && state.model !== model) draw(); else if (dirty.has("fonts") || dirty.has("mode")) lay();
      if (dirty.has("pick")) { const q = state.model.picks.find((x) => x.id === state.pick); told.textContent = q && document.activeElement === list ? spoken(q) : ""; }
    },
  };
}
export const idOf = (el) => /pk-(?!on)(\w+)/.exec(el.className)?.[1];
/** The box round what is actually drawn in a marked part (KaTeX's spans are taller than their glyphs). */
export function boxOf(el) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const all = [...el.querySelectorAll(".mord, .mbin, .mopen, .mclose, .mop, .mrel, .frac-line, .delimsizing")].filter((n) => n.classList.contains("frac-line") || !n.querySelector("span"));
  for (const n of all.length ? all : [el]) {
    const r = n.getBoundingClientRect();
    if (!r.width) continue;
    x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right); y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom);
  }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
