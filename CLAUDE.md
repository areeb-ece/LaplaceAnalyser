# CLAUDE.md

Laplace Analyser: a static, no-build web tool by areeb. `README.md` has the architecture
and the commands, `PRODUCT.md` has who it's for and its design rules (read it before
changing anything that shows), and `PLAN.md` has the reasoning behind the engine.

## Hard rules

- **No build step, no framework, no dependencies in `package.json`.** Vanilla ES modules.
  What's in `vendor/` (Three.js, KaTeX, the CMU Concrete fonts) is pinned and copied by
  `npm run vendor`; don't add another without asking areeb.
- **The look is this site's own.** Its tokens are in `css/tokens.css`, light and dark.
  `css/style.css` and the drawing code use those tokens only: no raw colours. Nothing is
  loaded from the portfolio's `/design/`.
- **One colour and one shape for each quantity, everywhere** (`js/palette.js`,
  `js/draw.js`). `tests/themes.test.js` checks the contrast of each in both schemes.
- **The engine (`js/lib/`) is pure**: no DOM, runs in Node, never imports from outside
  its folder. Views draw what it returns and do no maths of their own.
- **A figure draws through its `paint` function only**, which must not touch the DOM or
  the store: the same function draws the page and every saved picture, in either scheme
  and at any size. Maths labels go to `g.math`, words to `g.text`.
- **Maths that isn't being typed is typeset** (`js/math.js`), never written out as text.
- **Maths that is being typed goes through the maths box** (`js/mathfield.js`, model in
  `js/lib/field.js`). It stores the text syntax `parse.js` reads, and what it shows must
  be what that text means: a change to the parser's names or precedence is a change to
  `field.js` too (`tests/field.test.js` runs every example through both).
- **Marking a term changes no step.** `step.mark` is `step.tex` with the parts that came
  from one pole wrapped in `\htmlClass`; take the wrappers out and the two are the same
  string (`tests/terms.test.js`). KaTeX's `trust` allows that one command and no other.
- **Never show a silently wrong result.** Input the engine can't handle is refused with
  an `InputError` whose message says what's wrong and what to type instead. Anything
  ambiguous (`e^-2t`, `1/2t`) is asked about, not guessed.
- **CSP stays strict** (`index.html`). The only loosening is
  `style-src-attr 'unsafe-inline'`, which KaTeX needs. No inline scripts or styles, no
  external requests. The browser check fails on any violation.
- **Saved data keeps its keys**: `laplaceanalyser.state`, `laplaceanalyser.image`, and
  `design.settings`, which areeb's other sites share. Write only its `theme` field, as
  `"light"` or `"dark"`, and leave the rest as it was.
- **Tests before commits:** `npm test`, then `npm run test:browser`.

## Display rules

No inferable bloat in the UI or in exports (image, SVG, PDF, print, text). Displayed
text is bloat if any of these apply:

1. **Inferable from the view:** it restates what the viewer can already see or count on
   the same screen or export (totals of visible cards, per-column counts, "7 to go" next
   to a list of those 7).
2. **Not about this view:** it describes data that isn't shown (whole-sheet totals on an
   export of the goal path). Any number that stays is computed from exactly what that
   view displays.
3. **Trivia:** it doesn't help the user decide or do anything (link, card or machine
   counts, layout mode, generation dates and timestamps).
4. **Raw internal format:** an internal code where a human label exists ("1-1" →
   "Year 1 Sem 1", "202701" → "Winter 2027").
5. **Duplicate:** the same fact twice on one view. Keep the one in the most useful place.

Test for every candidate: given what's still visible, would the user lose anything they
need if it were gone? If not, leave it out.

Keep: legends and keys, a status label that is the only non-colour cue for that status,
titles, and any fact the user needs that appears nowhere else on the view. Useful text
in the wrong place gets moved, not deleted.
