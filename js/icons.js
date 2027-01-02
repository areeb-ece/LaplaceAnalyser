// The site's few icons, drawn here. Every one stands in a button that has a name.
const NS = "http://www.w3.org/2000/svg";
const ICONS = {
  play: [12, [["M1.5 0l10 6-10 6z", "fill"]]],
  pause: [12, [["M1 0h3.4v12H1zM7.6 0H11v12H7.6z", "fill"]]],
  less: [18, [["M12.7 7.5a5.2 5.2 0 1 1-10.4 0a5.2 5.2 0 0 1 10.4 0M11.4 11.4L16 16M5 7.5h5M7.5 5v5", 1.4]]],
  twice: [18, [["M12.7 7.5a5.2 5.2 0 1 1-10.4 0a5.2 5.2 0 0 1 10.4 0M11.4 11.4L16 16M5 7.5h5", 1.4]]],
  scheme: [24, [["M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0", 1.6], ["M12 3a9 9 0 0 1 0 18z", "fill"]]],
  undo: [20, [["M4 8h8a4 4 0 0 1 0 8H8M7.5 4L3.5 8l4 4", 1.5]]],
  big: [18, [["M11 2h5v5M16 2l-6 6M7 16H2v-5M2 16l6-6", 1.4]]],
  more: [24, [["M4 7h16M4 12h16M4 17h16", 1.6]]],
  fit: [18, [["M2 6V2h4M12 2h4v4M16 12v4h-4M6 16H2v-4", 1.4], ["M10.6 9a1.6 1.6 0 1 1-3.2 0a1.6 1.6 0 0 1 3.2 0", "fill"]]],
};
export function icon(name) {
  const [size, paths] = ICONS[name], svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: `ico ico-${name}`, viewBox: `0 0 ${size} ${size}`, "aria-hidden": "true", focusable: "false" })) svg.setAttribute(k, v);
  for (const [d, kind] of paths) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    if (kind === "fill") p.setAttribute("fill", "currentColor"); else { p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", kind); }
    svg.append(p);
  }
  return svg;
}
