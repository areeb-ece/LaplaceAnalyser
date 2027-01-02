// Lay a step's maths out in the width there is (lib/lines.js chooses the breaks). Used for
// the working, for the formula of F(s) and for saved pictures.
import { h } from "./ui.js";
import { tex } from "./math.js";
import { rowsOf, piecesOf, breakRow, splitFraction } from "./lib/lines.js";

const widthOf = (el) => { const r = (el.querySelector(".katex-html") ?? el).getBoundingClientRect(); return r.width; };
const join = (pieces) => (pieces[0].at === "rel" || pieces[0].at === "bin" ? "{}" : "") + pieces.map((p) => p.tex).join("");

/**
 * Fill host with src, one <div class="eq"> for each line. o: width (px), size (px), small
 * (the size of the rows after the first), least (the size it may shrink to before it is
 * broken; size if it isn't given). Returns whether a piece is still too wide, so that the
 * step has to scroll.
 */
export function layMaths(host, src, { width, size, small = size, least = size }) {
  host.replaceChildren();
  const rows = rowsOf(src).map(({ tex: t }, i) => {
    const el = h("div", { class: i ? "eq small" : "eq" }), px = i ? small : size;
    el.style.setProperty("font-size", `${px}px`);
    host.append(tex(el, t, true));
    return { t, el, px, wide: widthOf(el) };
  });
  // smaller, if that is all it takes to keep every row on one line
  const k = Math.min(1, ...rows.map((r) => width / r.wide)), shrink = Math.max(k * 0.995, least / size);
  let over = false;
  for (const row of rows) {
    if (row.wide <= width) { if (least < size && k < 1) row.el.style.setProperty("font-size", `${Math.min(row.px, Math.max(least, size * shrink))}px`); continue; }
    const px = Math.min(row.px, Math.max(least, size * shrink));
    row.el.style.setProperty("font-size", `${px}px`);
    if (widthOf(row.el) <= width) continue;
    // measure every piece on one long line, then set the lines
    let pieces = piecesOf(row.t);
    const measure = () => {
      tex(row.el, pieces.map((p) => `\\htmlClass{ln}{${p.tex}}`).join(""), true);
      const at = [...row.el.querySelectorAll(".katex-html .ln")].filter((e) => !e.parentElement.closest(".ln"));
      pieces.forEach((p, i) => {
        const r = at[i].getBoundingClientRect(), sign = p.at === "rel" ? at[i].querySelector(".mrel") : null;
        p.x0 = r.left; p.x1 = r.right; p.lead = sign ? sign.getBoundingClientRect().right - r.left + px * 0.3 : 0;
      });
    };
    measure();
    const long = pieces.map((p) => (p.x1 - p.x0 > width * 0.97 ? splitFraction(p.tex) : null));
    if (long.some(Boolean)) { pieces = pieces.map((p, i) => ({ ...p, tex: long[i] ?? p.tex })); measure(); }
    const lines = breakRow(pieces, width);
    const made = lines.map(({ from, to, indent }, n) => {
      const el = h("div", { class: row.el.className + (n ? " on" : "") });
      el.style.setProperty("font-size", `${px}px`);
      if (indent) el.style.setProperty("padding-left", `${indent.toFixed(1)}px`);
      over ||= pieces[to - 1].x1 - pieces[from].x0 + indent > width + 1;
      return tex(el, join(pieces.slice(from, to)), true);
    });
    row.el.replaceWith(...made);
  }
  return over;
}
