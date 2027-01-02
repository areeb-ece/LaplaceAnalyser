// A figure on the page: its title line, which carries its value now and its tools, and the
// canvas under it. What is drawn comes from the view's paint(); this file only hosts it.
import { h, rove } from "./ui.js";
import { fitCanvas } from "./draw.js";
import { labels, prose } from "./math.js";
import { palette } from "./palette.js";
import { icon } from "./icons.js";

/**
 * createFigure(view, store, actions), where view is
 *   { id, paint, title(state) → words, describe(state) → words for a screen reader,
 *     options(state, cache) → paint's o, needs: the store keys it is drawn from,
 *     tools: [{ icon, label(state), show(state, cache), pressed(state), run, later }],
 *     extra and foot: more controls, beside the tools and under the canvas, { el, update(state) },
 *     role, wire(fig) }
 * Returns { el, plot, canvas, cache, size, draw(), update(state, dirty), strip(node) }.
 */
export function createFigure(view, store, actions) {
  const { state } = store, cache = {};
  const caption = h("figcaption", { class: "no" }), tools = h("div", { class: "tools", role: "group", "aria-label": "Tools" }), head = h("div", { class: "fh" }, caption, tools);
  const plot = h("div", { class: "plot" }), el = h("figure", { class: `fig f-${view.id}`, "data-f": view.id }, head, plot);
  const cv = fitCanvas(plot, () => draw()), { canvas, ctx, size } = cv, layer = labels(plot);
  canvas.setAttribute("role", view.role ?? "img");
  if (view.role) canvas.tabIndex = 0;
  const own = view.tools ?? [], buttons = [...own.filter((t) => t.later), { icon: "big", label: (s) => (s.big === view.id ? "Back to all figures" : "Fill the page with this figure"), show: (s) => s.mode !== "phone", run: () => actions.big(view.id), later: true }, ...own.filter((t) => !t.later)].map((t) => {
    const b = h("button", { class: t.later ? "tool later" : "tool", type: "button", "data-tool": t.icon, on: { click: () => t.run?.() } }, icon(t.icon));
    tools.append(b);
    return { ...t, b };
  });
  const extra = view.extra?.(store, actions); // a choice beside the tools (Flat or Raised)
  if (extra) tools.append(extra.el);
  const foot = view.foot?.(store, actions);
  if (foot) el.append(foot.el);
  const refresh = rove(tools);

  function draw() {
    const { w, h: hgt } = size;
    if (w < 30 || hgt < 30 || !el.isConnected) return;
    const pal = palette("current", !!state.error), g = { ctx, w, h: hgt, pal, math: layer.math, text: layer.text };
    ctx.clearRect(0, 0, w, hgt);
    layer.begin();
    view.paint(g, state, view.options(state, cache), cache);
    layer.end();
    after();
  }
  // what the last drawing found out (is part of it out of the frame?) decides which tools are offered
  function after() {
    for (const t of buttons) {
      const on = t.show?.(state, cache) ?? true, name = t.label(state);
      if (t.b.hidden === on) { t.b.hidden = !on; refresh(); }
      if (t.b.title !== name) { t.b.title = name; t.b.setAttribute("aria-label", name); }
      if (t.pressed) t.b.setAttribute("aria-pressed", String(!!t.pressed(state)));
    }
    if (!caption.hidden) {
      // one line, or on a phone two that are read together
      const lines = [].concat(view.title(state));
      while (caption.children.length < lines.length) caption.append(h("span", { class: "v" }));
      while (caption.children.length > lines.length) caption.lastChild.remove();
      lines.forEach((words, i) => prose(caption.children[i], words));
    }
    canvas.setAttribute("aria-label", view.describe(state));
    view.after?.(canvas, state);
    extra?.update(state);
    foot?.update(state);
  }
  const fig = {
    id: view.id, el, plot, canvas, cache, size, draw,
    update(s, dirty) { extra?.update(s); foot?.update(s); if (["model", "scheme", "error", "layout", ...view.needs].some((k) => dirty.has(k))) draw(); },
    /** Put a choice of figures where the title was, or the title back. */
    strip(node) { caption.hidden = !!node; if (head.firstChild !== (node ?? caption)) { head.querySelector(".strip")?.remove(); if (node) head.prepend(node); } },
  };
  view.wire?.(fig, store, actions);
  return fig;
}
