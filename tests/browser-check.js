/* End-to-end check in a real browser (needs Playwright: `npm i --no-save playwright@1.56.1`).
 * Serves the site at /LaplaceAnalyser/ as GitHub Pages does and asserts: no script
 * errors, no Content Security Policy violations, no request leaves the page's own files,
 * no sideways scrolling at any width; the point s drives every figure in the same frame;
 * the numerical integral agrees with F(s) to 1%; a term picked in one place is picked in
 * all; what was typed, and the page it was on, survive a reload; bad input is refused in
 * words; storage and WebGL can be missing. Screenshots go to test-results/screenshots/.
 *
 * Each part below has a page of its own, so several run at once (JOBS of them). To run
 * only some, name them:  npm run test:browser -- input phone */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve, ROOT, BASE_PATH } from "./serve.js";
import { PRESETS } from "../js/lib/presets.js";

// Playwright from this folder's node_modules, or a machine-wide install.
const { chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));

const SHOTS = path.join(ROOT, "test-results", "screenshots");
const { server, origin } = await serve();
const base = origin + BASE_PATH;
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], // WebGL without a GPU
});
fs.mkdirSync(SHOTS, { recursive: true });

const LAPTOP = { width: 1280, height: 720 }, DESK = { width: 1440, height: 900 }, TABLET = { width: 1000, height: 800 }, PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 640 };
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function open(viewport, init, more = {}) {
  const context = await browser.newContext({ viewport, colorScheme: "light", ...more });
  if (typeof init === "function") await context.addInitScript(init);
  // what an earlier visit left, put there once: a reload finds what the page itself saved
  else if (init) await context.addInitScript((data) => { if (!sessionStorage.seeded) { sessionStorage.seeded = "1"; for (const [k, v] of Object.entries(data)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } }, init);
  const page = await context.newPage();
  const errors = [], outside = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => { if (!r.url().startsWith(base) && !r.url().startsWith("data:") && !r.url().startsWith("blob:" + origin)) outside.push(r.url()); });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI));
  });
  page.setDefaultTimeout(60000); // a machine with no GPU draws WebGL in software, slowly
  await page.goto(base);
  await ready(page);
  const clean = async (what) => {
    assert.deepEqual(errors, [], `${what}: script errors`);
    assert.deepEqual(await page.evaluate(() => window.__csp), [], `${what}: CSP violations`);
    assert.deepEqual(outside, [], `${what}: requests leaving the site`);
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(wide[0] <= wide[1] + 1, `${what} scrolls sideways: ${wide}`);
  };
  return { page, context, clean };
}
async function ready(page) { await page.waitForSelector(".problem .mf-row"); await page.evaluate(() => document.fonts.ready.then(() => 0)); await frame(page); }
const shot = (page, name, more = {}) => page.screenshot({ path: path.join(SHOTS, name + ".png"), timeout: 120000, ...more });

// ── what the page says ──
const texOf = (page, selector) => page.locator(selector).first().getAttribute("data-tex");
const allTex = (page, selector) => page.$$eval(selector, (els) => els.map((e) => e.dataset.tex || ""));
const complex = (text) => { const hit = /(-?[\d.]+) ([+-]) ([\d.]+)i/.exec(text); assert.ok(hit, `a complex number in ${text}`); return [Number(hit[1]), (hit[2] === "-" ? -1 : 1) * Number(hit[3])]; };
/** A figure's title line: its words, with the TeX of its maths. */
const titleOf = (page, id) => page.$$eval(`.f-${id} figcaption .v`, (els) => els.map((e) => e.dataset.prose).join("\n"));
const running = async (page) => complex((await titleOf(page, "sum")).match(/c-running\}\{([^}]*)\}/)[1]);
const labelsOf = (page, id) => allTex(page, `.f-${id} .mlayer .ml:not([hidden]), .f-${id} .mlayer .ml:not([hidden]) .m`);
const verdictOf = (page) => page.textContent(".word");
const figuresOn = (page) => page.$$eval(".fig", (els) => els.map((e) => e.dataset.f));
const timeNow = async (page) => Number((await texOf(page, "#timeOut")).match(/t = ([\d.]+)/)[1]);
const onPage = async (page) => page.getAttribute('.tabs [aria-selected="true"]', "data-v");
const canvasOf = (page, id) => page.locator(`.f-${id} .plot > canvas`);
const at = async (page, id, fx, fy) => { const b = await canvasOf(page, id).boundingBox(); return [b.x + b.width * fx, b.y + b.height * fy]; };
/** Set the time to so many hundredths of the window, with the keys. */
async function timeTo(page, hundredths) {
  await canvasOf(page, "time").focus();
  await page.keyboard.press(hundredths === 100 ? "End" : "Home");
  if (hundredths < 100) { for (let i = 0; i < Math.floor(hundredths / 10); i++) await page.keyboard.press("Shift+ArrowRight"); for (let i = 0; i < hundredths % 10; i++) await page.keyboard.press("ArrowRight"); }
  await frame(page);
}
// The maths boxes are typed into key by key, as a person would; what a box holds is
// kept as text beside it (for screen readers), which is what gets read back here.
const typeInto = async (page, id, text) => { await frame(page); await page.focus(id); await page.keyboard.press("Control+a"); await page.keyboard.press("Backspace"); await page.keyboard.type(text); };
const typeExpr = async (page, text) => { await typeInto(page, "#inExpr", text); await page.keyboard.press("Enter"); await frame(page); };
const exprText = (page) => page.textContent("#inExprText");
const kind = (page, mode) => page.click(`.kind [data-v="${mode}"]`);
const go = async (page, id) => { await page.click(`.tabs [data-v="${id}"]`); await frame(page); };
async function example(page, id) {
  if (await page.isVisible("#btnMenu")) { await page.click("#btnMenu"); await page.click('.menu button:has-text("Examples")'); } else await page.click('.kind button:has-text("Examples")');
  await page.click(`.ex[data-id="${id}"]`);
  await frame(page);
}
const refused = async (page, words) => { await page.waitForSelector("#inError:not([hidden])"); assert.match(await page.locator("#inError").innerText(), words); };
const stepsTex = (page) => allTex(page, ".step .eq");
const whole = (tex) => tex.join(" ").replace(/\\htmlClass\{[^}]*\}/g, "").replace(/[{}]/g, ""); // maths without the marks, for matching

const ODE = { mode: "ode", ode: "y'' + 2y' + 10y = 10", ics: ["0", "0"], fn: "e^(-0.5t) sin(3t)", rational: "(s + 3)/((s + 1)(s^2 + 2s + 5))" };
const saved = (more = {}) => ({ "laplaceanalyser.state": { v: 1, input: ODE, probe: { re: 0.5, im: 2 }, page: "working", ...more } });

const parts = {
  // ── the first visit: one picture, one thing to do ──
  async first() {
    const { page, clean } = await open(LAPTOP);
    assert.equal(await onPage(page), "integral");
    assert.equal(await exprText(page), "cos(t)");
    assert.deepEqual(await figuresOn(page), ["plane", "sum", "time"]);
    assert.equal(await page.getAttribute("#btnPlay", "aria-label"), "Play", "nothing is playing");
    assert.match(await page.locator(".intro").innerText(), /Drag/);
    await shot(page, "first-light");
    // s is dragged across the dashed line: the verdict changes, and the second sentence comes
    const from = await page.evaluate(() => { const r = document.querySelector(".f-plane canvas").getBoundingClientRect(), l = [...document.querySelectorAll(".f-plane .ml:not([hidden])")].map((e) => e.textContent); return { r: [r.x, r.y, r.width, r.height], l }; });
    assert.ok(from.l.length >= 3, "the plane is labelled");
    await canvasOf(page, "plane").focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowLeft");
    await frame(page);
    assert.equal(await page.getAttribute(".swap .b", "aria-hidden"), "false", "past the line, the next sentence");
    assert.match(await page.locator(".swap .b").innerText(), /poles/);
    // anything more, and the page is the whole tool
    await go(page, "working");
    await go(page, "integral");
    assert.deepEqual(await figuresOn(page), ["plane", "sum", "time", "integrand"]);
    assert.equal(await page.locator(".intro").count(), 0);
    await clean("the first visit");
  },

  // ── light and dark, shared with areeb's other sites ──
  async scheme() {
    const { page, clean } = await open(LAPTOP, { "design.settings": { theme: "console", motion: false, accent: "#123456" } });
    const scheme = () => page.getAttribute("html", "data-scheme"), kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("design.settings")));
    assert.equal(await scheme(), "dark", "a dark theme chosen on another site");
    assert.equal(await page.getAttribute("#btnScheme", "aria-checked"), "true");
    await shot(page, "first-dark");
    assert.deepEqual(await kept(), { theme: "console", motion: false, accent: "#123456" }, "nothing is written until it's switched here");
    await page.click("#btnScheme");
    assert.equal(await scheme(), "light");
    assert.deepEqual(await kept(), { theme: "light", motion: false, accent: "#123456" }, "only the theme is written");
    await page.reload();
    await ready(page);
    assert.equal(await scheme(), "light");
    const ink = () => page.evaluate(() => getComputedStyle(document.body).color), before = await ink();
    await page.click("#btnScheme");
    assert.notEqual(await ink(), before);
    await clean("light and dark");
    // with no choice made, the system's
    const other = await open(LAPTOP, null, { colorScheme: "dark" });
    assert.equal(await other.page.getAttribute("html", "data-scheme"), "dark");
    await other.page.emulateMedia({ colorScheme: "light" });
    await other.page.waitForFunction(() => document.documentElement.dataset.scheme === "light"); // and it follows, live
    await other.context.close();
  },

  // ── the integral: s, the verdict, and every figure together ──
  async integral() {
    const { page, clean } = await open(LAPTOP, saved({ input: { ...ODE, mode: "function", fn: "cos(t)" }, page: "integral", probe: { re: 1, im: 1 } }));
    assert.deepEqual(await figuresOn(page), ["plane", "sum", "time", "integrand"]);
    await page.fill("#probeRe", "0.5");
    await page.fill("#probeIm", "1");
    await timeTo(page, 100);
    // inside the region of convergence the numerical integral matches the closed form to 1%
    const closed = complex(await texOf(page, ".lines .big > .m")), total = await running(page);
    assert.ok(Math.hypot(closed[0] - 1.059, closed[1] + 0.235) < 2e-3, `F(0.5 + i) for cos(t): ${closed}`);
    assert.ok(Math.hypot(total[0] - closed[0], total[1] - closed[1]) <= 0.01 * Math.hypot(...closed), `integral ${total} against F(s) ${closed}`);
    assert.equal(await verdictOf(page), "Converges");
    await shot(page, "integral");
    // maths is typeset, not written out
    for (const [id, n] of [["plane", 1], ["sum", 1], ["time", 1]]) assert.ok((await page.locator(`.f-${id} .mlayer .katex`).count()) >= n, `${id}: its labels are KaTeX`);
    assert.ok((await page.locator("#timeOut .katex").count()) === 1 && (await page.locator(".sbox .katex").count()) === 3);

    // dragging s on the plane: every figure has the new s one frame later
    await timeTo(page, 12);
    const all = async () => ({ integrand: await titleOf(page, "integrand"), sum: await titleOf(page, "sum"), value: await texOf(page, ".lines .big > .m"), said: await canvasOf(page, "plane").getAttribute("aria-label") });
    const s = await at(page, "plane", 0.7, 0.35);
    await page.mouse.click(...s); // which puts s there
    await frame(page);
    const before = await all(), re0 = Number(await page.inputValue("#probeRe"));
    await page.mouse.move(...s);
    await page.mouse.down();
    await page.mouse.move(s[0] + 40, s[1] + 25, { steps: 3 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    const mid = await all();
    await page.mouse.up();
    for (const k in mid) assert.notEqual(mid[k], before[k], `${k} follows s`);
    assert.ok(Number(await page.inputValue("#probeRe")) > re0, "and so does its box");
    // a drag anywhere else moves the plane, not s; Fit brings it back
    const here = await page.inputValue("#probeRe"), [ex, ey] = await at(page, "plane", 0.3, 0.3);
    await page.mouse.move(ex, ey);
    await page.mouse.down();
    await page.mouse.move(ex + 60, ey + 30, { steps: 3 });
    await page.mouse.up();
    await frame(page);
    assert.equal(await page.inputValue("#probeRe"), here);
    await page.click('.f-plane [data-tool="fit"]');
    // a click places s, and the arrow keys move it
    await page.mouse.click(...(await at(page, "plane", 0.8, 0.25)));
    await frame(page);
    assert.notEqual(await page.inputValue("#probeRe"), here, "a click places s");
    const re = Number(await page.inputValue("#probeRe"));
    await page.keyboard.press("ArrowRight");
    await frame(page);
    assert.ok(Math.abs(Number(await page.inputValue("#probeRe")) - re - 0.1) < 1e-9, "an arrow key moves it by 0.1");

    // left of the imaginary axis the integral diverges, but F(s) still has a value
    await page.fill("#probeRe", "-0.3");
    await frame(page);
    assert.equal(await verdictOf(page), "Diverges");
    assert.match(await page.locator(".lines").innerText(), /still gives a number/);
    complex(await texOf(page, ".lines .big > .m"));
    await shot(page, "integral-diverges");
    await page.fill("#probeRe", "0");
    await frame(page);
    assert.equal(await verdictOf(page), "Never settles");
    await page.fill("#probeIm", "1");
    await frame(page);
    assert.match(await page.locator(".lines").innerText(), /on a pole/);
    assert.ok(await page.isHidden(".lines .big"), "no value on a pole");
    // something that isn't a number leaves s where it was, and says so
    await page.fill("#probeIm", "");
    assert.ok(await page.isVisible("#probeBad"));
    await clean("the integral");
  },

  // ── the raised plane ──
  async raised() {
    const { page, clean } = await open(LAPTOP, saved({ input: { ...ODE, mode: "function" }, page: "integral" }));
    await page.click('.f-plane [data-v="raised"]');
    await page.waitForSelector(".f-plane .sctl:not([hidden])");
    await page.waitForTimeout(600);
    const picture = async () => (await canvasOf(page, "plane").screenshot({ timeout: 120000 })).toString("base64"), s = async () => [await page.inputValue("#probeRe"), await page.inputValue("#probeIm")];
    await shot(page, "raised");
    const flat = await picture();
    assert.ok(flat.length > 20000, "the surface is drawn");
    await page.mouse.click(...(await at(page, "plane", 0.62, 0.7)));
    await frame(page);
    const placed = await s();
    assert.notDeepEqual(placed, ["0.5", "2"], "a click on the surface places s");
    await page.keyboard.press("ArrowRight");
    await frame(page);
    assert.ok(Number((await s())[0]) > Number(placed[0]), "an arrow key moves it");
    // a drag elsewhere turns it; with Shift it slides; the wheel comes nearer; Fit undoes all three
    const drag = async (fx, fy, dx, dy, key) => { const [x, y] = await at(page, "plane", fx, fy); if (key) await page.keyboard.down(key); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up(); if (key) await page.keyboard.up(key); await frame(page); };
    const now = await s();
    let last = await picture();
    const changed = async (what) => { await frame(page); const next = await picture(); assert.notEqual(next, last, what); last = next; assert.deepEqual(await s(), now, `${what}, and s stays where it is`); };
    await drag(0.15, 0.3, 90, 20); await changed("a drag turns it");
    await drag(0.2, 0.75, 40, 10, "Shift"); await changed("with Shift it slides");
    await page.mouse.move(...(await at(page, "plane", 0.4, 0.4)));
    await page.keyboard.down("Control"); await page.mouse.wheel(0, -40); await page.keyboard.up("Control"); await changed("it zooms");
    await canvasOf(page, "plane").focus();
    await page.keyboard.press("Alt+ArrowLeft"); await changed("and turns from the keyboard");
    await page.click('.f-plane [data-tool="fit"]'); await changed("Fit puts it back");
    await page.locator(".sctl input[type=range]").fill("0.9"); await changed("the height limit");
    await page.click('.sctl label:has-text("Log height")'); await changed("log height");
    await page.click('.sctl label:has-text("waves")'); await changed("the waves");
    // both ways at once, at full size
    await page.click('.f-plane [data-tool="big"]');
    await page.waitForTimeout(300);
    assert.deepEqual(await figuresOn(page), ["plane"]);
    await shot(page, "raised-both");
    await page.keyboard.press("Escape");
    await frame(page);
    assert.equal((await figuresOn(page)).length, 4, "Escape goes back");
    await page.waitForTimeout(400);
    await page.reload();
    await ready(page);
    assert.equal(await page.getAttribute('.f-plane [data-v="raised"]', "aria-checked"), "true", "it's still raised after a reload");
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("laplaceanalyser.state")).opts);
    assert.deepEqual(kept, { log: true, clamp: 0.9, samples: true });
    await clean("the raised plane");
  },

  // ── a browser with no WebGL still has the flat plane, and says why there is no other ──
  async nogl() {
    const { page } = await open(LAPTOP, () => { const real = HTMLCanvasElement.prototype.getContext, real2 = window.OffscreenCanvas?.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : real.call(this, type, ...a); }; if (real2) OffscreenCanvas.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : real2.call(this, type, ...a); }; });
    await page.click('.f-plane [data-v="raised"]');
    await page.waitForSelector(".nogl:not([hidden])");
    assert.equal(await page.getAttribute('.f-plane [data-v="flat"]', "aria-checked"), "true");
    assert.ok((await labelsOf(page, "plane")).length > 3, "the flat plane is drawn");
  },

  // ── time ──
  async time() {
    const { page, clean } = await open(LAPTOP, saved({ input: { ...ODE, mode: "function", fn: "cos(t)" } }));
    await timeTo(page, 15);
    assert.match(await texOf(page, "#timeOut"), /t = 3\.00/);
    await page.keyboard.press("ArrowRight");
    await frame(page);
    assert.match(await texOf(page, "#timeOut"), /t = 3\.20/);
    assert.match(await canvasOf(page, "time").getAttribute("aria-valuetext"), /3\.20? seconds, f is/);
    await page.click("#btnPlay");
    await page.waitForTimeout(250);
    assert.equal(await page.getAttribute("#btnPlay", "aria-label"), "Pause");
    await page.click("#btnPlay");
    await frame(page);
    const stopped = await timeNow(page);
    assert.ok(stopped > 3.2, "time advanced while playing");
    // Space plays from anywhere that isn't a control or a box; the speed goes round
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Space");
    await frame(page);
    assert.equal(await page.getAttribute("#btnPlay", "aria-label"), "Pause");
    await page.keyboard.press("Space");
    await page.click("#btnSpeed");
    await frame(page);
    assert.equal(await page.getAttribute("#btnSpeed", "aria-label"), "Speed, 2 times");
    // a click on the figure sets the time, and the window can be longer or shorter
    await page.mouse.click(...(await at(page, "time", 0.5, 0.12)));
    await frame(page);
    assert.ok(Math.abs((await timeNow(page)) - 10) < 1.2, "a click sets the time");
    await page.click('.f-time [data-tool="twice"]');
    await frame(page);
    assert.equal(await canvasOf(page, "time").getAttribute("aria-valuemax"), "40");
    await clean("time");
  },

  // ── the working: one term, everywhere at once ──
  async working() {
    const { page, clean } = await open(DESK, saved());
    assert.deepEqual(await figuresOn(page), ["plane", "arrows", "time"]);
    const lit = () => page.$$eval(".step .pk-on", (els) => [...new Set(els.map((e) => /pk-(?!on)(\w+)/.exec(e.className)[1]))]), braced = () => page.locator(".rules .brace").count();
    assert.equal(await braced(), 0, "nothing is picked to begin with");
    assert.ok((await page.getAttribute(".rules .dots", "d")).length > 20, "what can be picked is underlined");
    // on a term of the last step
    const term = await page.locator(".step").last().locator(".pk-p1 .mord").first().boundingBox();
    await page.mouse.move(term.x + 2, term.y + term.height / 2);
    await frame(page);
    assert.deepEqual(await lit(), ["p1"], "pointing shows it");
    await page.mouse.click(term.x + 2, term.y + term.height / 2);
    await page.mouse.move(5, 400);
    await frame(page);
    assert.deepEqual(await lit(), ["p1"], "a click keeps it");
    assert.equal(await braced(), 1);
    assert.ok(await page.locator(".rules .line").count(), "a line runs from it to the figures");
    assert.match(await page.locator(".note").innerText(), /pole/);
    await page.waitForTimeout(400);
    await shot(page, "working-picked");
    await page.keyboard.press("Escape");
    await frame(page);
    assert.deepEqual(await lit(), [], "Escape lets go");
    // the same term from the keyboard, and from the figures
    await page.focus(".work");
    await page.keyboard.press("ArrowDown");
    await frame(page);
    assert.equal((await lit()).length, 1, "the arrow keys go through the terms");
    assert.notEqual(await page.locator(".work + .sr").textContent(), "", "and say which");
    await page.keyboard.press("Escape");
    await page.mouse.click(...(await at(page, "arrows", 0.1, 0.5)));
    await frame(page);
    const fromDial = await lit();
    if (fromDial.length) await page.keyboard.press("Escape");
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("]");
    await frame(page);
    const one = await lit();
    await page.keyboard.press("]");
    await frame(page);
    assert.notDeepEqual(await lit(), one, "] goes on to the next");
    // kept over a reload
    const now = await lit();
    await page.waitForTimeout(400);
    await page.reload();
    await ready(page);
    assert.deepEqual(await lit(), now);
    // a figure at full size, and back
    await page.click('.f-time [data-tool="big"]');
    await frame(page);
    assert.deepEqual(await figuresOn(page), ["time"]);
    await page.keyboard.press("Escape");
    await frame(page);
    assert.equal((await figuresOn(page)).length, 3);
    await clean("the working");
  },

  // ── input: equations, examples, refusals ──
  async input() {
    const { page, clean } = await open(LAPTOP);
    await kind(page, "ode");
    await frame(page);
    assert.equal(await onPage(page), "working", "an equation opens The working");
    assert.equal(await page.getAttribute('.kind [data-v="ode"]', "aria-checked"), "true");
    await example(page, "resonance");
    assert.equal(await exprText(page), "y'' + 4y = cos(2t)");
    assert.ok((await page.locator(".step").count()) >= 4);
    assert.match(whole(await stepsTex(page)), /y\(t\) = .*\\tfrac14\s*(\\,)?\s*t\s*(\\,)?\s*\\sin\(2t\)/);
    await typeInto(page, "#inIc0", "1");
    // typing is read after a short pause; wait for the solution to follow rather than for a fixed time
    await page.waitForFunction(() => /\\cos\(2t\)/.test([...document.querySelectorAll(".step:last-child .eq")].map((e) => e.dataset.tex).join("")), null, { timeout: 10000 });
    await shot(page, "working-laptop");
    await typeExpr(page, "y'' + y^2 = 0");
    await refused(page, /non-linear/);
    assert.ok((await page.getAttribute("#app", "data-stale")) !== null, "the figures are greyed while the input is wrong");
    assert.match(await page.locator(".stale").innerText(), /Below is still .* the last one that worked/s);
    await typeExpr(page, "y''' + y = 1");
    assert.ok(await page.isHidden("#inError"));
    assert.equal(await page.getAttribute("#app", "data-stale"), null);
    assert.equal(await page.locator(".starts .mf").count(), 3, "a third-order equation asks for three starting values");
    await kind(page, "rational");
    await typeExpr(page, "1/(1 - e^(-s))");
    await refused(page, /Delay factors can only multiply/);

    // text with two meanings is asked about, never guessed
    await kind(page, "function");
    await page.focus("#inExpr");
    await page.keyboard.press("Control+a");
    await page.evaluate(() => { const data = new DataTransfer(); data.setData("text/plain", "3e^-2t sin(3t)"); document.getElementById("inExpr").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
    await page.keyboard.press("Enter");
    await frame(page);
    await refused(page, /Which did you mean/);
    assert.ok((await page.locator(".answers button").count()) >= 2);
    await shot(page, "two-meanings");
    await page.locator(".answers button").first().click();
    await frame(page);
    assert.ok(await page.isHidden(".answers"), "one press settles it");
    assert.ok(await page.isHidden("#inError"));

    // the examples can be searched, by name, field or what they say
    await page.click('.kind button:has-text("Examples")');
    assert.ok((await page.locator(".ex").count()) >= 50);
    assert.ok((await page.locator(".sheet[open] h3").count()) >= 8, "from several fields");
    await page.keyboard.type("resonance");
    const found = await page.locator(".ex:visible").count();
    assert.ok(found >= 1 && found < 20, `${found} for resonance`);
    await shot(page, "examples");
    await page.keyboard.press("Control+a");
    await page.keyboard.type("zzz");
    assert.match(await page.locator(".sheet[open] [role=status]").innerText(), /No example/);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".sheet[open]", { state: "detached" });
    await clean("input");
  },

  // ── the maths box: typeset while it is typed ──
  async box() {
    const { page, clean } = await open(LAPTOP, saved({ input: { ...ODE, mode: "rational" } }));
    const box = ".problem .maths .mf", keys = (text) => page.keyboard.type(text);
    await typeInto(page, "#inExpr", "(s+3)/((s+1)(s^2 +4))");
    assert.equal(await exprText(page), "(s + 3)/((s + 1)(s^2 + 4))", "a typed line comes out as the fraction it is");
    assert.equal(await page.locator(`${box} .mf-frac`).count(), 1);
    assert.equal(await page.locator(`${box} .mf-frac > .mf-row`).first().innerText(), "s+3", "brackets around a whole numerator are dropped");
    assert.equal(await page.locator(`${box} .mf-sup`).count(), 1, "and ^ makes a power");
    assert.equal(await page.locator(`${box} .mf-caret`).count(), 1, "the cursor is drawn while the box has the focus");
    // the bar is level with the minus sign beside it
    await typeInto(page, "#inExpr", "s-1/(s^2 +1)");
    const level = await page.$eval(box, (el) => {
      const line = el.querySelector(".mf-body > .mf-row");
      return { bar: line.querySelector(".mf-frac > .mf-row + .mf-row").getBoundingClientRect().top, base: line.querySelector(":scope > .mf-base").getBoundingClientRect().top, size: parseFloat(getComputedStyle(line).fontSize) };
    });
    assert.ok(Math.abs(level.base - level.bar - 0.25 * level.size) < 1.5, `the fraction bar is a quarter of an em above the baseline (${(level.base - level.bar).toFixed(1)}px at ${level.size}px)`);
    // without the space the power keeps going, and the box shows it, and says so
    await typeInto(page, "#inExpr", "1/s^2+4");
    assert.equal(await exprText(page), "1/(s^(2 + 4))");
    assert.match(await page.locator("#inSlot").innerText(), /in the power/);
    await page.waitForFunction(() => /Read as/.test(document.getElementById("inRead").textContent));
    await shot(page, "in-the-power");
    // Backspace takes a fraction apart again; undo and redo
    await typeInto(page, "#inExpr", "1/");
    assert.equal(await page.locator(`${box} .mf-empty`).count(), 1, "an empty denominator shows as a box to fill");
    await page.keyboard.press("Enter");
    await frame(page);
    await refused(page, /still empty/);
    await page.keyboard.press("Backspace");
    assert.equal(await exprText(page), "1");
    await page.keyboard.press("Control+z");
    assert.equal(await page.locator(`${box} .mf-frac`).count(), 1, "undo");
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await page.locator(`${box} .mf-frac`).count(), 0, "redo");
    await page.click(".undo");
    assert.equal(await page.locator(`${box} .mf-frac`).count(), 1, "the Undo button");
    // brackets close themselves; the keys under the box type for you
    await typeInto(page, "#inExpr", "1/((s+1");
    assert.equal(await page.locator(`${box} .mf-ghost`).count(), 2, "an open bracket gets a grey partner");
    assert.equal(await exprText(page), "1/((s + 1))");
    await typeInto(page, "#inExpr", "s");
    await page.click('.keys [aria-label="Power"]');
    await keys("2 +1");
    await page.keyboard.press("Control+a");
    await page.click('.keys [aria-label="Fraction"]');
    await keys("s^3");
    assert.equal(await exprText(page), "(s^2 + 1)/(s^3)", "a selection becomes the numerator");
    // a click puts the cursor where it lands: in the numerator, after the s
    // (the box redraws when its height changes, so let that happen, then read the place in one go)
    await frame(page);
    const s0 = await page.$eval(`${box} .mf-frac > .mf-row .mf-var`, (el) => { const r = el.getBoundingClientRect(); return { x: r.right - 1, y: (r.top + r.bottom) / 2 }; });
    await page.mouse.click(s0.x, s0.y);
    await keys("t");
    assert.equal(await exprText(page), "(st^2 + 1)/(s^3)");
    // keys that follow a change of kind in the same instant land in the new kind's text
    await kind(page, "function");
    await page.focus("#inExpr");
    await page.keyboard.type(" +1");
    await page.keyboard.press("Enter");
    await frame(page);
    assert.match(await exprText(page), / \+ 1$/, "typed straight after switching kind");
    assert.ok(await page.isHidden("#inError"));
    await kind(page, "rational");
    // pasted text is read whole, the way the parser reads it
    await page.focus("#inExpr");
    await page.keyboard.press("Control+a");
    await page.evaluate(() => { const data = new DataTransfer(); data.setData("text/plain", "1/(s^2 + 2s + 5)"); document.getElementById("inExpr").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
    assert.equal(await exprText(page), "1/(s^2 + 2s + 5)");
    await page.keyboard.press("Enter");
    await frame(page);
    assert.ok(await page.isHidden("#inError"));
    // and it's still there after a reload, on the page it was on
    await go(page, "integral");
    await page.waitForTimeout(400);
    await page.reload();
    await ready(page);
    assert.equal(await exprText(page), "1/(s^2 + 2s + 5)");
    assert.equal(await onPage(page), "integral");
    await clean("the maths box");
  },

  // ── saving a picture: the page, a still, and what it remembers ──
  async picture() {
    const { page, context, clean } = await open(LAPTOP, saved({ input: { ...ODE, mode: "function" }, pick: "p0" }));
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { choose, tick, width, settle, previewed, saveNow } = saver(page);
    await page.click("#btnPicture");
    await settle();
    let pre = await previewed();
    assert.ok(pre.ink > 100 && pre.corner === 255, "a preview is drawn, on its paper");
    await shot(page, "save-a-picture");
    await choose("Shape", "16:9");
    await settle();
    pre = await previewed();
    assert.ok(Math.abs(pre.w / pre.h - 16 / 9) < 0.02, "16 : 9");
    let got = await saveNow();
    assert.equal(got.name, "laplace-analyser-e-0-5t-sin-3t.png");
    assert.deepEqual([got.bytes.readUInt32BE(16), got.bytes.readUInt32BE(20)], [1920, 1080], "PNG size");
    assert.equal(await page.textContent("#picSave"), "Saved");
    await page.waitForFunction(() => document.getElementById("picSave").textContent === "Save");
    await page.click("#picCopy");
    await page.waitForFunction(() => document.getElementById("picCopy").textContent === "Copied");
    assert.deepEqual(await page.evaluate(async () => (await navigator.clipboard.read())[0].types), ["image/png"]);
    // another shape, dark, see-through, one figure without s
    await page.click('button:has-text("Size, text and labels")');
    await choose("What", "figure");
    await choose("Shape", "1:1");
    await width("1000");
    await choose("Colours", "dark");
    await tick("See-through", true); await tick("The point", false);
    await settle();
    pre = await previewed();
    assert.ok(pre.corner === 0 && pre.ink > 50, "a see-through preview");
    assert.ok(Math.abs(pre.w - pre.h) <= 2, "square");
    got = await saveNow();
    assert.deepEqual([got.bytes.readUInt32BE(16), got.bytes.readUInt32BE(20), got.bytes[25]], [1000, 1000, 6], "a square PNG with an alpha channel");
    // the raised plane, and each of the others, can be saved on its own
    await tick("See-through", false);
    await choose("How the plane is drawn", "raised");
    await settle();
    await page.waitForFunction(() => { const c = document.querySelector(".paper canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 997) seen.add(d[i] + "," + d[i + 1] + "," + d[i + 2]); return seen.size > 20; });
    assert.ok((await saveNow()).bytes.length > 30000, "the raised plane, as a picture");
    for (const id of ["arrows", "time", "sum", "integrand"]) { await choose("Figure", id); await settle(); assert.ok((await previewed()).ink > 50, id); }
    // too small to read is said before it's saved
    await width("320");
    await settle();
    assert.match(await page.locator(".opts > .say:not([hidden])").innerText(), /too small/);
    // Escape goes back to the page it was opened from, and the choices are remembered
    await page.keyboard.press("Escape");
    await frame(page);
    assert.equal(await onPage(page), "working");
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("laplaceanalyser.image")));
    assert.deepEqual([kept.ratio, kept.what, kept.theme, kept.width], ["1:1", "figure", "dark", 320]);
    await clean("saving a picture");
  },

  // ── time playing: a GIF, then a video where the browser can record one ──
  async moving() {
    // what an older version saved, when a picture was any number of views
    const old = { format: "gif", ratio: "1:1", width: 480, height: 480, seconds: 4, fps: 10, theme: "light", views: ["time"] };
    const { page, clean } = await open(LAPTOP, { ...saved({ input: { ...ODE, mode: "function" } }), "laplaceanalyser.image": old });
    const { choose, settle, saveNow } = saver(page);
    await page.click("#btnPicture");
    await settle();
    assert.equal(await page.getAttribute('.saver [data-v="figure"]', "aria-checked"), "true", "one view, as it was");
    assert.equal(await page.getAttribute('.saver [data-v="time"]', "aria-checked"), "true");
    // stopped half-way, nothing is saved
    await page.click("#picSave");
    await page.waitForFunction(() => /^Stop/.test(document.getElementById("picSave").textContent));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.getElementById("picSave").textContent === "Save");
    let got = await saveNow();
    assert.equal(got.bytes.subarray(0, 6).toString("latin1"), "GIF89a");
    assert.deepEqual([got.bytes.readUInt16LE(6), got.bytes.readUInt16LE(8)], [480, 480], "GIF size");
    let frames = 0;
    for (let i = 0; i < got.bytes.length - 8; i++) if (got.bytes[i] === 0x21 && got.bytes[i + 1] === 0xf9 && got.bytes[i + 2] === 4 && got.bytes[i + 7] === 0) frames++;
    assert.ok(frames >= 40, `the GIF has its 40 frames (${frames} found)`);
    if (await page.locator('.saver [data-v="video"]').count()) {
      await choose("Kind", "video");
      got = await saveNow();
      assert.match(got.name, /\.(mp4|webm)$/);
      assert.ok(got.bytes.length > 20000, `a video of ${got.bytes.length} bytes`);
    }
    await clean("moving pictures");
  },

  // ── keyboard, focus and help ──
  async keyboard() {
    const { page, clean } = await open(LAPTOP, saved());
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "skip", "the first stop skips to the figures");
    await page.keyboard.press("Enter");
    assert.ok(await page.evaluate(() => !!document.activeElement.closest(".plate")));
    const ring = await page.evaluate(() => { const b = document.getElementById("btnHelp"); b.focus(); return getComputedStyle(b).outlineStyle; });
    assert.ok(ring === "solid" || ring === "auto", "a visible focus ring");
    // the two pages are tabs: one stop, and the arrow keys
    await page.focus('.tabs [aria-selected="true"]');
    await page.keyboard.press("ArrowRight");
    await frame(page);
    assert.equal(await onPage(page), "integral");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.v), "integral", "the focus stays on the tab");
    await page.click("#btnHelp");
    assert.ok(await page.isVisible(".sheet[open]"));
    assert.ok((await page.locator(".sheet[open] .katex").count()) > 10, "its maths is typeset");
    await shot(page, "help");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".sheet[open]", { state: "detached" });
    assert.equal(await page.evaluate(() => document.activeElement.id), "btnHelp", "and the focus goes back");
    await clean("the keyboard");
  },

  // ── impulses, delays and the lecture's rules, each named where it shows ──
  async rules() {
    const { page, clean } = await open(DESK);
    await go(page, "working");
    await example(page, "highpass");
    await go(page, "integral");
    assert.ok((await labelsOf(page, "time")).some((t) => /\\delta\(t\)/.test(t)), "the time figure labels the impulse");
    assert.ok((await labelsOf(page, "sum")).some((t) => /\\delta\(t\)/.test(t)), "the integral names the impulse's jump");
    assert.match(await page.locator(".f-integrand .mlayer").innerText(), /not drawn/, "the integrand says what it leaves out");
    assert.equal(await verdictOf(page), "Converges");
    await shot(page, "example-highpass");
    await example(page, "hammer");
    assert.equal(await onPage(page), "working");
    assert.deepEqual(await allTex(page, ".starts label > .m"), ["Iy(0^-)=", "Iy'(0^-)="], "starting values just before the blow");
    await shot(page, "example-hammer");
    // impulses alone: no poles, and the whole plane converges
    await example(page, "impulse");
    assert.match(await page.locator(".f-plane .mlayer").innerText(), /No poles/);
    assert.match(await page.locator(".f-arrows .mlayer").innerText(), /No poles, so no arrows/);
    await shot(page, "example-impulse");
    // delays: a jump where the step switches on, e^(−sT) in the steps
    await example(page, "deadtime");
    assert.match(whole(await stepsTex(page)), /\\left\[1 - e\^-\(t - 2\)\\right\]\s*u\(t - 2\)/, "the solution is switched on at t = 2");
    assert.match(await page.locator(".f-plane .mlayer").innerText(), /Zeros without end, not drawn/);
    await shot(page, "example-deadtime");
    await example(page, "rectpulse");
    await shot(page, "example-rectpulse");
    for (const [id, title] of [["pfe", "Equate coefficients"], ["derivstep", "The derivative rule"], ["conv", "The convolution rule"], ["expscale", "Exponential scaling"]]) {
      await example(page, id);
      await go(page, "working");
      assert.ok((await page.locator(".step .t").allInnerTexts()).some((t) => t.startsWith(title)), `${id}: ${title}`);
    }
    await shot(page, "example-pfe");
    // the transform of cos(t)
    await example(page, "cos");
    assert.match(whole(await stepsTex(page)), /\\fracss\^2 \+ 1/);
    // typed with the box's δ key
    await kind(page, "function");
    await typeInto(page, "#inExpr", "2");
    await page.click('.keys [aria-label="Unit impulse"]');
    await page.keyboard.type("t) + e^(-t");
    await page.keyboard.press("Enter");
    await frame(page);
    assert.equal(await exprText(page), "2delta(t) + e^(-t)");
    assert.ok(await page.isHidden("#inError"));
    assert.match(whole(await stepsTex(page)), /F\(s\) = 2 \+ \\frac1s \+ 1/, "transformed term by term");
    await clean("the rules");
  },

  // ── phone: one column, nothing sideways ──
  async phone() {
    const { page, clean } = await open(PHONE, null, { hasTouch: true, isMobile: true });
    await shot(page, "phone-first", { fullPage: true });
    // a tap puts the cursor in the maths box (and so raises the keyboard); its keys type for a thumb
    await page.tap(".problem .maths .mf");
    assert.equal(await page.evaluate(() => document.activeElement.id), "inExpr");
    await page.keyboard.type(" +t");
    await page.tap('.keys [aria-label="Power"]');
    await page.keyboard.type("2 /3");
    await page.keyboard.press("Enter");
    await frame(page);
    assert.equal(await exprText(page), "cos(t) + t^2/3");
    assert.ok(await page.isHidden("#inError"));
    await shot(page, "phone-integral", { fullPage: true });
    await go(page, "working");
    for (const id of ["arrows", "time", "plane"]) { await page.tap(`.strip [data-v="${id}"]`); await frame(page); assert.deepEqual(await figuresOn(page), [id]); const box = await canvasOf(page, id).boundingBox(); assert.ok(box.height > 100 && box.width > 250, `${id} has room`); }
    // the time is a slider within reach of a thumb
    await page.$eval("#timeRange", (r) => { r.value = "3"; r.dispatchEvent(new Event("input")); });
    await frame(page);
    assert.match(await texOf(page, "#timeOut"), /t = 3\.00/);
    // everything that is tapped is big enough to tap
    const small = await page.$$eval(".tabs button, .kind button, .strip button, .transport button, .head .right button", (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 80)));
    assert.deepEqual(small, []);
    await shot(page, "phone-working", { fullPage: true });
    // what is on the right at a desk is in a menu
    await page.tap("#btnMenu");
    await page.click('.menu button:has-text("Save a picture")');
    await page.waitForSelector(".paper canvas");
    await page.waitForTimeout(500);
    await shot(page, "phone-picture", { fullPage: true });
    await clean("phone");
  },
  // on The integral a finger drags s, and swipes anywhere else scroll the page
  async touch() {
    const { page, context, clean } = await open(PHONE, saved({ input: { ...ODE, mode: "function" }, page: "integral" }), { hasTouch: true, isMobile: true });
    await canvasOf(page, "plane").scrollIntoViewIfNeeded();
    const cdp = await context.newCDPSession(page), send = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const swipe = async (from, to) => { await send("touchStart", [from]); for (let i = 1; i <= 8; i++) { await send("touchMove", [[from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]]); await page.waitForTimeout(16); } await send("touchEnd", []); await frame(page); };
    const re = () => page.inputValue("#probeRe"), s = await at(page, "plane", 0.75, 0.4);
    await page.touchscreen.tap(...s); // which puts s there
    await frame(page);
    const before = await re();
    await swipe(s, [s[0] - 60, s[1]]);
    const now = await re();
    assert.ok(Number(now) < Number(before), "a finger on s drags it");
    const y0 = await page.evaluate(() => scrollY), far = await at(page, "plane", 0.25, 0.8);
    await swipe(far, [far[0], far[1] - 160]);
    await page.waitForTimeout(300);
    assert.equal(await re(), now, "a swipe past it doesn't move s");
    assert.notEqual(await page.evaluate(() => scrollY), y0, "it scrolls the page");
    await clean("touch");
  },

  // ── no storage (private mode, or blocked): everything still works, nothing is kept ──
  async nostorage() {
    const { page, clean } = await open(LAPTOP, () => {
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } });
    });
    assert.equal(await exprText(page), "cos(t)");
    await go(page, "working");
    await page.click("#btnScheme");
    assert.equal(await page.getAttribute("html", "data-scheme"), "dark");
    await page.click("#btnPicture");
    await page.waitForTimeout(300);
    await clean("without storage");
  },

  // ── what was typed is never lost: retyping, reloading half-way, trying an example ──
  async typed() {
    const { page, clean } = await open(LAPTOP);
    await kind(page, "ode");
    await typeExpr(page, "y'' + 4y = 0");
    await typeInto(page, "#inIc0", "1");
    await typeInto(page, "#inIc1", "2");
    await page.keyboard.press("Enter");
    // the equation is retyped with pauses, so its order drops to 1 and comes back
    await typeInto(page, "#inExpr", "y'");
    await page.keyboard.press("Enter");
    await frame(page);
    assert.equal(await page.locator(".starts .mf").count(), 1);
    await typeExpr(page, "y'' + 9y = 0");
    assert.equal(await page.textContent("#inIc1Text"), "2", "y'(0) came back with its box");
    assert.match(whole(await stepsTex(page)), /\\sin\(3t\)/, "and is used");

    // reloaded in the middle of a change: the text, its message and the last good result
    await typeInto(page, "#inExpr", "y'' + 9y = ");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400); // saving waits for a pause
    for (let n = 0; n < 2; n++) {
      await page.reload();
      await ready(page);
      assert.equal((await exprText(page)).trim(), "y'' + 9y =", "the unfinished equation is still there");
      assert.equal(await page.textContent("#inIc1Text"), "2");
      assert.ok(await page.isVisible("#inError"));
      assert.ok((await page.getAttribute("#app", "data-stale")) !== null, "the figures say they're behind");
      assert.match(await page.locator(".stale .m").getAttribute("data-tex"), /y'' \+ 9\s*y = 0/, "over the last equation that worked");
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press("]"); // anything that saves
      await page.waitForTimeout(400);
    }
    await typeExpr(page, "y'' + 9y = 0");
    assert.ok(await page.isHidden("#inError"));

    // a long input is an input like any other
    const long = Array.from({ length: 60 }, () => "1").join(" + ") + " + " + "0".repeat(300) + "1";
    await kind(page, "function");
    await typeExpr(page, long);
    await page.waitForTimeout(400);
    await page.reload();
    await ready(page);
    assert.ok((await exprText(page)).length > 500, "more than 400 characters come back");

    // an example takes its place, and gives it back
    await typeExpr(page, "t e^(-4t)");
    assert.ok(await page.isHidden(".back"));
    await example(page, "resonance");
    await example(page, "rc");
    await page.click(".back");
    await frame(page);
    assert.equal((await exprText(page)).replaceAll(" ", ""), "te^(-4t)");
    assert.equal(await page.getAttribute('.kind [data-v="function"]', "aria-checked"), "true");
    assert.ok(await page.isHidden(".back"));

    // a real circuit: it rings and settles within a millisecond, and the figure shows it
    await kind(page, "ode");
    await typeInto(page, "#inIc0", "0");
    await typeInto(page, "#inIc1", "0");
    await typeExpr(page, "0.0000000001y'' + 0.000002y' + y = 1");
    await timeTo(page, 100);
    assert.match(await texOf(page, "#timeOut"), /t = 0\.00100/);
    await timeTo(page, 3);
    assert.match(await texOf(page, "#timeOut"), /0\.00003/);
    assert.ok((await labelsOf(page, "time")).some((t) => /^I1\.7/.test(t)), "the overshoot");
    await shot(page, "fast-circuit");
    await clean("with unfinished input");
  },

  // ── what an older version saved still works, and what makes no sense is ignored ──
  async older() {
    const layout = '{"v":1,"tree":{"type":"split","children":[{"type":"stack","tabs":["input"]},{"type":"stack","tabs":["surface","integral"],"active":"integral"}]}}';
    // as it was before there were pages: no page, no pick
    const { page, clean } = await open(LAPTOP, { "laplaceanalyser.state": { v: 1, input: { ...ODE, mode: "function" }, probe: { re: 1, im: 1 }, opts: { log: true, clamp: 0.25, samples: false } }, "laplaceanalyser.layout": layout });
    assert.equal(await exprText(page), "e^(-0.5t) sin(3t)");
    assert.equal(await onPage(page), "integral", "the integral was open, so it opens there");
    assert.equal(await page.inputValue("#probeRe"), "1");
    assert.equal(await page.evaluate(() => localStorage.getItem("laplaceanalyser.layout")), null, "the old layout is used once");
    await clean("with an older version's data");
    const bad = await open(LAPTOP, { "laplaceanalyser.layout": '{"v":1,"tree":{"type":"split","children":[{"type":"stack","tabs":["nope"]}]}}', "laplaceanalyser.state": "{not json", "laplaceanalyser.image": "[1,2]" });
    assert.equal(await exprText(bad.page), "cos(t)");
    await bad.page.click("#btnPicture");
    await bad.page.waitForTimeout(300);
    await bad.clean("with broken saved data");
    await bad.context.close();
  },

  // ── reduced motion: nothing moves until asked ──
  async still() {
    const { page } = await open(LAPTOP, saved(), { reducedMotion: "reduce" });
    const t0 = await texOf(page, "#timeOut");
    await page.waitForTimeout(400);
    assert.equal(await texOf(page, "#timeOut"), t0);
    await page.keyboard.press("]");
    await frame(page);
    const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().endTime > 1).length);
    assert.equal(moving, 0);
  },
};
// ── every example, on both pages, at every width: it opens, its maths is set, nothing is too wide ──
for (const [name, size, more] of [["desk", DESK], ["tablet", TABLET], ["phone", PHONE, { hasTouch: true, isMobile: true }], ["small", SMALL, { hasTouch: true, isMobile: true }]]) for (const half of [0, 1]) {
  parts[`examples-${name}-${half + 1}`] = async () => {
    const { page, clean } = await open(size, saved(), more);
    for (const p of PRESETS.filter((_, i) => i % 2 === half)) {
      await example(page, p.id);
      for (const where of ["working", "integral"]) {
        await go(page, where);
        assert.ok(await page.isHidden("#inError"), p.id);
        const wrong = await page.evaluate(() => {
          const W = document.documentElement.clientWidth, out = [];
          if (document.documentElement.scrollWidth > W + 1) out.push("the page scrolls sideways");
          for (const e of document.querySelectorAll(".katex-error")) out.push(`not typeset: ${e.textContent}`);
          for (const e of document.querySelectorAll(".step:not(.wide) .eq .katex-html, .lines .katex-html, .lines .eq, .stale, .note:not([hidden]), figcaption .v")) { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1) out.push(`too wide: ${e.textContent.slice(0, 40)}`); }
          return out;
        });
        assert.deepEqual(wrong, [], `${p.id}, ${where}`);
      }
      if (name === "desk" && ["car", "coupled", "aircraft", "string", "erlang"].includes(p.id)) { await go(page, "working"); await shot(page, "example-" + p.id); }
    }
    await clean(`examples, ${name}`);
  };
}

/** What the page "Save a picture" is driven with. */
function saver(page) {
  const read = async (download) => { const file = path.join(SHOTS, "saved-" + download.suggestedFilename()); await download.saveAs(file); return fs.readFileSync(file); };
  const setNumber = async (label, v) => { const el = page.locator(`.saver input[aria-label="${label}"]`); await el.fill(v); await el.dispatchEvent("change"); };
  return {
    choose: (name, v) => page.click(`.saver [aria-label="${name}"] [data-v="${v}"]`),
    tick: (words, on) => page.locator(`.saver .check:has-text("${words}") input`).setChecked(on),
    width: (v) => setNumber("Width in pixels", v),
    settle: () => page.waitForTimeout(600),
    previewed: () => page.$eval(".paper canvas", (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] && (d[i] !== d[0] || d[i + 3] !== d[3])) ink++; return { w: c.width, h: c.height, ink, corner: d[3] }; }),
    async saveNow() { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 300000 }), page.click("#picSave")]); return { name: d.suggestedFilename(), bytes: await read(d) }; },
  };
}

// ── run them: the long ones first, a few at a time ──
const asked = process.argv.slice(2), names = Object.keys(parts).filter((n) => !asked.length || asked.some((a) => n.startsWith(a)));
names.sort((a, b) => b.startsWith("examples") - a.startsWith("examples"));
const JOBS = Number(process.env.JOBS) || Math.max(2, Math.min(6, os.availableParallelism()));
let failed = names.length ? 0 : 1;
await Promise.all(Array.from({ length: JOBS }, async () => {
  for (let name; (name = names.shift()); ) {
    const from = Date.now();
    try { await parts[name](); console.log(`ok    ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`); } catch (e) { failed++; console.error(`FAIL  ${name}\n${e.stack}`); }
  }
}));
console.log(failed ? `${failed} failed` : "browser check passed");
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
