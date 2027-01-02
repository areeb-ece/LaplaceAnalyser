# Laplace Analyser

## What it's for

Two people use it, often the same student on different days:

- **"I have a problem to solve."** They type a differential equation, a function or a
  transform and want the working, step by step, and figures that show what it means.
- **"I don't get it."** They want to see why the Laplace integral gives a number at some
  values of $s$ and not at others.

Each has a page: **The working** and **The integral**. They share the problem, the time
$t$, the point $s$ and whatever is picked.

## The idea

**A pole is a term, and the page rules a line between them.** The site is a spread from a
maths book: the working on the left page, its figures on the right. Pick a pole, a term, a
rotating arrow or a piece of the curve, and everything that is the same thing stays in
full ink while the rest greys back. A brace closes under the term, and a thin ruled line
runs from it to the pole, on to its arrow, and down to where its curve begins.

The brace and its ruled lines are the only ornament. Don't add another.

## What may be on a page

An element is there only if it supports something the person does on that page.

1. **Once.** A value is printed in one place: in its figure's title, or beside its point.
   A figure's name and its value are one line.
2. **A name or a heading, not both.** Nothing introduces a control or a picture that
   already says what it is.
3. **When it matters.** A tool that can't do anything now isn't shown. A tool for looking
   closer appears when you're at the figure (always, on a touch screen).
4. **Grid lines only where a point is placed.** That's the $s$-plane. Elsewhere, two zero
   lines and a few numbers.

The display rules in `CLAUDE.md` apply on top of these.

## Picking

- One thing is picked at a time, and it's always a **term**: one real pole, one pair of
  complex poles, or, when a signal has no poles, one delayed piece.
- Hover previews, click keeps. Escape, a second click, or empty space lets go.
- Not picked is `--dim`, which still passes 4.5:1. Nothing fades by opacity.
- Time and the point $s$ aren't picks.

## Figures

- Every figure is a ruled frame with its numbers outside it, so no number can sit under a
  pole or a curve. A function of time has only its two axes.
- A scale holds still while you drag. It changes only when what it must show no longer
  fits, or has shrunk by 2.7 times. What leaves the frame gets an arrow at the edge.
- The path still to come is dotted, so a figure is never empty.
- The title is the key: coloured values in it, no separate legends.

## One colour and one shape for each quantity

| Quantity | Token | The cue that isn't colour |
| --- | --- | --- |
| The signal | `--signal` (ink) | The heaviest plain line |
| The point $s$ | `--probe` (red) | A ring with a dot in it; the letter $s$ |
| The integrand | `--integrand` (green) | One arrow from 0, with a trail |
| The running integral | `--running` (ochre) | A chain of small arrows, and one thick arrow from 0 |
| The exact value $F(s)$ | `--exact` (violet) | A filled diamond; dashed and hollow where the integral never reaches it |
| Arrow, pole above the axis | `--above` (dark blue) | Solid head |
| Arrow, pole below the axis | `--below` (light blue) | Hollow head |
| Arrow, pole on the axis | `--on-axis` (stone) | Double shaft |

Maths in the worked steps is always black. Coloured text never sits on `--wash`. A full
circle of hues appears in one place only, the phase on the raised plane, with contour
lines as its second cue.

## Two schemes

Light is a printed page: page and plates both white, separated by ruled frames, heavy
lines. Dark is a lantern slide: a charcoal page with true black plates, thinner lines and
quieter phase colours. One half-filled disc switches between them; until it's used, the
site follows the system.

## Type

CMU Concrete for every word, KaTeX for every piece of maths and every number in a figure.
They were drawn by the same hand, so a sentence and an equation look like one text. No
bold anywhere: size, italic and ink do that work.

## Motion

Picks and brace 160 ms, ruled lines 240 ms from the brace outwards, the switch 240 ms.
Nothing plays by itself. With motion reduced, all of it happens at once; dragging and Play
still move, because there the motion is the content.

## Words

Plain and short, no names for controls that already say what they are. The verdict is one
of four words, "Converges", "Converging slowly", "Never settles", "Diverges", and the
sentence under it says why, following $s$.
