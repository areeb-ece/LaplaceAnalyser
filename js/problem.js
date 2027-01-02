// Where the problem is typed, at the top of both pages: what kind it is, the maths box
// (mathfield.js) and, for an equation, its starting values. Every keystroke is re-read,
// and anything the tool can't do is said in words. The symbol keys and Undo are there
// while the box is being typed in.
import { h, clear, choice, rove } from "./ui.js";
import { m, tex, prose } from "./math.js";
import { icon } from "./icons.js";
import { mathField } from "./mathfield.js";
import { parse, parseEquation } from "./lib/parse.js";
import { astTex } from "./lib/tex.js";
import { odeFromAst } from "./lib/ode.js";
import { DEFAULT_PRESET } from "./lib/presets.js";

// The keys under the box: what each shows (as maths), what it is called, and what it types.
const KEY = {
  d1: ["y'", "First derivative", "y'"], d2: ["y''", "Second derivative", "y''"],
  frac: ["\\tfrac{a}{b}", "Fraction", "/"], pow: ["a^b", "Power", "^"], exp: ["e^{a}", "Exponential", "e^"],
  sin: ["\\sin", "Sine", "sin("], cos: ["\\cos", "Cosine", "cos("], root: ["\\sqrt{a}", "Square root", "sqrt"], pi: ["\\pi", "Pi", "pi"],
  imp: ["\\delta", "Unit impulse", "delta("], step: ["u", "Unit step", "u(t"], delay: ["e^{-s}", "Delay factor", "e^-"],
};
const KINDS = [
  { id: "ode", name: "Equation", before: "", field: "ode", label: "Differential equation", keys: ["d1", "d2", "frac", "pow", "exp", "sin", "cos", "imp", "step"] },
  { id: "function", name: "Function $f(t)$", before: "f(t)=", field: "fn", label: "Function of time", keys: ["frac", "pow", "exp", "sin", "cos", "root", "pi", "imp", "step"] },
  { id: "rational", name: "Transform $F(s)$", before: "F(s)=", field: "rational", label: "Transform", keys: ["frac", "pow", "root", "pi", "delay"] },
];
const SLOT = { power: "in the power", top: "in the top of the fraction", bottom: "in the bottom of the fraction", root: "under the root" };
// y(0), y'(0), … With an impulse in the equation, they are the values just before it, at 0⁻.
const yTex = (k, before) => (k <= 3 ? "y" + "'".repeat(k) : `y^{(${k})}`) + (before ? "(0^-)" : "(0)");
const yWords = (k) => `y${" prime".repeat(Math.min(k, 3))}${k > 3 ? `, derivative ${k},` : ""} of 0`;
const KICKED = /delta|dirac|δ/;

// How many starting values the equation needs. While it's half-typed and won't parse,
// count the highest derivative that appears in the text.
function orderOf(text, fallback) {
  try { return odeFromAst(parseEquation(text)).coefs.length - 1; } catch (e) { /* not an equation yet */ }
  let n = 0;
  for (const hit of text.matchAll(/y\s*('+)|y\s*\^\s*\(\s*(\d+)\s*\)|d\s*\^?\s*(\d+)\s*y|(d\s*y)/g)) n = Math.max(n, hit[1] ? hit[1].length : hit[4] ? 1 : +(hit[2] ?? hit[3]));
  return n > 0 && n <= 8 ? n : fallback;
}

export function createProblem(store, actions, openExamples) {
  const { state } = store, kind = () => KINDS.find((x) => x.id === state.input.mode);
  let order = 2, timer = 0, waiting = false, synced = null, boxes = [], typed = null, shown = null, quiet = 0, readTimer = 0;
  // What the boxes hold goes to the store a moment after the last key, or at once on
  // Enter. A starting value whose box is gone for now (the equation is being retyped, so
  // its order drops for a moment) is kept for when the box comes back.
  const send = () => {
    clearTimeout(timer);
    waiting = false;
    synced = expr.text();
    const part = { [kind().field]: synced };
    if (kind().id === "ode" && boxes.length) { for (const b of boxes) b.sent = b.field.text() || "0"; part.ics = [...boxes.map((b) => b.sent), ...state.input.ics.slice(boxes.length)]; }
    actions.setInput(part);
  };
  const enter = () => { quiet = 0; send(); draw(); }; // done typing: what is wrong is said at once
  const later = () => { clearTimeout(timer); waiting = true; quiet = performance.now() + 800; timer = setTimeout(send, 180); };
  // Another kind or an example changes what the boxes hold. What was being typed is sent
  // first, and the boxes are refilled at once, not a frame later, so keys that follow
  // straight away land in the new text.
  const switchTo = (mode) => { if (mode === state.input.mode) return; if (waiting) send(); actions.chooseKind(mode); draw(); };

  const kinds = choice("Kind of problem", KINDS.map((x) => [x.id, prose(h("span"), x.name)]), switchTo);
  const examples = h("button", { class: "quiet", type: "button", "aria-haspopup": "dialog", on: { click: openExamples } }, "Examples");
  const before = h("span", { class: "before", "aria-hidden": "true" });
  const slot = h("span", { id: "inSlot", "aria-live": "polite" }), reading = h("span", { id: "inRead", "aria-live": "polite" }), where = h("p", { class: "where", hidden: true }, slot, reading);
  let expr = null; // it draws itself while it is being made, before there is anything to undo
  const undo = h("button", { class: "btn icon undo", type: "button", title: "Undo", "aria-label": "Undo", disabled: true, on: { mousedown: (e) => e.preventDefault(), click: () => { expr.undo(); expr.focus(); } } }, icon("undo"));
  expr = mathField({ id: "inExpr", describedBy: "inSlot inRead inError", onChange: later, onEnter: enter, onMove: () => { undo.disabled = !expr?.canUndo(); drawSlot(); } });
  const box = h("div", { class: "maths" }, before, expr.el, undo);
  box.addEventListener("click", (e) => { if (e.target === box || e.target === before) expr.focus(); });
  const keys = h("div", { class: "keys", role: "toolbar", "aria-label": "Maths keys" }), refresh = rove(keys);
  const error = h("p", { class: "error", id: "inError", role: "alert", hidden: true });
  // text that could mean two things isn't guessed at: one button for each meaning
  const answers = h("div", { class: "answers", role: "group", "aria-labelledby": "inError", hidden: true });
  const drawAnswers = (readings) => {
    answers.hidden = !readings;
    answers.replaceChildren(...(readings ?? []).map(({ text, piece }) => h("button", { class: "btn", type: "button", on: { mousedown: (e) => e.preventDefault(), click: () => { expr.replace(text); send(); draw(); expr.focus(); } } }, m(astTex(parse(piece))))));
  };
  const starts = h("div", { class: "starts", role: "group", "aria-label": "Starting values" });
  // An example takes the place of what was typed, so what was typed can be had back.
  const back = h("button", { class: "quiet back", type: "button", hidden: true, text: "Back to what you typed", on: { click: () => { const was = typed; typed = null; actions.setInput(was); draw(); expr.focus(); } } });
  const el = h("section", { class: "problem", "aria-label": "Your problem" }, h("div", { class: "kind" }, kinds.el, examples), box, keys, where, error, answers, starts, back);

  // While the box is in use its keys show. They go only once a press that takes the focus
  // elsewhere is over, so nothing moves from under the pointer.
  let pressed = false;
  const settle = () => { const on = el.contains(document.activeElement); if (on || !pressed) { if (el.hasAttribute("data-live") !== on) { el.toggleAttribute("data-live", on); store.touch("steps"); } } };
  addEventListener("pointerdown", () => { pressed = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, () => { pressed = false; setTimeout(settle); }, true);
  el.addEventListener("focusin", settle);
  el.addEventListener("focusout", () => setTimeout(settle));

  // the starting values: one small box each, read the same way as the big one
  function drawStarts(input) {
    order = orderOf(input.ode, order);
    const kicked = KICKED.test(input.ode);
    if (boxes.length !== order) {
      clear(starts);
      boxes = Array.from({ length: order }, (_, k) => {
        const one = { sent: input.ics[k] ?? "0", name: m("") };
        one.field = mathField({ id: "inIc" + k, compact: true, label: yWords(k), describedBy: "inError", onChange: later, onEnter: enter });
        one.field.set(one.sent);
        starts.append(h("label", { for: "inIc" + k }, one.name, one.field.el));
        return one;
      });
    }
    boxes.forEach((one, k) => {
      if (one.sent !== (input.ics[k] ?? "0")) { one.sent = input.ics[k] ?? "0"; one.field.set(one.sent); }
      tex(one.name, yTex(k, kicked) + "=");
    });
    starts.toggleAttribute("data-set", boxes.some((one) => one.sent !== "0"));
  }

  // where the cursor is, and what the whole thing means, while a slot is open
  function drawSlot() {
    if (!expr) return;
    const name = expr.focused() ? SLOT[expr.slot()] : "";
    const text = name ? `You are ${name}. Press Space or → to step ${name === SLOT.top ? "on" : name === SLOT.power ? "down" : "out"}.` : "";
    if (slot.dataset.now !== text) {
      slot.dataset.now = text;
      slot.replaceChildren(...(name ? ["You are ", h("u", { text: name }), text.slice(8 + name.length)] : []));
    }
    // in a slot, always; on the main line, only when it isn't what the box already shows
    clearTimeout(readTimer);
    if (!expr.focused()) { prose(reading, ""); where.hidden = true; return; }
    if (!name) prose(reading, "");
    where.hidden = !name;
    readTimer = setTimeout(() => {
      const { tex: t, same } = actions.readAs(kind().field, expr.text());
      prose(reading, t && (name || !same) ? `Read as $${t}$.` : "");
      where.hidden = !name && !reading.textContent;
    }, 300);
  }

  let errorTimer = 0, asked = null;
  function draw() {
    const { input, error: message } = state, now = kind();
    kinds.set(input.mode);
    if (shown !== now.id) {
      shown = now.id;
      expr.label(now.label);
      before.hidden = !now.before;
      tex(before, now.before);
      // mousedown is stopped so the cursor stays in the box while its keys are pressed
      keys.replaceChildren(...now.keys.map((id) => { const [face, name, types] = KEY[id]; return h("button", { class: "btn", type: "button", "aria-label": name, title: name, on: { mousedown: (e) => e.preventDefault(), click: () => { expr.insert(types); expr.focus(); } } }, m(face)); }));
      refresh();
    }
    // the box is refilled only when the store's text is news to it (an example, another
    // kind, a saved session), never with an older copy of what is being typed
    if (input[now.field] !== synced) { synced = input[now.field]; if (expr.text() !== synced) expr.set(synced); }
    starts.hidden = input.mode !== "ode";
    if (input.mode === "ode") drawStarts(input);
    back.hidden = !typed;
    // while someone is still typing, the sentence about what's wrong waits for a pause
    clearTimeout(errorTimer);
    const say = () => { expr.invalid(!!state.error); el.toggleAttribute("data-bad", !!state.error); error.hidden = !state.error; const words = state.readings ? "Which did you mean?" : state.error ?? ""; if (error.textContent !== words) error.textContent = words; if (asked !== state.readings) drawAnswers(asked = state.readings); };
    const wait = quiet - performance.now();
    if (message && !el.hasAttribute("data-bad") && wait > 0) errorTimer = setTimeout(say, wait); else say();
  }
  draw();

  return {
    el,
    /** Load an example by its id, keeping what was typed so that it can be brought back. */
    load(id) {
      if (waiting) send();
      const now = state.input;
      if (!state.preset && now[kind().field] !== DEFAULT_PRESET.input[kind().field]) typed = now;
      actions.loadPreset(id);
      draw();
    },
    /** What is in the boxes is now in the store. */
    flush() { if (waiting) send(); },
    update(s, dirty) { if (["input", "model", "error", "preset"].some((k) => dirty.has(k))) draw(); },
  };
}
