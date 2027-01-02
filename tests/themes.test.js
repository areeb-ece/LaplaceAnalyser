// The colours of css/tokens.css have to stay readable in both schemes, on the page and on
// the plates the figures are drawn on: 4.5:1 for text, and the 3:1 that WCAG asks of
// graphics for marks. The values are checked against the spec's measured ones, so a token
// can't drift without this saying so.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const css = read("css/tokens.css"), palette = read("js/palette.js"), style = read("css/style.css");

function schemes() {
  const out = {};
  for (const m of css.matchAll(/^(?::root, )?\[data-scheme="(\w+)"\] \{([^}]*)\}/gm)) {
    out[m[1]] = Object.fromEntries([...m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((v) => [v[1], v[2].trim()]));
  }
  return out;
}
const lum = (hex) => [1, 3, 5].reduce((n, i, k) => {
  let c = parseInt(hex.slice(i, i + 2), 16) / 255;
  c = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return n + c * [0.2126, 0.7152, 0.0722][k];
}, 0);
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

// role → token, read from js/palette.js so the test follows the code
const roles = Object.fromEntries([...palette.matchAll(/(\w+): "(--[\w-]+)"/g)].map((m) => [m[1], m[2]]));
const QUANTITIES = ["signal", "probe", "integrand", "running", "exact", "above", "below", "onAxis"];

test("the palette module names a token for each plotted quantity", () => {
  for (const q of QUANTITIES) assert.ok(roles[q], `${q} has a token`);
  assert.equal(new Set(QUANTITIES.map((q) => roles[q])).size, 8, "one token per quantity");
});

test("there are two schemes, and they define the same tokens", () => {
  const all = schemes();
  assert.deepEqual(Object.keys(all), ["light", "dark"]);
  assert.deepEqual(Object.keys(all.light), Object.keys(all.dark));
  for (const token of Object.values(roles)) assert.ok(all.light[token], `${token} is defined`);
});

for (const [name, vars] of Object.entries(schemes())) {
  for (const ground of ["--page", "--plate"]) {
    test(`plot colours are readable in the ${name} scheme, on ${ground}`, () => {
      for (const q of [...QUANTITIES, "ink3"]) {
        const c = contrast(vars[roles[q]], vars[ground]);
        assert.ok(c >= 3, `${q} (${roles[q]} ${vars[roles[q]]}) on ${ground} (${vars[ground]}) is ${c.toFixed(2)}:1`);
      }
      // text: ink and its two greys, and the quantities whose live values are written in their colour
      for (const token of ["--ink", "--ink-2", "--dim", "--probe", "--integrand", "--running", "--exact"]) {
        const c = contrast(vars[token], vars[ground]);
        assert.ok(c >= 4.5, `${token} as text on ${ground} is ${c.toFixed(2)}:1`);
      }
    });
  }
}

test("the measured contrasts are the spec's", () => {
  const { light, dark } = schemes();
  const want = { "--ink": [18.88, 16.31, 18.76], "--ink-2": [7, 7.68, 8.83], "--dim": [4.61, 5.02, 5.77], "--ink-3": [3.45, 4.37, 5.03], "--probe": [5.51, 7.1, 8.17], "--integrand": [7.93, 5.59, 6.43], "--running": [4.73, 11.36, 13.06], "--exact": [10.39, 7.44, 8.55], "--above": [10.23, 5.24, 6.02], "--below": [4.69, 9.96, 11.46], "--on-axis": [4.94, 6.67, 7.67] };
  for (const [token, [l, page, plate]] of Object.entries(want)) {
    for (const [got, exp] of [[contrast(light[token], light["--page"]), l], [contrast(dark[token], dark["--page"]), page], [contrast(dark[token], dark["--plate"]), plate]]) assert.ok(Math.abs(got - exp) < 0.02, `${token}: ${got.toFixed(2)}, not ${exp}`);
  }
});

test("only css/tokens.css holds colours", () => {
  const bare = style.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual(bare.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/gi) ?? [], []);
});

// ── the saved choice ── (js/theme.js, run against a small stand-in for the page)
function head({ saved, old, system = "light" }) {
  const box = new Map(), attrs = {}, listen = {};
  if (saved !== undefined) box.set("design.settings", typeof saved === "string" ? saved : JSON.stringify(saved));
  if (old) box.set("laplaceanalyser.theme", old);
  const mq = { matches: system === "dark", addEventListener: (_, fn) => { listen.system = fn; } };
  const win = {
    document: { documentElement: { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } } },
    matchMedia: () => mq, localStorage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) },
    addEventListener: (type, fn) => { listen[type] = fn; }, JSON, Array,
  };
  win.window = win;
  vm.runInNewContext(read("js/theme.js"), win);
  return { win, box, scheme: () => attrs["data-scheme"], setSystem: (s) => { mq.matches = s === "dark"; listen.system(); }, saved: () => JSON.parse(box.get("design.settings") ?? "null") };
}
test("with nothing chosen the page follows the system, live", () => {
  for (const saved of [undefined, {}, { theme: "auto", accent: "c3" }, "{not json", "[1]", { theme: 7 }]) {
    const h = head({ saved, system: "dark" });
    assert.equal(h.scheme(), "dark");
    h.setSystem("light");
    assert.equal(h.scheme(), "light");
  }
});
test("a theme saved by an older site is light or dark by what it looked like", () => {
  const of = (theme, system) => head({ saved: { theme }, system }).scheme();
  for (const t of ["light", "ink", "sepia", "solar-light", "rose"]) assert.equal(of(t, "dark"), "light", t);
  for (const t of ["dark", "void", "console", "amber", "arctic", "ocean", "forest", "retro", "solar-dark", "synthwave"]) assert.equal(of(t, "light"), "dark", t);
  assert.equal(head({ old: "light", system: "dark" }).scheme(), "light", "this site's own older key");
});
test("the switch writes only the theme, and stops following the system", () => {
  const rest = { accent: "c3", corners: "round", motion: "off", sky: { stars: 3 }, later: [1, 2] };
  const h = head({ saved: { ...rest, theme: "ocean" } });
  h.win.Scheme.set("light");
  assert.deepEqual(h.saved(), { ...rest, theme: "light" });
  h.setSystem("dark");
  assert.equal(h.scheme(), "light");
  const broken = head({ saved: "{not json" });
  broken.win.Scheme.set("dark");
  assert.deepEqual(broken.saved(), { theme: "dark" });
});
