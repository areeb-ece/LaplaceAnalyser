// The shell: one shared state, the two pages and how each is laid out at each width, the
// time transport, and what is remembered between visits.
import { createStore, ALL } from "./store.js";
import { h, storage, arrange, choice, attachMenu } from "./ui.js";
import { onSchemeChange } from "./palette.js";
import { tex, prose, m } from "./math.js";
import { icon } from "./icons.js";
import { createProblem } from "./problem.js";
import { createSteps } from "./views/steps.js";
import { createReasons } from "./reasons.js";
import { createFigure } from "./figure.js";
import { FIGURES, homeWindow, secondsTex } from "./figures.js";
import { createRules } from "./rules.js";
import { createExamples, createHelp } from "./sheets.js";
import { analyse } from "./lib/analyse.js";
import { startTime, simplest, sameTex } from "./lib/reading.js";
import { createPicture } from "./export/picture.js";
import { loadSurface, surface, HOME } from "./views/surface.js";
import { fmt, texTime } from "./lib/tex.js";
import { PRESETS, DEFAULT_PRESET } from "./lib/presets.js";

const STATE_KEY = "laplaceanalyser.state", LAYOUT_KEY = "laplaceanalyser.layout", VERSION = 1;
const WIDE = matchMedia("(min-width: 1240px)"), MIDDLE = matchMedia("(min-width: 760px), (min-width: 560px) and (max-height: 479.98px)");
const modeNow = () => (WIDE.matches ? "desk" : MIDDLE.matches ? "mid" : "phone");

// ── state: the last problem, otherwise the first example ──
const EMPTY = { mode: "function", ode: "y'' + 2y' + 10y = 10", ics: ["0", "0"], fn: "cos(t)", rational: "(s + 3)/((s + 1)(s^2 + 2s + 5))" };
const text = (v, fallback) => (typeof v === "string" ? v : fallback);
const inputFrom = (i) => ({
  mode: ["ode", "function", "rational"].includes(i?.mode) ? i.mode : EMPTY.mode,
  ode: text(i?.ode, EMPTY.ode), fn: text(i?.fn, EMPTY.fn), rational: text(i?.rational, EMPTY.rational),
  ics: Array.isArray(i?.ics) ? i.ics.slice(0, 8).map((v) => text(v, "0")) : EMPTY.ics,
});
// A layout saved by an older version, when the page was panels: it becomes the page that
// shows what it had open, once, and is then dropped.
function pageFromLayout(saved) {
  if (!saved) return null;
  const open = [], walk = (n) => { if (Array.isArray(n?.tabs)) open.push(n.active ?? n.tabs[0], ...n.tabs); for (const c of n?.children ?? []) walk(c); };
  try { walk(saved.tree); } catch (e) { /* not a layout */ }
  storage.remove(LAYOUT_KEY);
  return open.includes("integral") || open.includes("integrand") ? "integral" : "working";
}
function restore() {
  const saved = storage.get(STATE_KEY), known = saved && typeof saved === "object" && saved.v === VERSION, s = known ? saved : {};
  const num = (v, d) => (Number.isFinite(v) ? v : d), o = s.opts && typeof s.opts === "object" ? s.opts : {}, old = pageFromLayout(storage.get(LAYOUT_KEY));
  const newcomer = !known && !old, first = s.first === true || newcomer;
  return {
    input: inputFrom(s.input), worked: s.worked ? inputFrom(s.worked) : null, first,
    page: first ? "integral" : ["working", "integral"].includes(s.page) ? s.page : old ?? "working",
    pick: text(s.pick, null), raised: s.raised === true,
    probe: { re: num(s.probe?.re, DEFAULT_PRESET.probe[0]), im: num(s.probe?.im, DEFAULT_PRESET.probe[1]) },
    opts: { log: o.log === true, clamp: Math.min(1, Math.max(0, num(o.clamp, 0.5))), samples: o.samples === true },
  };
}
// An input that was left unfinished comes back as it was, with what's wrong with it, over
// the last one that worked: nobody's typing is replaced by an example.
const was = restore(), now = analyse(was.input);
let worked = now.ok ? was.input : was.worked, model = now.ok ? now : worked ? analyse(worked) : null;
if (!model?.ok) { worked = EMPTY; model = analyse(EMPTY); }
const freshTime = (mod, tMax = mod.tWindow) => ({ t: startTime(mod, tMax), tMax, playing: false });
const store = createStore({
  input: was.input, model, error: now.ok ? null : now.message, readings: now.readings ?? null, preset: null, probe: was.probe, opts: was.opts,
  time: { ...freshTime(model), speed: 1 }, win: homeWindow(model), moved: false,
  page: was.page, mode: modeNow(), figure: "plane", raised: was.raised, big: null, first: was.first, touched: false, met: false,
  pick: model.picks.some((q) => q.id === was.pick) ? was.pick : null, hover: null, from: null, held: null, fit: false, crossed: false, cam: HOME, rise: 1, nogl: false,
});
const { state } = store;

// ── actions the parts of the page call ──
let crossing = 0;
const set = (key, value) => { if (state[key] !== value) store.set(key, value); };
let from = was.page; // the page to go back to from "Save a picture"
const show = (page) => { set("first", false); if (page !== "picture") from = page; set("big", null); if (state.page !== page) { store.patch("time", { playing: false }); store.set("page", page); scrollTo(0, 0); } };
const actions = {
  /** Change part of the input and work everything out again. */
  setInput(part) {
    const next = { ...state.input, ...part }, mod = analyse(next), same = JSON.stringify(next) === JSON.stringify(state.input);
    store.set("input", next);
    if (!same) { set("first", false); store.set("preset", null); } // typed over: no longer the example as it was loaded
    store.set("error", mod.ok ? null : mod.message);
    store.set("readings", mod.readings ?? null);
    if (!mod.ok) return;
    const fresh = JSON.stringify(worked) !== JSON.stringify(next);
    worked = next;
    store.set("model", mod);
    set("hover", null);
    if (!fresh) return;
    set("pick", null);
    set("from", null);
    set("fit", false);
    store.patch("time", freshTime(mod));
    actions.fitPlane();
  },
  /** Another kind of problem. An equation opens The working. */
  chooseKind(mode) { actions.setInput({ mode }); show(mode === "ode" ? "working" : state.page); },
  /** Load a built-in example: its input, how much time to show, and where s goes. */
  loadPreset(id) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    actions.setInput(p.input);
    store.set("preset", id);
    store.patch("time", freshTime(state.model, p.tMax));
    // unless the example says where, half a unit into the region of convergence
    store.set("probe", p.probe ? { re: p.probe[0], im: p.probe[1] } : { re: Number.isFinite(state.model.roc) ? Math.round((state.model.roc + 0.5) * 2) / 2 : 0.5, im: 1 });
    store.patch("win", homeWindow(state.model));
    show(p.input.mode === "ode" ? "working" : state.page);
  },
  /** What the text means in its simplest form, and whether that is what it already says. */
  readAs(field, src) {
    const mod = analyse({ ...state.input, [field]: src });
    if (!mod.ok) return { tex: "", same: true };
    const t = simplest(mod);
    return { tex: t, same: sameTex(t, mod.typed) };
  },
  setProbe(re, im) {
    const edge = state.model.roc, before = state.probe.re - edge, after = re - edge;
    store.set("probe", { re, im });
    set("touched", true);
    if (after < 0) set("met", true);
    if (before > 0 === after > 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    store.set("crossed", true);
    store.touch("probe");
    clearTimeout(crossing);
    crossing = setTimeout(() => { store.set("crossed", false); store.touch("probe"); }, 260);
  },
  hold(what) { set("held", what); },
  setWindow(win) { store.set("win", win); set("moved", true); },
  /** Every pole and zero, and s where it shows. */
  fitPlane() {
    const win = homeWindow(state.model), { re, im } = state.probe, far = state.page === "integral" ? Math.max(Math.abs(im) * 1.15 / win.half, (Math.abs(re - win.cx) * 1.15) / win.wide, 1) : 1;
    store.set("win", { ...win, half: win.half * far, wide: win.wide * far });
    store.set("cam", HOME);
    set("moved", false);
  },
  /** Turn or zoom the raised plane. */
  turn(part) { store.set("cam", { ...state.cam, ...part }); set("moved", true); },
  /** Raise the plane, or lay it flat. */
  raise(on) {
    set("raised", on);
    if (on) lift(); else store.set("rise", 1);
  },
  fitPath() { set("fit", !state.fit); },
  setTime(t) { store.patch("time", { t, playing: false }); },
  zoomTime(k) {
    const { tMax, t } = state.time, next = Math.min(2000, Math.max(Math.min(0.1, state.model.tWindow / 1000), tMax * k));
    store.patch("time", { tMax: next, t: Math.min(t, next) });
  },
  hover(id, from = null) { if (state.hover === id) return; if (id && !state.pick) state.from = from; store.set("hover", id); },
  /** Keep a term, or let go: of the same one again, or of anything when id is null. */
  pick(id, from = null) {
    const off = !id || (state.pick === id && (from == null || from === state.from));
    store.set("pick", off ? null : id);
    state.from = off ? null : from;
    store.set("hover", null);
  },
  nextPick(d) {
    const ids = state.model.picks.map((q) => q.id), i = ids.indexOf(state.pick);
    if (!ids.length) return;
    state.from = null;
    store.set("hover", null);
    store.set("pick", ids[(i < 0 ? (d > 0 ? 0 : ids.length - 1) : i + d + ids.length) % ids.length]);
  },
  big(id) { set("big", state.big === id ? null : id); if (state.big === "plane" && state.page === "integral") loadSurface().then((ok) => (ok ? store.touch("raised") : store.set("nogl", true))); },
  show,
};

// The raised plane needs Three.js, which is loaded the first time. The sheet then rises from flat.
let rising = 0;
async function lift() {
  const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches, mine = ++rising;
  store.set("rise", quiet ? 1 : 0);
  const ok = await loadSurface();
  if (!ok) { store.set("nogl", true); set("raised", false); return; }
  const from = performance.now(), step = (now) => {
    if (mine !== rising) return;
    const k = quiet ? 1 : Math.min(1, Math.max(0, (now - from) / 240));
    store.set("rise", 1 - (1 - k) ** 3);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
surface.again = () => store.touch("raised");

// ── the parts ──
const examples = createExamples((id) => { examples.close(); problem.load(id); }), help = createHelp();
const problem = createProblem(store, actions, () => examples.open());
const steps = createSteps(store, actions), reasons = createReasons(store, actions);
const figures = Object.fromEntries(FIGURES.map((v) => [v.id, createFigure(v, store, actions)]));
const stale = h("p", { class: "stale", role: "status", hidden: true });

// ── the running head ──
const head = document.getElementById("head"), name = head.querySelector(".name");
const tabs = choice("Pages", [["working", "The working"], ["integral", "The integral"]], show, { role: "tablist", item: "tab", state: "aria-selected", cls: "tabs choice" });
const helpBtn = h("button", { class: "quiet", type: "button", id: "btnHelp", "aria-haspopup": "dialog", on: { click: () => help.open() } }, "Help");
const disc = h("button", { class: "scheme", type: "button", id: "btnScheme", role: "switch", "aria-label": "Dark", on: { click: () => window.Scheme.set(window.Scheme.get() === "dark" ? "light" : "dark") } }, icon("scheme"));
const drawDisc = () => { const dark = window.Scheme.get() === "dark"; disc.setAttribute("aria-checked", String(dark)); disc.title = dark ? "Switch to light" : "Switch to dark"; };
const more = h("button", { class: "icon44", type: "button", id: "btnMenu", "aria-label": "Menu" }, icon("more"));
attachMenu(more, [{ label: "Examples", run: () => examples.open() }, { label: "Save a picture", run: () => show("picture") }, { label: "Help", run: () => help.open() }]);
const right = h("div", { class: "right" });
const pictureBtn = h("button", { class: "quiet", type: "button", id: "btnPicture", on: { click: () => show("picture") } }, "Save a picture"), picture = createPicture(store);

// ── time: one transport ──
const playBtn = h("button", { class: "btn playb", type: "button", id: "btnPlay" }), out = h("span", { class: "time", id: "timeOut" });
const range = h("input", { type: "range", id: "timeRange", min: 0, max: 1, step: "any", "aria-label": "Time" });
const SPEEDS = { 1: "1\\times", 2: "2\\times", 0.25: "\\tfrac14\\times", 0.5: "\\tfrac12\\times" }, NEXT = [1, 2, 0.25, 0.5];
const speedBtn = h("button", { class: "speed", type: "button", id: "btnSpeed", title: "Speed", on: { click: () => store.patch("time", { speed: NEXT[(NEXT.indexOf(state.time.speed) + 1) % 4] }) } }), speedFace = h("span");
speedBtn.append(speedFace);
const transport = h("div", { class: "transport", role: "group", "aria-label": "Time" });
let lastTick = 0;
function tick(at) {
  if (!state.time.playing) return;
  const { t, tMax, speed } = state.time, dt = Math.min(0.05, (at - lastTick) / 1000);
  lastTick = at;
  // the whole window takes between 6 and 20 seconds at 1×, however long it is
  const next = t + (dt * speed * tMax) / Math.min(20, Math.max(6, tMax));
  store.patch("time", next >= tMax ? { t: tMax, playing: false } : { t: next });
  requestAnimationFrame(tick);
}
function togglePlay() {
  const { playing, t, tMax } = state.time;
  if (playing) { store.patch("time", { playing: false }); return; }
  store.patch("time", { playing: true, t: t >= tMax * (1 - 1e-9) ? 0 : t });
  lastTick = performance.now();
  requestAnimationFrame(tick);
}
playBtn.addEventListener("click", togglePlay);
range.addEventListener("input", () => actions.setTime(Number(range.value)));
let playShown = null;
function drawTransport() {
  const { t, tMax, playing, speed } = state.time;
  if (playShown !== playing) { playShown = playing; playBtn.replaceChildren(icon(playing ? "pause" : "play")); playBtn.title = playing ? "Pause" : "Play"; playBtn.setAttribute("aria-label", playBtn.title); }
  range.max = String(tMax);
  range.value = String(t);
  range.setAttribute("aria-valuetext", `${fmt(t)} seconds of ${fmt(tMax)}`);
  tex(out, `t = ${texTime(t, tMax)}\\text{ s}`);
  tex(speedFace, SPEEDS[speed]);
  speedBtn.setAttribute("aria-label", `Speed, ${speed} times`);
}

// ── the two pages, at the three widths ──
// One template for each, so that the order on screen is the order they're read in.
const app = document.getElementById("app"), main = document.getElementById("main");
const box = (cls, tag = "div", props = {}) => h(tag, { class: cls, ...props });
const spine = box("spine"), plate = box("plate", "section", { "aria-label": "The figures" }), watch = box("watch", "section", { "aria-label": "The figures" }), drive = box("drive"), top = box("top"), rest = box("rest");
// where several figures share one place, their names are the choice between them
const face = { plane: () => prose(h("span"), "$s$-plane"), arrows: () => "Arrows", time: () => m(`${state.model.sig}(t)`) };
let strip = null, stripKey = "";
function stripOf(ids) {
  const key = ids.join() + state.model.sig;
  if (key !== stripKey) { stripKey = key; strip = choice("Figure", ids.map((id) => [id, face[id]()]), (id) => store.set("figure", id), { cls: "strip choice" }); }
  strip.set(ids.includes(state.figure) ? state.figure : ids[0]);
  return strip.el;
}
function layout() {
  const { mode, page, first } = state, phone = mode === "phone", working = page === "working", focus = document.activeElement;
  app.className = `app ${mode} st-${page}${first ? " first" : ""}${state.raised ? " up" : ""}${state.big ? " full" : ""}`;
  arrange(right, phone ? [disc, more] : [pictureBtn, helpBtn, disc]);
  arrange(head, phone ? [name, right, tabs.el] : [name, tabs.el, right]);
  tabs.set(page);
  if (page === "picture") pictureBtn.setAttribute("aria-current", "page"); else pictureBtn.removeAttribute("aria-current");
  picture.show(page === "picture");
  if (page === "picture") {
    if (!phone) picture.side.append(picture.bar);
    arrange(main, [stale, picture.el, picture.told]);
    arrange(app, [head, main, phone ? picture.bar : null]);
    return;
  }
  arrange(transport, phone ? [playBtn, range, out, speedBtn] : [playBtn, speedBtn, out]);
  const f = figures, left = [problem.el, stale, ...(working ? [steps.el, steps.told] : [first ? reasons.intro : reasons.lines])];
  const shared = phone ? ["plane", "arrows", "time"] : ["plane", "arrows"], chosen = shared.includes(state.figure) ? state.figure : "plane";
  for (const id in f) f[id].strip(null);
  if (!first) reasons.fillLines(phone);
  if (phone) {
    if (working) { f[chosen].strip(stripOf(shared)); arrange(watch, [f[chosen].el]); arrange(main, [problem.el, stale, watch, steps.el, steps.told]); }
    else {
      arrange(watch, [f.sum.el]);
      arrange(top, [reasons.sbox, reasons.word, reasons.bad]);
      arrange(drive, [top, f.plane.el]);
      arrange(rest, first ? [f.time.el] : [reasons.lines, f.integrand.el, f.time.el]);
      arrange(main, [problem.el, stale, first ? reasons.intro : null, watch, drive, rest]);
    }
    arrange(app, [head, main, transport]);
  } else {
    arrange(spine, left);
    let shown = working ? (mode === "mid" ? [chosen, "time"] : ["plane", "arrows", "time"]) : ["plane", "sum", "time", ...(first ? [] : ["integrand"])];
    if (working && mode === "mid") f[chosen].strip(stripOf(shared));
    if (state.big) shown = shown.includes(state.big) ? [state.big] : shown;
    arrange(f.time.el, [...f.time.el.children].filter((n) => n !== transport).concat(transport));
    arrange(plate, [...shown.map((id) => f[id].el), shown.includes("time") ? null : transport]);
    arrange(main, [spine, plate]);
    arrange(app, [head, main]);
  }
  if (focus !== document.activeElement && focus?.isConnected && focus !== document.body) focus.focus({ preventScroll: true });
}
const rules = createRules(store, () => (state.page !== "working" ? null : {
  main, steps: steps.el, mode: state.mode, big: state.big,
  figure: (id) => (figures[id].plot.isConnected ? figures[id].plot : null),
}));
new ResizeObserver(() => rules.later()).observe(main);

// ── every change, once per frame ──
let saveTimer = 0;
const LAYOUT = ["page", "mode", "figure", "big", "first", "raised", "nogl"], SAVED = ["input", "probe", "opts", "page", "pick", "raised", "first"];
const save = () => storage.set(STATE_KEY, { v: VERSION, input: state.input, ...(state.error ? { worked } : {}), probe: state.probe, opts: state.opts, page: state.page === "picture" ? from : state.page, pick: state.pick, raised: state.raised, ...(state.first ? { first: true } : {}) });
function update(s, dirty) {
  problem.update(s, dirty);
  steps.update(s, dirty);
  picture.update(s, dirty);
  if (LAYOUT.some((k) => dirty.has(k)) || (dirty.has("model") && state.mode !== "desk")) { layout(); dirty = dirty === ALL ? ALL : new Set([...dirty, "layout"]); }
  app.toggleAttribute("data-stale", !!s.error);
  if (dirty.has("error") || dirty.has("model")) { stale.hidden = !s.error; if (s.error) prose(stale, `Below is still $${s.model.typed}$, the last one that worked.`); }
  if (dirty.has("time")) drawTransport();
  reasons.update(s, dirty);
  for (const id in figures) if (figures[id].el.isConnected) figures[id].update(s, dirty);
  if (["model", "pick", "hover", "layout", "win", "steps", "error", "scheme", "time"].some((k) => dirty.has(k))) rules.draw();
  if (SAVED.some((k) => dirty.has(k))) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); }
}
store.on(update);
for (const q of [WIDE, MIDDLE]) q.addEventListener("change", () => set("mode", modeNow()));
onSchemeChange(() => { drawDisc(); store.touch("scheme"); });
drawDisc();
if (state.raised) lift();
update(state, ALL);
// Labels and axis numbers are measured in these faces: draw again once they have loaded.
Promise.all(['15px "CMU Concrete"', 'italic 15px "CMU Concrete"', "13px KaTeX_Main", "italic 13px KaTeX_Math"].map((f) => document.fonts.load(f))).then(() => document.fonts.ready).then(() => { store.touch("scheme"); store.touch("fonts"); store.touch("steps"); }, () => {});

// ── keys for the whole page ──
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.defaultPrevented) return;
  const typing = e.target.closest?.("input, textarea, select, dialog, [popover]");
  if (e.key === "Escape" && !e.target.closest?.("dialog, [popover]")) {
    if (state.page === "picture") { if (!picture.stop()) show(from); } else if (state.big) actions.big(state.big); else if (state.pick || state.hover) actions.pick(null);
  } else if (typing) return;
  else if (e.key === "[" || e.key === "]") { actions.nextPick(e.key === "]" ? 1 : -1); e.preventDefault(); }
  // Space plays and pauses, except where it already means something
  else if (state.page !== "picture" && e.key === " " && !e.altKey && !e.target.closest?.("button, a")) { togglePlay(); e.preventDefault(); }
});
document.getElementById("skip").addEventListener("click", () => (state.page === "picture" ? picture.el : state.mode === "phone" ? watch : plate).querySelector("button:not([hidden]), canvas[tabindex]")?.focus());
