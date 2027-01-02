// Canvas and WebGL can't read CSS variables, so the colours of css/tokens.css are
// resolved here, once per scheme. One role, one token, in every figure.
const ROLES = {
  signal: "--signal",       // f(t), y(t), and the sum of the arrows (which is f)
  probe: "--probe",         // the point s
  integrand: "--integrand", // f(t) e^(−st)
  running: "--running",     // the integral so far: its chain and its total
  exact: "--exact",         // the closed-form F(s)
  above: "--above",         // the arrow of a pole above the real axis
  below: "--below",         // of its conjugate
  onAxis: "--on-axis",      // of a real pole
  ink: "--ink", ink2: "--ink-2", ink3: "--ink-3", dim: "--dim",
  hair: "--hair", hatch: "--hatch", page: "--page", plate: "--plate", wash: "--wash",
};
const QUANTITIES = ["signal", "probe", "integrand", "running", "exact", "above", "below", "onAxis"];

const caches = new Map();
let el = null;

// "rgb(1 2 3)", "rgba(1, 2, 3, .5)" or "color(srgb .1 .2 .3)" → [r, g, b] in 0–1.
function parse(text) {
  const n = (text.match(/-?[\d.]+(e-?\d+)?%?/g) || []).map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : parseFloat(v)));
  return /^color\(/.test(text) ? n.slice(0, 3) : n.slice(0, 3).map((v) => v / 255);
}
const css = (c, a = 1) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)} / ${a})`;

/** OKLCH to sRGB, 0–255 each. */
export function oklch(L, c, h) {
  const a = c * Math.cos(h), b = c * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((x) => { const v = Math.min(1, Math.max(0, x)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
}
/** The colour of each whole degree of phase: lightness and strength held still, hue only. */
const phaseTable = (L, c) => Array.from({ length: 360 }, (_, i) => oklch(L, c, ((i + 20) * Math.PI) / 180));

/**
 * The colours to draw with. scheme is "current" (what the page shows), "light" or "dark".
 * With stale set, the colour is drained out of every quantity: what is drawn belongs to
 * an input that no longer reads.
 */
export function palette(scheme = "current", stale = false) {
  const name = scheme === "current" ? document.documentElement.dataset.scheme : scheme, key = name + (stale ? "-stale" : "");
  if (caches.has(key)) return caches.get(key);
  if (!el) { el = document.createElement("i"); el.className = "swatch"; el.hidden = true; document.body.append(el); }
  el.dataset.scheme = name;
  const cs = getComputedStyle(el), rgb = {};
  for (const [role, token] of Object.entries(ROLES)) {
    el.style.setProperty("color", `var(${token})`);
    rgb[role] = parse(cs.color);
  }
  if (stale) for (const role of QUANTITIES) rgb[role] = rgb.ink2;
  const p = { rgb, scheme: name, stale, light: name === "light", key };
  for (const role of Object.keys(ROLES)) p[role] = css(rgb[role]);
  p.alpha = (role, a) => css(rgb[role], a);
  p.signalWidth = parseFloat(cs.getPropertyValue("--w-signal")) || 2;
  p.text = cs.getPropertyValue("--f-text").trim() || "serif";
  p.phase = phaseTable(parseFloat(cs.getPropertyValue("--phase-l")), stale ? 0 : parseFloat(cs.getPropertyValue("--phase-c")));
  caches.set(key, p);
  return p;
}

/** Calls fn after the scheme changes, or the system's own colours do. */
export function onSchemeChange(fn) {
  const go = () => { caches.clear(); fn(); };
  window.Scheme?.on(go);
  for (const q of ["(forced-colors: active)", "(prefers-contrast: more)"]) matchMedia(q).addEventListener("change", go);
}
