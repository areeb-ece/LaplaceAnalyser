# Laplace Analyser

Differential equations through the Laplace transform, down to the integral behind each value.

**Live:** [areeb-ece.github.io/LaplaceAnalyser](https://areeb-ece.github.io/LaplaceAnalyser/)

## Table of Contents

- [About](#about)
- [Screenshots](#screenshots)
- [Features](#features)
- [Technologies](#technologies)
- [Setup](#setup)
- [Usage](#usage)
- [Project Status](#project-status)
- [Credits](#credits)
- [Author](#author)
- [License](#license)

## About

Laplace Analyser is a static browser tool that visualizes differential equations through the Laplace transform, including the integrand and the integral behind each value, with many examples from real applications. Type a differential equation, a function or a transform. **The working** sets out every step beside the poles and the function in time, and ruled lines join each term to its pole and its curve. **The integral** lets you drag $s$ and watch the integral reach $F(s)$, or not. Either can be saved as a picture, a GIF or a video. I made it while taking EE Mathematics (differential equations and complex analysis) to build a conceptual understanding of the Laplace transform: how and why it works, and why it's useful.

## Screenshots

![The working for y'' + 2y' + 10y = 10, with the pair of poles −1 ± 3i picked: a brace under its term in the solution, and lines from it to the poles, to their two arrows and to its curve in time](docs/images/screenshot.webp)

![The integral for a damped sine, in dark: the s-plane raised to the size of F(s), the integral as a chain of arrows arriving at F(s), the function in time and the integrand](docs/images/integral.webp)

## Features

- Input: a differential equation with starting values, a function `f(t)` or a transform `F(s)`, typeset as it is typed
- The working: the transformed equation, `Y(s)`, its partial fractions and `y(t)`, with the rule used in each step
- Pick a term anywhere, in a step, on a pole, on an arrow or on a curve, and it is marked everywhere, with what its two numbers do
- The integral: drag `s` and every figure follows
  - The s-plane, with the region where the integral converges; flat, or raised to `|F(s)|` and coloured by phase
  - The integral added tip to tail, spiralling in to `F(s)` or never settling, with a verdict and the reason for it
  - The integrand `f(t) e^(-st)`
- One rotating arrow per pole, and their sum
- Time to drag or play, at four speeds
- Laid out for a desk, a tablet and a phone; light and dark
- Eighty examples from circuits, control, mechanics, medicine, economics and more, plus one for each property of the transform
- Save the working, its figures or one figure as a PNG, a GIF or a video

### Privacy

The page's Content Security Policy includes `connect-src 'none'`: it can't make network requests. There are no analytics. The last input (and the last one that worked, if the last is unfinished), the page you were on and the choices on Save a picture are kept in `localStorage` under `laplaceanalyser.*`. Light or dark is kept under `design.settings`, which my other sites on the same address share. Nothing is kept anywhere else. Saved pictures are made in the page and handed straight to the browser's download.

## Technologies

- JavaScript (ES modules), HTML, CSS. No build step, no framework, no server.
- Runtime libraries, and the typeface, vendored into `vendor/` by `npm run vendor` (versions pinned in `scripts/vendor.js`):
  - Three.js 0.183.0 (the raised plane)
  - KaTeX 0.19.0 (all maths typesetting)
  - CMU Concrete, from Computer Modern Web 6.0.2 (every word)
- `package.json` has no dependencies and there is no lockfile.
- Dev/test tooling:
  - Node's built-in test runner (`node --test`)
  - Playwright 1.56.1 with Chromium, installed on demand with `npm i --no-save` (browser check)
  - CI runs on Node 22 (`.github/workflows/test.yml`)
- Python 3, only to run the local static server (`python3 -m http.server`).

### How it's put together

```text
index.html              the page's empty shell and its security policy
css/tokens.css          every colour, size and font, light and dark
css/style.css           layout at the three widths, using only those tokens
js/theme.js             light or dark, before the first paint
js/app.js               state, the two pages at each width, time, what is remembered
js/store.js             the one shared state; tells every part once per frame what changed
js/problem.js           the kind of problem, the maths box, its keys and the starting values
js/mathfield.js         the maths box: draws lib/field.js's tree, turns keys and clicks into edits
js/views/steps.js       the working: the steps, and picking a term in them
js/lines.js             a long line of maths, set in the width there is
js/rules.js             the brace under a picked term and the ruled lines to its figures
js/reasons.js           The integral's left page: s, the verdict, why, and F(s)
js/figure.js            what every figure on the page has: title line, tools, canvas, labels
js/figures.js           the five figures: titles, tools, pointer, keys
js/views/               how each is drawn: plane, surface (raised), arrows, time, integral, integrand
js/draw.js              shared drawing: plates, axes, arrows, labels that keep clear of curves
js/palette.js           the colours of a scheme, for canvas and WebGL
js/math.js              KaTeX three ways: in the page, over a canvas, painted onto a canvas
js/probe.js             the numerical integral at s, shared by two figures
js/sheets.js            Examples and Help
js/ui.js icons.js       DOM helpers, choices, sheets, the menu, safe storage
js/export/render.js     a saved picture: the working and the figures set on one page and drawn
js/export/picture.js    the page Save a picture; PNG, GIF and video
js/lib/                 the math engine (pure: no DOM, runs in Node)
  complex.js poly.js      complex numbers and polynomials
  roots.js                roots and their multiplicities
  parse.js                text → syntax tree
  field.js                the maths box's tree, every edit to it, and tree ↔ text
  expoly.js               signals as sums of c·t^n·e^(λt), steps, impulses, d/dt and ∫
  operators.js            diff, int and conv, each with the step that names its rule
  rational.js             a typed F(s), keeping its factors
  laplace.js              transform, partial fractions, inverse
  ode.js                  equation → Y(s)
  integrate.js            the Laplace integral, numerically
  terms.js                one term per pole: what can be picked
  reading.js              what a result means, in words: the verdict, why, what a pole's numbers do
  lines.js                where a long line of maths may be broken
  gif.js                  a GIF writer: palette by median cut, frame differences, LZW
  treemap.js              fitting rectangles into a rectangle (not used by the page at present)
  tex.js                  results as TeX and as plain text
  analyse.js              the one entry point: input → model, or a refusal
  presets.js              the examples
vendor/                 Three.js, KaTeX and CMU Concrete, pinned (npm run vendor)
assets/                 the icon
tests/                  *.test.js (node --test), browser-check.js, serve.js
```

#### State

One store holds the input, the model derived from it, the point $s$, the time, the picked term, the page and the part of the s-plane on show. A change marks its key, and one `requestAnimationFrame` callback then tells every part of the page which keys changed. That is why dragging $s$ in one figure repaints the others in the same frame.

#### The maths

Every supported signal is an **exponential polynomial**,

$$f(t) = \sum_k c_k\, t^{n_k} e^{\lambda_k t}, \qquad c_k, \lambda_k \in \mathbb{C},$$

with sines and cosines written as pairs of complex exponentials. Such sums are closed under addition and multiplication, so products like $t\,e^{-2t}\cos 3t$ reduce to this form exactly, without a computer algebra system.

1. **Parse** the text into a syntax tree.
2. **Reduce** it to terms $c\,t^n e^{\lambda t}$ (a function), to a ratio of factored polynomials (a transform), or to coefficients and a forcing function (an equation).
3. **Transform**: $\mathcal{L}\{t^n e^{\lambda t}\} = n!/(s-\lambda)^{n+1}$, so the poles of a typed function are known exactly.
4. **Equations**: with $P(s) = \sum_k a_k s^k$,
   $$Y(s) = \frac{G(s) + I(s)}{P(s)}, \qquad I(s) = \sum_{k=1}^{n} a_k \sum_{j=0}^{k-1} s^{\,k-1-j}\, y^{(j)}(0).$$
5. **Roots** by Aberth's method. Roots that coincide are merged only if the polynomial really has a repeated root there, then polished as a simple root of a derivative. The denominator is kept as its roots and never multiplied out again, so a resonant forcing pole merges exactly with a characteristic root.
6. **Partial fractions**, repeated poles included, by expanding numerator and denominator about each pole and dividing the power series.
7. **Invert**: $A/(s-p)^j \mapsto A\,t^{\,j-1}e^{pt}/(j-1)!$, and the polynomial part (found by long division) $\sum_k d_k s^k \mapsto \sum_k d_k\,\delta^{(k)}(t)$.
8. **Check**: the polynomial part and the partial fractions must add back up to the fraction they came from, or the input is refused as too ill-conditioned to show.
9. **Delays**: all of the above is done for each piece $e^{-sT}F_T(s)$ separately, and the inverse of each piece is switched on at $T$.

The integral figure never uses the closed form. It integrates $f(t)e^{-st}$ by Simpson's rule, so its agreement with $F(s)$ is a real check. Impulses are the one part added by their definition, $\int \delta^{(k)}(t - T)\,e^{-st}\,dt = e^{-sT}s^k$, not numerically. A step in which a piece switches on is split there, so the rule is never applied across a jump.

#### Marks

As the engine writes a step it notes which pole each part came from, by wrapping it in KaTeX's `\htmlClass`. That is what lets a term be picked. With the wrappers taken out the two strings are identical, and the page's `trust` function lets KaTeX accept that one command and no other.

#### One drawing function per figure

Each figure is drawn by one function, `paint(g, state, options, cache)`, where `g` holds a canvas context, a size, a palette and a place to put labels. On the page that place is a layer of KaTeX elements over the canvas; for a saved picture the labels are collected and then painted onto the canvas glyph by glyph, read back from KaTeX's own layout, so a picture has exactly the typesetting the page shows. Axis numbers are drawn in KaTeX's faces. The same function serves either scheme, any size, and every frame of an animation.

#### The raised plane

The mesh is a fixed 320 × 320 grid. The vertex shader computes each height from the poles, zeros and gain,

$$\log\lvert F(s)\rvert = \log\lvert K\rvert + \sum_i \log\lvert s - z_i\rvert - \sum_k \log\lvert s - p_k\rvert,$$

and the fragment shader computes the phase the same way. A new equation changes a few uniforms and nothing is rebuilt, and a frame is drawn only when something changed.

#### Colours

Everything is ink on paper except the quantities, which keep one colour and one shape in every figure, in words and in pictures (`css/tokens.css`, `js/palette.js`):

| Quantity | Light | Dark | Shape |
| --- | --- | --- | --- |
| $f(t)$, $y(t)$ | `#111111` | `#f2f2f2` | solid line |
| The point $s$ | `#c62f0c` | `#ff7a55` | ring with a dot |
| The integrand | `#005c50` | `#12a08c` | arrow, open curve |
| The running integral | `#a66400` | `#ffc247` | chain of arrows |
| The closed form $F(s)$ | `#64148c` | `#c98cf5` | diamond |
| Arrow, pole above the axis | `#12379c` | `#4f83ff` | solid head |
| Arrow, pole below the axis | `#1f74d1` | `#8cc4ff` | hollow head |
| Arrow, pole on the axis | `#757062` | `#a39c88` | double shaft |

The raised plane is the one exception: its hue is the phase, with contour lines as the second cue. `tests/themes.test.js` checks the contrast of each in both schemes.

Light or dark is the one setting shared with my other sites: `js/theme.js` reads the theme chosen on any of them and writes only that field back. Until a choice is made the page follows the system.

#### Vendored libraries

| Library | Version | Used for |
| --- | --- | --- |
| Three.js | 0.183.0 | The raised plane (core module only), loaded the first time it is raised |
| KaTeX | 0.19.0 | Typesetting all maths: the working, figure labels, saved pictures |
| Computer Modern Web | 6.0.2 | CMU Concrete, for every word |

`npm run vendor` copies them from npm into `vendor/`. `package.json` itself has no dependencies.

## Setup

### Prerequisites

- Python 3, to serve the folder locally
- A browser with ES module support. The page does not load from `file://`, so serve the folder rather than opening `index.html` directly.
- Node 22 and npm, only for the `npm` scripts, the tests and CI
- Chromium via Playwright, only for the browser check (installed below)
- WebGL in the browser, for the raised plane only

### Run locally

There is nothing to build.

```bash
git clone https://github.com/areeb-ece/LaplaceAnalyser.git
cd LaplaceAnalyser
npm run serve
```

Then open <http://localhost:8080>. `npm run serve` runs `python3 -m http.server 8080`.

To see it at the address GitHub Pages serves it from, `/LaplaceAnalyser/`:

```bash
node tests/serve.js
```

The live site is at [areeb-ece.github.io/LaplaceAnalyser](https://areeb-ece.github.io/LaplaceAnalyser/).

### Deploying

Turn on GitHub Pages for the repository (Settings → Pages → deploy from the `main` branch, root folder). It is served at `/LaplaceAnalyser/`, next to the portfolio. There is nothing to build: the files in the repository are the site.

The portfolio reserves the path (`laplaceanalyser` in `reservedSlugs` in its `site.config.yaml`) so no page of its own can take it, and describes the tool at [`/tools/laplaceanalyser-notes/`](https://areeb-ece.github.io/tools/laplaceanalyser-notes/).

### Tests

```bash
npm test
```

What needs no browser: 21 transform pairs, 10 inverse transforms and 14 differential equations against their textbook answers to $10^{-6}$, repeated and resonant poles, every refusal, every example, the numerical integral against $F(s)$ to 1%, that marking a step changes nothing in it and that the terms add up to the signal, that breaking a line loses nothing, that the sentence and the verdict always agree, the colours' contrast in both schemes, and the GIF writer (read back by an independent decoder).

```bash
npm i --no-save playwright@1.56.1
npx playwright install --with-deps chromium
npm run test:browser
```

The whole site in Chromium, in parts that run a few at a time: every example on both pages at four widths from 320 to 1440 px, with no script error, no security policy violation, no request leaving the site and nothing wider than the screen; $s$ drives every figure in the same frame; a term picked in one place is picked in all; what was typed survives a reload; a PNG, a GIF and a video save with the size and options asked for; storage and WebGL can be missing. Screenshots go to `test-results/screenshots/`. To run only some parts, name them:

```bash
npm run test:browser -- input phone
```

CI (`.github/workflows/test.yml`) runs both on every push.

## Usage

### Input

| Mode | Takes | Example |
| --- | --- | --- |
| Equation | A linear differential equation in `y` with number coefficients, up to order 8, and its starting values | `y'' + 2y' + 5y = e^(-t) cos(2t)` |
| Function f(t) | Sums and products of numbers, powers of `t`, exponentials, sines and cosines; steps and impulses at any time; and the operators `diff`, `int`, `conv` | `t^2 e^(-2t) + sin(3t)`, `u(t - 1) - u(t - 2)`, `conv(e^(-t), sin(t))` |
| Transform F(s) | Ratios of polynomials in `s`, each times a delay factor `e^(-Ts)` if wanted | `(s + 3)/((s + 1)(s^2 + 4))`, `e^(-2s)/(s + 1)` |

**Examples** has 80 starting points in twelve groups, each with a line on what it models: eleven fields, and one example for each property of the transform:

| Field | Among the examples |
| --- | --- |
| Signals | step, ramp, exponentials, damped sinusoid, beats, a square wave's first harmonics, a plucked string, the unit impulse and its derivative |
| Electric circuits | RC and RL switched on, RC with a sine source and with a one-second pulse, LC, series RLC under-, over- and critically damped, an RC high-pass's impulse response |
| Filters and communications | low-pass and band-pass filters, Butterworth of order 3 and 4, an AM signal, a phase-locked loop |
| Control systems | proportional and PI control, a DC motor, a double integrator, an inverted pendulum falling and held, a lead compensator, a process with dead time |
| Mechanics and structures | mass on a spring, a hammer blow, resonance and near-resonance, a seismometer, coupled masses, a car suspension, a loaded beam |
| Heat and fluids | cooling, a lagging thermometer, tanks in series, a ball with air drag, river flow after a storm |
| Chemistry and medicine | a decay chain, drug levels after an injection, a bolus and a tablet, blood sugar, a nerve cell |
| Physics | radioactive decay, a kicked oscillator, a driven damped oscillator |
| Probability and queues | exponential and Erlang waiting times, two stages at different rates |
| Economics | present value of a growing income, a business cycle |
| Aerospace | aircraft pitch (short period and phugoid), roll rate |
| Properties of the transform | linearity, exponential scaling, multiplication by $t$, time delay (a rectangular pulse, and $e^{-2s}$ in a transform), the derivative of a step and of a cosine, the integral of a step, convolution, partial fractions by equating coefficients |

### Typing maths

The boxes typeset what you type as you type it, the way Desmos does:

| Key | Does |
| --- | --- |
| `/` | Starts a fraction. What stands just before it goes on top; select more first to put all of it there. |
| `^` | Starts a power. Everything typed next is raised, until you step out. |
| `Space`, `→` | Steps out of a power or a fraction. `↑` and `↓` go between the top and the bottom of a fraction. |
| `(` | Brings its closing bracket with it, in grey until you type it. Brackets grow with what they hold. |
| `Backspace` | At the start of a fraction or a power, takes it apart again. |
| `Ctrl+Z`, `Ctrl+Shift+Z` | Undo and redo. |

The keys under the box type the same things, for phones and for finding them. A line typed the old way, with its usual spaces, still comes out right: `e^(-t) sin(3t)`, `t^2 e^(-2t) + 1` and `(s + 3)/((s + 1)(s^2 + 4))` can be typed exactly as written here. Copy and paste work on plain text in this syntax:

| Type | Meaning |
| --- | --- |
| `2t`, `3 sin(t)`, `(s+1)(s+2)` | Things side by side are multiplied. `*` works too. |
| `t^2`, `(s+1)^3` | Whole-number powers. |
| `e^(-2t)`, `exp(-2t)`, `2^t` | Exponentials. The closing bracket ends the power. |
| `sin(3t)`, `cos(2t + pi/4)`, `sinh(t)`, `cosh(t)` | The argument must be of the form `a·t + b`. |
| `u(t)`, `step(t)` | The unit step. Every function starts at `t = 0` anyway. |
| `u(t - 2)`, `sin(t - 2) u(t - 2)` | A step that switches on at `t = 2`, and anything it multiplies: off before then. |
| `e^(-2s)` | In a transform, a delay by 2. |
| `diff(f)`, `int(f)`, `conv(f, g)` | The derivative of `f`, its running integral from `0⁻` to `t`, and the convolution of `f` and `g`. |
| `delta(t)`, `delta'(t)`, `delta''(t)` | The unit impulse at `t = 0` and its derivatives, up to the 4th. Also `δ(t)` and `dirac(t)`; the box shows `δ`. |
| `y'`, `y''`, `y^(4)`, `dy/dt`, `d^2y/dt^2` | Derivatives of `y`, in an equation. |
| `1/2`, `pi`, `e`, `sqrt(2)`, `1e-6` | Numbers, anywhere a number is wanted, including starting values. |

Because a power and a fraction show where they end, typing never leaves two readings. Pasted text can: `e^-2t` and `1/2t` are kept as typed, with a button for each thing they could mean, typeset. Nothing is guessed.

### What isn't supported

Each of these is refused with a message that says why:

- Functions whose transform isn't a ratio of polynomials: `1/t`, `sqrt(t)`, `sin(t^2)`, `e^(t^2)`, `tan(t)`, `ln(t)`.
- Advances, which would start a signal before `t = 0`: `e^(2s)`, `1/e^(-s)`, `delta(t + 1)`.
- Delay factors anywhere but multiplying: `1/(1 - e^(-s))` (a periodic signal), `sin(e^(-s))`. And more than 6 different start times in one input.
- Steps inside a function or a power, `sin(u(t - 1))`, and division by a step.
- Squares and products of impulses, `delta(t)^2`, impulses inside a function, `sin(delta(t))`, and a derivative of an impulse at the very instant a step switches on, `u(t - 1) delta'(t - 1)`: none of these has a meaning.
- Derivatives of the impulse beyond the 4th, typed or produced by a transform whose numerator's degree is more than 4 above its denominator's.
- Non-linear and variable-coefficient equations: `y'' + y^2 = 0`, `t y' + y = 0`.
- Symbolic parameters: coefficients have to be numbers.
- More than 12 poles in all.

A transform typed directly is taken to belong to a causal signal, so its region of convergence is to the right of its rightmost pole.

### The transform's properties

Each property of the transform is something you can type, and the worked steps say which one is at work:

| Property | Typed as | The steps show |
| --- | --- | --- |
| Linearity | `3delta(t) - 2e^t` | each term transformed on its own, then added: $3 - \frac{2}{s-1} = \frac{3s-5}{s-1}$ |
| Exponential scaling | `e^(-t) cos(t)` | $\mathcal{L}\{e^{at}g(t)\} = G(s - a)$, with $G$ worked out and shifted |
| Multiplication by $t$ | `t e^(-t)` | $\mathcal{L}\{t\,g(t)\} = -G'(s)$ |
| Time delay | `u(t - 1) - u(t - 2)`, `e^(-2s)/(s + 1)` | $\mathcal{L}\{g(t - T)\,u(t - T)\} = e^{-sT}G(s)$, piece by piece |
| Derivative | `diff(u(t))`, `diff(e^t)` | $\mathcal{L}\{f'\} = sF(s) - f(0^-)$, with $F$ and $f(0^-)$ filled in |
| Integral | `int(u(t))` | $\mathcal{L}\{\int_{0^-}^t f\} = F(s)/s$ |
| Convolution | `conv(e^(-t), sin(t))` | $\mathcal{L}\{f * g\} = F(s)\,G(s)$, then inverted |
| Partial fractions | `(s + 1)/((s + 2)(s + 3))` | unknowns $A, B, \dots$, both sides times the denominator, the coefficients equated, the system solved |

- **Time delay.** A signal is a sum of pieces, each switched on at some time $T$ and written in $t - T$; its transform is $\sum_T e^{-sT} F_T(s)$. A transform typed with delay factors is split the same way and each piece inverted on its own. The time figure jumps where a piece switches on; the s-plane leaves out zeros, because a delay factor gives infinitely many. A pole of one piece can cancel against another's: a rectangular pulse, $\frac{e^{-s} - e^{-2s}}{s}$, has no pole at $0$, so its integral converges for every $s$. The tool works this out from the pieces' residues rather than taking the union of their poles.
- **Derivative.** A plain expression such as `e^t` runs smoothly through $t = 0$, so $f(0^-)$ is its value there. A step does not: $u(0^-) = 0$, and the jump becomes an impulse, $u' = \delta$. Both cases are the lecture's examples.
- **Equating coefficients** is shown when the poles are real (of any order) or simple complex pairs, with 2 to 5 unknowns. The solution is the one the residues give, checked against the system before it is shown.

### Impulses

`delta(t)` is the unit impulse at $t = 0$: no width, area $1$, and $\mathcal{L}\{\delta^{(k)}(t)\} = s^k$. So impulses are exactly the polynomial part of a transform. A transform whose numerator's degree isn't the lower one is divided out first, $\frac{s^2}{s+1} = s - 1 + \frac{1}{s+1}$, and its inverse starts with impulses: $\delta'(t) - \delta(t) + e^{-t}$.

- A product sifts: $g(t)\,\delta(t) = g(0)\,\delta(t)$, and $g(t)\,\delta'(t) = g(0)\,\delta'(t) - g'(0)\,\delta(t)$.
- In an equation, an impulse on the right is a blow at $t = 0$. The starting values are the ones just before it, at $t = 0^-$, which is what the transform uses; $y$ or its derivatives jump at $t = 0^+$.
- Impulses alone have no poles, so their integral converges for every $s$.
- **Time:** an arrow at $t = 0$ labelled with the impulses. Every value plotted or read out is at $t > 0$, where impulses are zero.
- **Integral:** the impulses add $\sum_k d_k s^k$ at once, between $t = 0^-$ and $0^+$. They are the first arrow, from the origin; the numerical integral carries on from its tip.
- **Integrand** and **arrows:** an impulse has no point to plot and no pole, so each figure says it is left out.

### The two pages

The problem is at the top of both pages, and they share the time and everything you pick.

**The working** is for solving something. Each step has its rule beside it, and a dotted line under every part that came from a pole. Point at one, or at a cross, an arrow or a curve, and that term is picked: the rest of the page steps back, a brace names its pole and says what the two numbers in it do, and on a wide screen ruled lines join it to its figures.

| Figure | Shows |
| --- | --- |
| $s$-plane | Poles (×) and zeros (○). |
| One arrow per pole | Each pole's residue times $e^{pt}$, and all of them tip to tail giving $f(t)$. |
| $f(t)$ | The function in time, with the picked term over it. |

**The integral** is for seeing why the transform is what it is. Drag $s$, or type it.

| Figure | Shows |
| --- | --- |
| $s$-plane | The same, with $s$ and the region where the integral converges. **Raised**, its height is $\lvert F(s)\rvert$ and its hue $\arg F(s)$, with the poles as chimneys cut at the height limit. At full size it is shown both ways at once. |
| Integral so far | $\int_{0^-}^t f(\tau)e^{-s\tau}\,d\tau$ as arrows laid tip to tail, with $F(s)$ marked. |
| $f(t)$ | The function in time. |
| Integrand | $f(t)e^{-st}$ traced in the complex plane. |

Left of the region of convergence the arrows run away and the page says so, while the raised plane still has a height there. That height is the analytic continuation of $F(s)$: the closed form, valid beyond where the integral is.

### Saving pictures

**Save a picture** is a page with a live preview, which is the picture itself.

| Choice | Options |
| --- | --- |
| What | The working and its figures, the working, or one figure. |
| Kind | PNG, a GIF, or a video (MP4 or WebM, whichever the browser records). |
| Shape | As tall as the working needs, 16:9, 3:2, 4:3, 1:1, 3:4, 9:16, or any width and height up to 4096 px. |
| Colours | Light for print, dark, or as on screen; and a see-through background. |
| Size, text and labels | The width in pixels, three sizes of text, and whether to show the title, names and values, the phase key, $s$ and the time now. |
| Time playing | For a GIF or video: how many seconds, and how many frames a second. Time runs from 0 to the end of the window. |

- The line "made by areeb" is always there, as in my other tools.
- A GIF is encoded in the page (`js/lib/gif.js`); a video is recorded live, so it takes as long as the clip.

### Keys

| Key | Does |
| --- | --- |
| `Space` | Play or pause. |
| `[` `]` | Step through the poles. |
| Arrow keys | On the $s$-plane: move $s$ by 0.1 (`Shift` for 1, `Alt` for 0.01). On the time figure: move in time. In the working: step through the terms. |
| `Alt` + arrow keys | On the raised plane: turn it. |
| `+` `−` `0` | On the $s$-plane: zoom in, zoom out, fit. |
| `Esc` | Let go of what is picked, or go back from full size or from saving. |

Everything a mouse can do has a keyboard route, and on a phone a swipe always scrolls unless it starts on $s$.

## Project Status

**Complete**, and still updated when something should be added or changed. All seven
milestones in `PLAN.md` are done.

No new features are planned for now.

## Credits

- The figures are inspired by 3Blue1Brown's video on the Laplace transform. The code and drawings here are this project's own.
- Three.js and KaTeX, both MIT, vendored in `vendor/`.
- CMU Concrete, by Donald Knuth and the Computer Modern Unicode project, under the SIL Open Font License, vendored in `vendor/cmu-concrete/`.
- The mononoki and Libre Franklin fonts, under the SIL Open Font License (texts in `vendor/` and `assets/fonts/`, e.g. `assets/fonts/OFL-mononoki.txt`).
- The look comes from the shared design of the [portfolio](https://areeb-ece.github.io), linked from `/design/` with an offline copy in `assets/design/`.

## Author

Made by areeb ([areeb-ece.github.io](https://areeb-ece.github.io), [GitHub](https://github.com/areeb-ece)).

## License

MIT. See [LICENSE](LICENSE).
