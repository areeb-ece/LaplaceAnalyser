// The page "Save a picture": a live preview, which is the picture itself drawn smaller, and
// what it can be: the working with its figures, the working, or one figure; a still (PNG),
// or time playing from 0 to the end of the window as a GIF or a video.
import { h, choice, storage } from "../ui.js";
import { prose, tex } from "../math.js";
import { onSchemeChange } from "../palette.js";
import { loadSurface } from "../views/surface.js";
import { compose, USES } from "./render.js";
import { histogramOf, buildPalette, GifWriter } from "../lib/gif.js";

const KEY = "laplaceanalyser.image";
const RATIOS = { "16:9": 16 / 9, "3:2": 3 / 2, "4:3": 4 / 3, "1:1": 1, "3:4": 3 / 4, "9:16": 9 / 16 };
const BASE = { small: 1170, normal: 900, large: 675 }; // the page width the picture is set at
const WIDTH = { png: 1920, gif: 960, video: 1280 };
const LEAST = 11; // px: writing smaller than this in the saved picture can't be read
const VIDEO_TYPES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
const DEFAULTS = {
  what: "both", figure: "plane", raised: false, picked: true, format: "png", ratio: "fit", width: WIDTH.png, height: 1080, text: "normal", theme: "light",
  transparent: false, title: true, titles: true, keys: true, probe: true, cursor: true, seconds: 8, fps: 15,
};
// What an older version called each view, when a picture was any number of them.
const WAS = { surface: { what: "figure", figure: "plane", raised: true }, pz: { what: "figure", figure: "plane" }, time: { what: "figure", figure: "time" }, integrand: { what: "figure", figure: "integrand" }, integral: { what: "figure", figure: "sum" }, decomp: { what: "figure", figure: "arrows" }, steps: { what: "working" } };
const FIGURES = ["plane", "arrows", "time", "sum", "integrand"];

function restore() {
  const was = storage.get(KEY), saved = was && typeof was === "object" ? was : {}, old = !saved.what && Array.isArray(saved.views) && saved.views.length === 1 ? WAS[saved.views[0]] : null;
  const p = { ...DEFAULTS, ...saved, ...old }, one = (key, list) => { if (!list.includes(p[key])) p[key] = DEFAULTS[key]; };
  one("what", ["both", "working", "figure"]); one("figure", FIGURES); one("format", ["png", "gif", "video"]); one("ratio", ["fit", "custom", ...Object.keys(RATIOS)]); one("text", Object.keys(BASE)); one("theme", ["light", "dark", "current"]);
  for (const key of ["width", "height", "seconds", "fps"]) if (!(Number(p[key]) > 0)) p[key] = DEFAULTS[key];
  return p;
}
const even = (v) => Math.max(2, 2 * Math.round(v / 2));
const tick = () => new Promise((r) => setTimeout(r));
const pngBlob = (canvas) => new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("this browser can’t make a picture that large. Try a smaller size"))), "image/png"));

/** createPicture(store) → { el, side (its choices), bar (Save and Copy), told, show(on), stop(), update(state, dirty) }. */
export function createPicture(store) {
  const { state } = store, prefs = restore();
  const videoType = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) : null;
  if (prefs.format === "video" && !videoType) prefs.format = "png";
  let busy = null, shown = null, shownKey = "", nogl = false, open = false;

  // ── the choices ──
  const changed = () => { storage.set(KEY, prefs); sync(); preview(); };
  const pick = (key, name, options, set = (v) => { prefs[key] = v; }) => choice(name, options, (v) => { set(v); changed(); });
  const check = (key, words) => { const box = h("input", { type: "checkbox" }); box.addEventListener("change", () => { prefs[key] = box.checked; changed(); }); const el = h("label", { class: "check" }, box, prose(h("span"), words)); return { el, sync: () => { box.checked = !!prefs[key]; } }; };
  const select = (key, name, values, unit) => { const el = h("select", { class: "pick", "aria-label": name }, values.map((v) => h("option", { value: v, text: `${v} ${unit}` }))); el.addEventListener("change", () => { prefs[key] = Number(el.value); changed(); }); return { el, sync: () => { el.value = String(prefs[key]); } }; };
  const number = (key, name, least, get) => {
    const el = h("input", { class: "num", type: "number", min: least, max: 4096, step: 10, "aria-label": name, inputmode: "numeric" });
    el.addEventListener("change", () => { const v = Number(el.value); if (Number.isFinite(v) && v > 0) prefs[key] = Math.min(4096, Math.max(least, Math.round(v))); changed(); });
    return { el, sync: () => { el.value = String(get()); } };
  };
  const what = pick("what", "What", [["both", "The working and its figures"], ["working", "The working"], ["figure", "One figure"]]);
  const sig = h("span"), figure = pick("figure", "Figure", [["plane", prose(h("span"), "$s$-plane")], ["arrows", "Arrows"], ["time", sig], ["sum", "Integral"], ["integrand", "Integrand"]]);
  const raised = pick("raised", "How the plane is drawn", [["flat", "Flat"], ["raised", "Raised"]], (v) => { prefs.raised = v === "raised"; });
  const format = pick("format", "Kind", [["png", "PNG"], ["gif", "GIF"], ...(videoType ? [["video", "Video"]] : [])], (v) => {
    if (prefs.width === WIDTH[prefs.format]) prefs.width = WIDTH[v]; // a size the kind suggested changes with the kind
    prefs.format = v;
  });
  const shape = pick("ratio", "Shape", [["fit", "Fit the working"], ...Object.keys(RATIOS).map((r) => [r, r]), ["custom", "Custom"]]);
  const theme = pick("theme", "Colours", [["light", "Light, for print"], ["dark", "Dark"], ["current", "As on screen"]]);
  const text = pick("text", "Text size", [["small", "Small text"], ["normal", "Normal"], ["large", "Large"]]);
  const clear = check("transparent", "See-through background"), picked = check("picked", "Show what is picked");
  const width = number("width", "Width in pixels", 320, () => even(prefs.width)), height = number("height", "Height in pixels", 200, () => even(ratio() ? prefs.width / ratio() : shown ? (prefs.width * shown.H) / shown.W : prefs.height));
  const title = check("title", "Title"), titles = check("titles", "Name and value"), keys = check("keys", "Phase key"), probe = check("probe", "The point $s$"), cursor = check("cursor", "The time now");
  const seconds = select("seconds", "Length", [4, 6, 8, 12, 20], "seconds"), fps = select("fps", "Smoothness", [10, 15, 20, 25, 30, 60], "frames a second");
  const motion = h("div", { class: "row" }, seconds.el, fps.el), size = h("div", { class: "row" }, width.el, h("span", { "aria-hidden": "true", text: "×" }), height.el, h("span", { text: "px" }));
  const details = h("div", { class: "opts", id: "picMore", hidden: true }, size, text.el, h("div", { class: "row" }, title.el, titles.el, keys.el, probe.el, cursor.el), motion);
  const moreBtn = h("button", { class: "quiet", type: "button", "aria-expanded": "false", "aria-controls": "picMore", on: { click: () => { details.hidden = !details.hidden; moreBtn.setAttribute("aria-expanded", String(!details.hidden)); } } }, "Size, text and labels");
  const warn = h("p", { class: "say", role: "status", hidden: true }), failed = h("p", { class: "say", role: "alert", hidden: true });
  const saveBtn = h("button", { class: "btn go", type: "button", id: "picSave", on: { click: () => (busy ? (busy.stop = true) : save()) } }, "Save"), copyBtn = h("button", { class: "btn", type: "button", id: "picCopy", on: { click: () => copy() } }, "Copy");
  const bar = h("div", { class: "savebar" }, saveBtn, copyBtn), told = h("p", { class: "sr", role: "status" });
  const canvas = h("canvas", { role: "img" }), paper = h("div", { class: "paper" }, canvas);
  const side = h("div", { class: "opts" }, what.el, h("div", { class: "row wide" }, figure.el, raised.el), format.el, shape.el, theme.el, h("div", { class: "row" }, clear.el, picked.el), h("div", {}, moreBtn), details, warn, failed);
  const el = h("section", { class: "saver" }, h("h2", { class: "sr", text: "Save a picture" }), paper, side);

  // ── what they mean ──
  const one = () => prefs.what === "figure", up = () => one() && prefs.figure === "plane" && prefs.raised && !nogl;
  const kind = () => (one() && prefs.ratio === "fit" ? "3:2" : prefs.ratio);
  const ratio = () => (kind() === "fit" ? null : kind() === "custom" ? prefs.width / prefs.height : RATIOS[kind()]);
  const moving = () => prefs.format !== "png";
  const spec = () => ({
    what: prefs.what, figure: prefs.figure, raised: up(), ratio: ratio(), base: BASE[prefs.text], scheme: prefs.theme, transparent: prefs.transparent && prefs.format !== "video",
    title: prefs.title, titles: prefs.titles, keys: prefs.keys, probe: prefs.probe, cursor: prefs.cursor, picked: prefs.picked,
  });
  // the page is set once for as long as nothing but the time changes
  const key = () => JSON.stringify([spec(), state.pick, state.probe, state.win, state.opts, state.cam, state.fit, document.documentElement.dataset.scheme]);
  let setFor = null;
  async function page() {
    while (!shown || setFor !== state.model || shownKey !== key()) { const model = state.model, now = key(), q = await compose(spec(), state); shown?.done(); shown = q; setFor = model; shownKey = now; }
    return shown;
  }
  // A still shows the time now, or the whole window when the time now is left out.
  const at = (t) => ({ ...state, time: { ...state.time, t } });
  const stillTime = () => (prefs.cursor ? state.time.t : state.time.tMax);
  const fileName = () => {
    const { input } = state, typed = input[{ ode: "ode", function: "fn", rational: "rational" }[input.mode]];
    const slug = typed.toLowerCase().replace(/'/g, "p").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return "laplace-analyser" + (slug ? "-" + slug : "");
  };

  function sync() {
    const fig = one(), uses = fig ? USES[prefs.figure] : ["cursor"], has = (k) => (prefs.what === "working" ? false : uses.includes(k));
    what.set(prefs.what); figure.set(prefs.figure); raised.set(up() ? "raised" : "flat"); format.set(prefs.format); shape.set(kind()); theme.set(prefs.theme); text.set(prefs.text);
    tex(sig, `${state.model.sig}(t)`);
    figure.el.hidden = !fig;
    raised.el.hidden = !fig || prefs.figure !== "plane";
    shape.el.querySelector('[data-v="fit"]').hidden = fig;
    for (const c of [clear, picked, title, titles, keys, probe, cursor, seconds, fps, width]) c.sync();
    clear.el.hidden = prefs.format === "video"; // a video can't be see-through
    picked.el.hidden = !state.pick || (fig && ["sum", "integrand"].includes(prefs.figure));
    titles.el.hidden = !fig; keys.el.hidden = !up(); probe.el.hidden = !has("probe"); cursor.el.hidden = !has("cursor") || moving();
    motion.hidden = !moving();
    height.el.disabled = kind() !== "custom";
    copyBtn.hidden = moving() || !navigator.clipboard?.write || !window.ClipboardItem;
    copyBtn.disabled = !!busy;
    canvas.setAttribute("aria-label", `Preview of the picture: ${{ both: "the working and its figures", working: "the working", figure: "one figure" }[prefs.what]}`);
    paper.toggleAttribute("data-clear", prefs.transparent && prefs.format !== "video");
    if (prefs.theme === "current") paper.removeAttribute("data-scheme"); else paper.dataset.scheme = prefs.theme;
  }

  // ── the preview ── one at a time, and always the latest
  let drawing = false, again = false;
  async function preview() {
    if (!open || busy) return;
    if (drawing) { again = true; return; }
    drawing = true;
    do {
      again = false;
      if (one() && prefs.figure === "plane" && prefs.raised && !nogl && !(await loadSurface())) { nogl = true; sync(); }
      await document.fonts?.ready;
      const q = await page(), tall = Math.min(1, (innerHeight * 1.25) / ((side.parentElement.clientWidth * q.H) / q.W) || 1);
      paper.style.setProperty("aspect-ratio", `${q.W} / ${q.H}`);
      paper.style.setProperty("width", ratio() ? `min(100%, ${((innerHeight - 90) * q.W) / q.H}px)` : "100%");
      const px = Math.round(Math.min(even(prefs.width) * tall || 1, Math.max(320, paper.clientWidth * (devicePixelRatio || 1))));
      await q.draw(canvas, px, at(moving() ? state.time.tMax * 0.6 : stillTime())); // a moving picture is shown part of the way through
      height.sync();
      const small = (even(prefs.width) / q.W) * q.least < LEAST, frames = Math.round(prefs.seconds * prefs.fps), big = prefs.format === "gif" && prefs.width * prefs.width * (q.H / q.W) * frames > 150e6;
      const words = nogl && prefs.raised && one() ? "This browser can’t draw the raised plane, so this is the flat one." : small ? "The writing will be too small to read at this size." : big ? "At this size it will take a while and make a large file." : "";
      warn.hidden = !words;
      if (warn.textContent !== words) warn.textContent = words;
    } while (again);
    drawing = false;
  }
  new ResizeObserver(() => preview()).observe(el);

  // ── saving ──
  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = h("a", { href: url, download: name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  let backTimer = 0;
  const label = (b, words) => { if (b.textContent !== words) b.textContent = words; };
  async function run(button, done, job) {
    if (busy) return;
    clearTimeout(backTimer);
    label(saveBtn, "Save"); label(copyBtn, "Copy");
    const mine = (busy = { stop: false });
    failed.hidden = true;
    sync();
    try {
      while (drawing) await tick();
      if (await job(mine, (f) => label(saveBtn, `Stop · ${Math.round(f * 100)}%`))) { label(button, done); told.textContent = done; backTimer = setTimeout(() => { label(button, button === saveBtn ? "Save" : "Copy"); told.textContent = ""; }, 2000); }
      else label(saveBtn, "Save");
    } catch (e) {
      label(saveBtn, "Save");
      failed.textContent = `That didn’t work: ${String(e.message).replace(/\.$/, "")}.`;
      failed.hidden = false;
    }
    busy = null;
    sync();
    preview();
  }
  const still = async () => { if (up()) await loadSurface(); return (await page()).draw(document.createElement("canvas"), even(prefs.width), at(stillTime())); };
  const save = () => run(saveBtn, "Saved", async (job, progress) => {
    const name = fileName();
    if (prefs.format === "png") { download(await pngBlob(await still()), `${name}.png`); return true; }
    const made = prefs.format === "gif" ? await gif(job, progress) : await video(job, progress);
    if (!made) return false;
    download(made, `${name}.${prefs.format === "gif" ? "gif" : /mp4/.test(made.type) ? "mp4" : "webm"}`);
    return true;
  });
  const copy = () => run(copyBtn, "Copied", async () => { await navigator.clipboard.write([new ClipboardItem({ "image/png": still().then(pngBlob) })]); return true; });

  // Time runs from 0 to the end of the window across the frames.
  async function gif(job, progress) {
    const q = await page(), now = { ...state }, tMax = now.time.tMax, px = even(prefs.width), c = document.createElement("canvas"), n = Math.max(2, Math.round(prefs.seconds * prefs.fps)), probes = Math.min(n, 8);
    const frame = async (k) => { await q.draw(c, px, { ...now, time: { ...now.time, t: (tMax * k) / (n - 1) } }); return c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; };
    // first a few frames from along the clip, to choose the colours from
    let hist;
    for (let i = 0; i < probes; i++) {
      hist = histogramOf([await frame(Math.round((i * (n - 1)) / Math.max(1, probes - 1)))], hist);
      progress((i + 1) / (n + probes));
      await tick();
      if (job.stop) return null;
    }
    const out = new GifWriter(c.width, c.height, buildPalette(hist, 255), { loop: true, transparent: spec().transparent, dither: up() }), delay = Math.max(2, Math.round(100 / prefs.fps));
    for (let k = 0; k < n; k++) {
      out.addFrame(await frame(k), { delay });
      progress((probes + k + 1) / (n + probes));
      await tick();
      if (job.stop) return null;
    }
    return new Blob([out.finish()], { type: "image/gif" });
  }
  async function video(job, progress) {
    const q = await page(), now = { ...state }, tMax = now.time.tMax, px = even(prefs.width), c = document.createElement("canvas"), frame = (f) => q.draw(c, px, { ...now, time: { ...now.time, t: tMax * f } });
    await frame(0);
    const rec = new MediaRecorder(c.captureStream(prefs.fps), { mimeType: videoType, videoBitsPerSecond: Math.min(40e6, Math.max(4e6, c.width * c.height * 6)) });
    const parts = [], done = new Promise((ok, fail) => { rec.onstop = ok; rec.onerror = (e) => fail(e.error || new Error("the recorder failed")); });
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.start();
    const start = performance.now(), length = prefs.seconds * 1000;
    for (;;) {
      const gone = Math.min(1, (performance.now() - start) / length);
      await frame(gone);
      progress(gone);
      await new Promise((r) => requestAnimationFrame(r));
      if (job.stop || gone >= 1) break;
    }
    await new Promise((r) => setTimeout(r, 120)); // let the last frame reach the recorder
    rec.stop();
    await done;
    return job.stop ? null : new Blob(parts, { type: rec.mimeType || videoType });
  }

  onSchemeChange(() => preview());
  return {
    el, side, bar, told,
    /** The page is on show, or no longer. Leaving it stops a recording. */
    show(on) { if (on === open) return; open = on; if (on) { sync(); preview(); } else if (busy) busy.stop = true; },
    /** Escape: stop a recording if there is one. */
    stop() { if (!busy) return false; busy.stop = true; return true; },
    update(s, dirty) { if (open && !busy && ["model", "pick", "probe", "time", "win", "opts", "cam"].some((k) => dirty.has(k))) { sync(); preview(); } },
  };
}
