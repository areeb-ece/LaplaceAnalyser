// The s-plane, raised: height is |F(s)|, hue is its phase. Poles are chimneys, cut off at
// the height limit so they don't flatten everything else.
//
// Three.js draws the sheet into a canvas of its own, which paintRaised() then copies into
// the figure and writes on, so a saved picture of it is the same drawing at another size.
// The mesh is a fixed grid. Its height and colour are worked out on the GPU from the
// poles, zeros and gain, so a new equation only changes a few uniforms and nothing is
// rebuilt: log|F| = log|K| + Σ log|s − z| − Σ log|s − p|, and likewise for the phase.
// A transform with delays, Σ e^(−sT) N_T(s) / D(s), has no finite list of zeros: then the
// numerators' coefficients are uniforms too, and the sum is worked out at each point.
import { evalTransformAt } from "../lib/analyse.js";
import { onPole } from "../lib/reading.js";
import { stepFor, ticks, tickText, segment, diamond, probeMark } from "../draw.js";

const N = 320;        // grid cells along each side
const HEIGHT = 0.95;  // world height of the limit (the plane is the square [-1, 1]²)
const MAX = 12;       // poles, and zeros, the shader has room for
const GROUPS = 6;     // delayed pieces the shader has room for (the engine's limit)
const COEFS = 20;     // coefficients per piece's numerator (degree ≤ 16), five vec4s
const RIM = 0.45;     // how far past the limit (in ln|F|) the flat rim of a cut chimney reaches
const DECADES = 3;    // what the log scale spans below the limit
const SAMPLE_T = 6;   // seconds of e^(st) drawn in each wave
/** Where it is seen from: az and pol turn it, zoom 1 fills the frame's width. */
export const HOME = { az: 0.62, pol: 0.91, zoom: 1 };

const COMMON = `
uniform vec3 uWin; uniform vec3 uPoles[${MAX}]; uniform vec3 uZeros[${MAX}]; uniform int uNp; uniform int uNz;
uniform float uLogK; uniform float uTop; uniform float uFloor; uniform float uLogMode; uniform float uH;
uniform int uNg; uniform float uGT[${GROUPS}]; uniform float uGD[${GROUPS}]; uniform vec4 uGC[${(GROUPS * COEFS) / 4}];
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
// Σ_g e^(−sT_g) N_g(s), scaled: returns the sum divided by e^big, and big, so that neither
// e^(−σT) nor a high power of s can overflow.
vec2 delayedSum(vec2 s, out float big) {
  vec2 val[${GROUPS}]; float lg[${GROUPS}];
  big = -1e30;
  for (int g = 0; g < ${GROUPS}; g++) {
    if (g >= uNg) break;
    vec2 p = vec2(0.0);
    for (int k = ${COEFS - 1}; k >= 0; k--) {
      if (float(k) > uGD[g]) continue;
      int i = g * ${COEFS} + k;
      p = cmul(p, s) + vec2(uGC[i / 4][i - (i / 4) * 4], 0.0);
    }
    float ang = -s.y * uGT[g], m = length(p);
    val[g] = m > 0.0 ? cmul(p / m, vec2(cos(ang), sin(ang))) : vec2(0.0);
    lg[g] = log(max(m, 1e-30)) - s.x * uGT[g];
    big = max(big, lg[g]);
  }
  vec2 sum = vec2(0.0);
  for (int g = 0; g < ${GROUPS}; g++) { if (g >= uNg) break; sum += val[g] * exp(lg[g] - big); }
  return sum;
}
// with delays, nudge off the grid by a hair: a pole that the pieces cancel is 0/0 exactly on it
vec2 off(vec2 s) { return uNg > 0 ? s + uWin.z * vec2(1.3e-4, 0.7e-4) : s; }
float logMag(vec2 s) {
  s = off(s);
  float l = uLogK;
  if (uNg > 0) { float big; vec2 v = delayedSum(s, big); l = big + log(max(length(v), 1e-30)); }
  for (int i = 0; i < ${MAX}; i++) { if (i >= uNz) break; vec2 d = s - uZeros[i].xy; l += uZeros[i].z * 0.5 * log(max(dot(d, d), 1e-30)); }
  for (int i = 0; i < ${MAX}; i++) { if (i >= uNp) break; vec2 d = s - uPoles[i].xy; l -= uPoles[i].z * 0.5 * log(max(dot(d, d), 1e-30)); }
  return l;
}
float lift(float lm) {
  if (uLogMode > 0.5) return uH * clamp((lm - uFloor) / (uTop - uFloor), 0.0, 1.0);
  return uH * min(exp(min(lm - uTop, 0.0)), 1.0);
}`;
const VERT = `${COMMON}
varying vec2 vS;
void main() {
  vec2 s = uWin.xy + uWin.z * position.xy;
  vS = s;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, lift(logMag(s)), -position.y, 1.0);
}`;
// The colour is the phase and nothing else: no light falls on the sheet, which would read
// as a change of phase. Every quarter turn has a contour: heavy at 0, thin at ±π/2,
// broken at π. Along a contour log|F| always runs one way, so that is what breaks it.
const FRAG = `${COMMON}
uniform float uSignK; uniform float uStep; uniform vec3 uLine; uniform sampler2D uPhase; uniform float uPx;
varying vec2 vS;
float phase(vec2 s) {
  s = off(s);
  float a = uSignK < 0.0 ? 3.14159265 : 0.0;
  if (uNg > 0) { float big; vec2 v = delayedSum(s, big); a = atan(v.y, v.x); }
  for (int i = 0; i < ${MAX}; i++) { if (i >= uNz) break; vec2 d = s - uZeros[i].xy; a += uZeros[i].z * atan(d.y, d.x); }
  for (int i = 0; i < ${MAX}; i++) { if (i >= uNp) break; vec2 d = s - uPoles[i].xy; a -= uPoles[i].z * atan(d.y, d.x); }
  return a;
}
float line(float d, float px) { return 1.0 - smoothstep(0.0, 1.0, abs(d) / max(fwidth(d), 1e-6) - px * uPx * 0.5); }
void main() {
  float lm = logMag(vS);
  if (lm - uTop > ${RIM.toFixed(2)}) discard;                       // inside a cut chimney: open, like a tube
  float a = phase(vS);
  vec2 v = vec2(cos(a), sin(a));
  vec3 col = texture2D(uPhase, vec2(a / 6.2831853, 0.5)).rgb;
  vec2 g = vS / uStep, e = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-6));
  col = mix(col, uLine, 0.32 * (1.0 - min(min(e.x, e.y) / uPx, 1.0)));
  // where the phase turns faster than the lines are wide, they would run together
  float clear = 1.0 - smoothstep(0.3, 0.7, max(fwidth(v.x), fwidth(v.y)));
  float on = v.x > 0.0 ? line(v.y, 2.1) : line(v.y, 1.2) * step(0.45, fract(lm * 2.2));
  on = max(on, 0.8 * line(v.x, 0.7));
  gl_FragColor = vec4(mix(col, uLine, on * clear), 1.0);
}`;

// A piece's numerator over the common denominator of all the pieces: N_T(s) / lead_T
// times every pole's factor that the piece itself doesn't have. Real, ascending.
function liftOnto(g, all) {
  let p = g.num.map((x) => x / g.lead);
  const mul = (a, b) => { const o = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };
  for (const q of all) {
    if (q.s.im < 0) continue;
    const own = g.poles.find((o) => Math.abs(o.s.re - q.s.re) + Math.abs(o.s.im - q.s.im) <= 1e-9 * (1 + Math.hypot(q.s.re, q.s.im)))?.mult ?? 0;
    const factor = q.s.im === 0 ? [-q.s.re, 1] : [q.s.re ** 2 + q.s.im ** 2, -2 * q.s.re, 1];
    for (let k = own; k < q.mult; k++) p = mul(p, factor);
  }
  return p;
}


const logGain = (model) => Math.log(Math.abs(model.num[model.num.length - 1] / model.lead));
function logMagAt(model, s) {
  if (model.delayed) { const F = evalTransformAt(model, s); return Math.log(Math.max(Math.hypot(F.re, F.im), 1e-300)); }
  let l = logGain(model);
  for (const z of model.zeros) l += z.mult * 0.5 * Math.log(Math.max((s.re - z.s.re) ** 2 + (s.im - z.s.im) ** 2, 1e-30));
  for (const p of model.poles) l -= p.mult * 0.5 * Math.log(Math.max((s.re - p.s.re) ** 2 + (s.im - p.s.im) ** 2, 1e-30));
  return l;
}

// The square of the plane that is raised: as much as the flat one shows.
const windowOf = (win) => ({ cx: win.cx, cy: win.cy, half: Math.max(win.half, win.wide) });
// A height that only the chimneys exceed: a little above what 9 tenths of the window stays
// under, moved by the height limit.
const levels = new WeakMap();
function topOf(model, w, clamp) {
  const key = `${w.cx}|${w.cy}|${w.half}`, known = levels.get(model);
  if (known?.key === key) return known.ref + (clamp - 0.5) * 2 * Math.LN10;
  const vals = [];
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) vals.push(logMagAt(model, { re: w.cx + w.half * ((i + 0.5) / 12 - 1), im: w.cy + w.half * ((j + 0.5) / 12 - 1) }));
  vals.sort((a, b) => a - b);
  levels.set(model, { key, ref: vals[518] + Math.log(2.2) });
  return topOf(model, w, clamp);
}

// ── Three.js, loaded when the plane is first raised ──
let T = null, R = null, loading = null;
/** status: "idle", "waiting", "ready" or "failed" (no WebGL). again is called when a lost picture can be drawn again. */
export const surface = { status: "idle", again: null };
/** Load what the raised plane needs. Resolves to whether this browser can draw it. */
export function loadSurface() {
  return (loading ??= (async () => {
    surface.status = "waiting";
    try {
      T = await import("../../vendor/three/three.module.min.js");
      make();
      surface.status = "ready";
    } catch (e) { R = null; surface.status = "failed"; }
    return surface.status === "ready";
  })());
}
function make() {
  const canvas = document.createElement("canvas"), renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0, 0);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, 0.05, 60);
  const flat = new Float32Array((N + 1) * (N + 1) * 3), index = new Uint32Array(N * N * 6);
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++) { flat[k++] = (2 * i) / N - 1; flat[k++] = (2 * j) / N - 1; flat[k++] = 0; }
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    index[k++] = a; index[k++] = b; index[k++] = c; index[k++] = b; index[k++] = d; index[k++] = c;
  }
  const geo = new T.BufferGeometry(), v3 = (n) => ({ value: Array.from({ length: n }, () => new T.Vector3()) });
  geo.setAttribute("position", new T.BufferAttribute(flat, 3));
  geo.setIndex(new T.BufferAttribute(index, 1));
  const table = new T.DataTexture(new Uint8Array(360 * 4), 360, 1);
  table.wrapS = T.RepeatWrapping;
  table.minFilter = table.magFilter = T.LinearFilter;
  const uniforms = {
    uWin: { value: new T.Vector3() }, uNp: { value: 0 }, uNz: { value: 0 }, uPoles: v3(MAX), uZeros: v3(MAX),
    uNg: { value: 0 }, uGT: { value: new Array(GROUPS).fill(0) }, uGD: { value: new Array(GROUPS).fill(0) }, uGC: { value: Array.from({ length: (GROUPS * COEFS) / 4 }, () => new T.Vector4()) },
    uLogK: { value: 0 }, uSignK: { value: 1 }, uTop: { value: 0 }, uFloor: { value: -1 }, uLogMode: { value: 0 }, uH: { value: HEIGHT },
    uStep: { value: 1 }, uLine: { value: new T.Vector3() }, uPhase: { value: table }, uPx: { value: 1 },
  };
  const mesh = new T.Mesh(geo, new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: T.DoubleSide }));
  mesh.frustumCulled = false; // its real shape is made in the shader
  const waves = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ transparent: true, opacity: 0.85 }));
  scene.add(mesh, waves);
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => surface.again?.());
  R = { canvas, renderer, scene, camera, uniforms, table, waves, model: null };
}

// What a new model changes.
function setModel(model) {
  if (R.model === model) return;
  R.model = model;
  // with delays: every pole of every piece over one common denominator, and each piece's
  // numerator lifted onto it, N_T · D / D_T
  const u = R.uniforms, poles = model.delayed ? model.allPoles : model.poles;
  poles.slice(0, MAX).forEach((p, i) => u.uPoles.value[i].set(p.s.re, p.s.im, p.mult));
  model.zeros.slice(0, MAX).forEach((z, i) => u.uZeros.value[i].set(z.s.re, z.s.im, z.mult));
  u.uNp.value = Math.min(MAX, poles.length);
  u.uNz.value = Math.min(MAX, model.zeros.length);
  u.uNg.value = model.delayed ? Math.min(GROUPS, model.groups.length) : 0;
  if (model.delayed) model.groups.slice(0, GROUPS).forEach((g, gi) => {
    const lifted = liftOnto(g, model.allPoles);
    u.uGT.value[gi] = g.T;
    u.uGD.value[gi] = Math.min(COEFS, lifted.length) - 1;
    for (let k = 0; k < COEFS; k++) { const i = gi * COEFS + k; u.uGC.value[i >> 2].setComponent(i & 3, lifted[k] ?? 0); }
  });
  u.uLogK.value = model.delayed ? 0 : logGain(model);
  u.uSignK.value = !model.delayed && model.num[model.num.length - 1] / model.lead < 0 ? -1 : 1;
}

/**
 * The raised plane seen in a w × h picture: where things are, both ways. Returns
 * { at(s, y) → [x, y], height(s), world(s, y), toS(v), win, step }.
 */
function viewOf(state, w, h) {
  const { model, opts, cam } = state, win = windowOf(state.win), top = topOf(model, win, opts.clamp), rise = HEIGHT * (state.rise ?? 1);
  const lift = (lm) => rise * (opts.log ? Math.min(1, Math.max(0, (lm - (top - DECADES * Math.LN10)) / (DECADES * Math.LN10))) : Math.min(1, Math.exp(Math.min(lm - top, 0))));
  const height = (s) => lift(logMagAt(model, s)), world = (s, y = height(s)) => new T.Vector3((s.re - win.cx) / win.half, y, -(s.im - win.cy) / win.half);
  const c = R.camera, dir = new T.Vector3(Math.sin(cam.pol) * Math.sin(cam.az), Math.cos(cam.pol), Math.sin(cam.pol) * Math.cos(cam.az));
  c.aspect = w / h;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => [new T.Vector3(x, 0, z), new T.Vector3(x * 0.6, HEIGHT, z * 0.6)]);
  const place = (d, low = 0) => {
    c.position.copy(dir).multiplyScalar(d); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    c.updateProjectionMatrix(); c.projectionMatrix.elements[9] += low; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    let x = 0, y0 = Infinity, y1 = -Infinity;
    for (const v of corners) { const p = v.clone().project(c); x = Math.max(x, Math.abs(p.x)); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    return { x, y0, y1 };
  };
  // as near as the frame allows, with room under it for the numbers; the distance belongs
  // to the corner view, so that turning the sheet doesn't make it swell
  let near = 1.6, far = 40;
  const az = cam.az, room = 1 - 44 / h;
  dir.set(Math.sin(HOME.pol) * Math.sin(HOME.az), Math.cos(HOME.pol), Math.sin(HOME.pol) * Math.cos(HOME.az));
  for (let i = 0; i < 24; i++) { const d = (near + far) / 2, q = place(d); if (q.x < 1 - 24 / w && q.y1 - q.y0 < 2 * room) far = d; else near = d; }
  dir.set(Math.sin(cam.pol) * Math.sin(az), Math.cos(cam.pol), Math.sin(cam.pol) * Math.cos(az));
  const q = place(far / cam.zoom);
  place(far / cam.zoom, (q.y0 + q.y1) / 2 - 20 / h);
  const at = (v) => { const p = v.clone().project(c); return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h]; };
  return { at, height, world, win, top, rise, step: stepFor(2 * win.half, 7, 1), lift };
}

// At each grid point, what e^(st) looks like there: a small frame lying on the sheet with
// Re e^(st) for t from 0 to 6, scaled to fit. Growth to the right of the imaginary axis,
// decay to the left, faster wiggles further from the real axis.
function wavesOf(view) {
  const { win, step, height, world, rise } = view, pts = [], w = (0.52 * step) / win.half, hgt = w * 0.3, M = 48;
  for (const re of ticks(win.cx - win.half, win.cx + win.half, step)) for (const im of ticks(win.cy - win.half, win.cy + win.half, step)) {
    const s = { re, im }, y = height(s);
    if (y > rise * 0.45) continue; // on the side of a chimney it would be buried
    const c = world(s, y + 0.012);
    if (Math.abs(c.x) > 1 - w / 2 || Math.abs(c.z) > 1 - hgt) continue;
    const P = (fx, fy) => new T.Vector3(c.x + (fx - 0.5) * w, c.y, c.z - fy * hgt);
    for (const [a, b] of [[[0, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [0, 1]], [[0, 1], [0, -1]]]) pts.push(P(...a), P(...b));
    const peak = Math.max(1, Math.exp(re * SAMPLE_T));
    let prev = null;
    for (let k = 0; k <= M; k++) {
      const t = (SAMPLE_T * k) / M, p = P(k / M, (0.86 * Math.exp(re * t) * Math.cos(im * t)) / peak);
      if (prev) pts.push(prev, p);
      prev = p;
    }
  }
  return pts;
}

// The chimney round a pole, in outline: its rim, and its two sides as they are seen.
function chimney(ctx, state, view, pole, color) {
  const { model, opts } = state, { at, world, win, top, rise } = view, left = [], right = [];
  let rim = null;
  for (let k = 0; k <= 12; k++) {
    const q = 0.3 + (0.7 * k) / 12, level = opts.log ? top - DECADES * Math.LN10 * (1 - q) : top + Math.log(q), ringPts = [];
    for (let i = 0; i < 40; i++) {
      const a = (i * Math.PI) / 20, far = win.half * 0.6, p = (r) => ({ re: pole.re + r * Math.cos(a), im: pole.im + r * Math.sin(a) });
      // the first place outwards where the sheet is down to this level
      let lo = 0, hi = far * 1e-4;
      while (hi < far && logMagAt(model, p(hi)) > level) { lo = hi; hi *= 1.4; }
      if (hi >= far) { ringPts.length = 0; break; }
      for (let j = 0; j < 14; j++) { const mid = (lo + hi) / 2; if (logMagAt(model, p(mid)) > level) lo = mid; else hi = mid; }
      const s = p(hi);
      if (Math.abs(s.re - win.cx) > win.half || Math.abs(s.im - win.cy) > win.half) { ringPts.length = 0; break; }
      ringPts.push(at(world(s, rise * q)));
    }
    if (!ringPts.length) { left.length = right.length = 0; continue; }
    left.push(ringPts.reduce((a, b) => (b[0] < a[0] ? b : a)));
    right.push(ringPts.reduce((a, b) => (b[0] > a[0] ? b : a)));
    rim = ringPts;
  }
  if (!rim) return;
  ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineJoin = "round";
  for (const run of [left, right, [...rim, rim[0]]]) { ctx.beginPath(); run.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
}

/** o: pick, held, small (a smaller key). cache.at is where s can be taken hold of. */
export function paintRaised(g, state, o, cache) {
  const { ctx, w, h, pal } = g, { model, probe, opts } = state;
  cache.at = null;
  if (surface.status !== "ready") { g.text(surface.status === "failed" ? "" : "Drawing the plane…", w / 2, h / 2, { align: "center", color: pal.ink2, halo: false }); return; }
  setModel(model);
  const view = viewOf(state, w, h), { at, world, win, step } = view, u = R.uniforms, px = ctx.getTransform().a || 1;
  u.uWin.value.set(win.cx, win.cy, win.half);
  u.uTop.value = view.top;
  u.uFloor.value = view.top - DECADES * Math.LN10;
  u.uLogMode.value = opts.log ? 1 : 0;
  u.uH.value = view.rise;
  u.uStep.value = step;
  u.uPx.value = px;
  u.uLine.value.set(...pal.rgb[pal.light ? "ink" : "plate"]);
  const key = `${pal.key}|${pal.stale}`;
  if (R.key !== key) { R.key = key; pal.phase.forEach((c, i) => R.table.image.data.set([...c, 255], i * 4)); R.table.needsUpdate = true; }
  R.waves.visible = opts.samples;
  if (opts.samples) { R.waves.geometry.dispose(); R.waves.geometry = new T.BufferGeometry().setFromPoints(wavesOf(view)); R.waves.material.color.setRGB(...pal.rgb[pal.light ? "ink" : "plate"], T.SRGBColorSpace); }
  const scale = Math.min(px, 4096 / Math.max(w, h)), W = Math.round(w * scale), H = Math.round(h * scale);
  if (R.canvas.width !== W || R.canvas.height !== H) R.renderer.setSize(W, H, false);
  R.renderer.render(R.scene, R.camera);
  ctx.drawImage(R.canvas, 0, 0, w, h); // straight after the render, while the frame is still there
  // ── what is written on it ──
  if (o.pick?.p) for (const im of o.pick.p.im ? [o.pick.p.im, -o.pick.p.im] : [0]) chimney(ctx, state, view, { re: o.pick.p.re, im }, pal.ink);
  // numbers along the two edges nearest the eye
  const eye = R.camera.position, zx = eye.z > 0 ? -1 : 1, xz = eye.x > 0 ? 1 : -1, taken = [];
  const edge = (v, im) => {
    const s = im ? { re: win.cx + xz * win.half, im: v } : { re: v, im: win.cy + zx * win.half }, out = im ? { re: win.cx + xz * win.half * 1.1, im: v } : { re: v, im: win.cy + zx * win.half * 1.1 };
    const a = at(world(s, 0)), b = at(world(out, 0)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = a[0] + ((b[0] - a[0]) / L) * 17, y = a[1] + ((b[1] - a[1]) / L) * 17;
    if (x < 8 || x > w - 12 || y < 8 || y > h - 6 || taken.some((q) => Math.hypot(q[0] - x, (q[1] - y) * 1.6) < 26)) return;
    taken.push([x, y]);
    g.math(tickText(v, im).replaceAll("−", "-"), x, y, { align: "center", size: 13 });
  };
  for (const im of [false, true]) for (const v of ticks((im ? win.cy : win.cx) - win.half, (im ? win.cy : win.cx) + win.half, step)) edge(v, im);
  // the point s on the plane, and F(s) on top of it, on a stem
  const inWin = Math.abs(probe.re - win.cx) <= win.half && Math.abs(probe.im - win.cy) <= win.half, F = evalTransformAt(model, probe), pole = onPole(model, probe) || !Number.isFinite(F.re + F.im);
  cache.lost = !inWin;
  if (inWin && o.probe !== false) {
    const foot = at(world(probe, 0)), tip = at(world(probe));
    cache.at = foot;
    cache.tip = tip;
    segment(ctx, ...foot, ...tip, pal.plate, 6);
    segment(ctx, ...foot, ...tip, pal.probe, 3);
    probeMark(g, ...foot);
    g.math("s", foot[0] + 17, foot[1] + 4, { color: pal.probe, size: 18 });
    if (!pole) { diamond(g, ...tip, 8, false); g.math(`${model.cap}(s)`, tip[0] + 15, tip[1] - 3, { color: pal.exact, size: 16 }); }
  }
  if (o.key !== false) phaseKey(g, pole ? null : Math.atan2(F.im, F.re), o.small);
}
// What the colours mean: a dial of phases, with its needle at the phase of F(s) now.
function phaseKey(g, angle, small) {
  const { ctx, w, pal } = g, r = small ? 24 : 30, x = w - r - 34, y = r + 24, line = pal[pal.light ? "ink" : "plate"];
  for (let i = 0; i < 180; i++) {
    const a = (i * Math.PI) / 90, c = pal.phase[i * 2];
    ctx.beginPath(); ctx.arc(x, y, r, -a - 0.025, -a + 0.025);
    ctx.strokeStyle = `rgb(${c.join(" ")})`; ctx.lineWidth = 11; ctx.stroke();
  }
  for (const [q, width, dash] of [[0, 2.6], [1, 1], [2, 1.3, [3, 2]], [3, 1]]) { const c = Math.cos((q * Math.PI) / 2), s = Math.sin((q * Math.PI) / 2); segment(ctx, x + (r - 5.5) * c, y - (r - 5.5) * s, x + (r + 5.5) * c, y - (r + 5.5) * s, line, width, dash); }
  if (angle !== null) {
    segment(ctx, x, y, x + (r - 8) * Math.cos(angle), y - (r - 8) * Math.sin(angle), pal.exact, 2.4);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, 2 * Math.PI); ctx.fillStyle = pal.exact; ctx.fill();
  }
  const o = { size: 13, color: pal.ink };
  g.math("0", x + r + 10, y, o);
  g.math("\\pi/2", x, y - r - 15, { ...o, align: "center" });
  g.math("\\pm\\pi", x - r - 9, y, { ...o, align: "right" });
  g.math("-\\pi/2", x, y + r + 16, { ...o, align: "center" });
}

// ── from the screen back to the plane ──
function ray(state, w, h, x, y) {
  viewOf(state, w, h);
  const c = R.camera, origin = c.position.clone();
  return { origin, dir: new T.Vector3((x / w) * 2 - 1, -(y / h) * 2 + 1, 0.5).unproject(c).sub(origin).normalize() };
}
const back = (state, v) => { const win = windowOf(state.win); return { re: win.cx + v.x * win.half, im: win.cy - v.z * win.half }; };
/** The s under a pixel of the flat ground of the raised plane, or null. */
export function groundAt(state, w, h, x, y) {
  if (surface.status !== "ready") return null;
  const { origin, dir } = ray(state, w, h, x, y), k = -origin.y / dir.y;
  return k > 0 && Number.isFinite(k) ? back(state, origin.addScaledVector(dir, k)) : null;
}
/** Is a point of the sheet on the side of a chimney? */
export const onChimney = (state, s) => { const win = windowOf(state.win); return logMagAt(state.model, s) > topOf(state.model, win, state.opts.clamp) - 0.7; };
/** The s under a pixel of the sheet itself, or null: march along the ray, then close in. */
export function sheetAt(state, w, h, x, y) {
  if (surface.status !== "ready") return null;
  const view = viewOf(state, w, h), { origin, dir } = ray(state, w, h, x, y), far = origin.length() + 3, step = far / 500;
  const below = (k) => { const p = origin.clone().addScaledVector(dir, k); return Math.abs(p.x) <= 1 && Math.abs(p.z) <= 1 && p.y <= view.height(back(state, p)); };
  for (let k = 0; k < far; k += step) {
    if (!below(k + step)) continue;
    let lo = k, hi = k + step;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (below(mid)) hi = mid; else lo = mid; }
    return back(state, origin.clone().addScaledVector(dir, hi));
  }
  return null;
}
