// Small DOM helpers. Nothing here writes a style attribute: sizes and positions go
// through el.style.setProperty, as in the other tools.
const SVGNS = "http://www.w3.org/2000/svg";

function put(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k === "text") el.textContent = v;
    else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "vars") for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k in el && !k.includes("-") && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
}
function kids(el, list) {
  for (const c of list.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
/** h("div", { class: "x", on: { click } }, child, "text", [more]) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  put(el, props);
  return kids(el, children);
}
export const clear = (el) => { el.replaceChildren(); return el; };

/**
 * One Tab stop for a row of buttons: the arrow keys, Home and End move inside it, and
 * moving to a choice (a radio or a tab) chooses it. Returns a function that puts the stop
 * back on the chosen button, or the first one on show, after the row has changed.
 */
export function rove(row) {
  const all = () => [...row.querySelectorAll("button")].filter((b) => !b.hidden && !b.disabled);
  const chosen = (b) => b.getAttribute("aria-checked") === "true" || b.getAttribute("aria-selected") === "true";
  const refresh = () => { const list = all(), stop = list.find((b) => b === document.activeElement) ?? list.find(chosen) ?? list[0]; for (const b of row.querySelectorAll("button")) b.tabIndex = b === stop ? 0 : -1; };
  row.addEventListener("keydown", (e) => {
    const list = all(), i = list.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey || !(d || e.key === "Home" || e.key === "End")) return;
    const next = list[e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + d + list.length) % list.length];
    e.preventDefault();
    e.stopPropagation();
    next.focus();
    if (/radio|tab/.test(next.getAttribute("role") ?? "")) next.click();
    refresh();
  });
  refresh();
  return refresh;
}
/** A row of choices: choice(name, [[value, face]], pick) → { el, set(value) }. face is a node or words. */
export function choice(name, options, pick, { role = "radiogroup", item = "radio", state = "aria-checked", cls = "choice" } = {}) {
  const buttons = options.map(([value, face]) => h("button", { type: "button", role: item, "data-v": value, on: { click: () => pick(value) } }, face));
  const el = h("div", { class: cls, role, "aria-label": name }, buttons), refresh = rove(el);
  let now;
  return { el, set(value) { if (value === now) return; now = value; for (const b of buttons) b.setAttribute(state, String(b.dataset.v === value)); refresh(); } };
}

/**
 * Put exactly these nodes, in this order, inside parent. Nodes already in place aren't
 * touched, so a box that is being typed in keeps its cursor.
 */
export function arrange(parent, nodes) {
  const want = nodes.filter(Boolean);
  for (const n of [...parent.children]) if (!want.includes(n) && !n.hasAttribute("data-keep")) n.remove();
  let at = parent.firstElementChild;
  for (const n of want) { if (n === at) at = at.nextElementSibling; else parent.insertBefore(n, at); }
  return parent;
}

// ── sheets ── a dialog over the page: the browser keeps focus in, and gives it back.
/** sheet(title, body) → { el, open(), close() }. Escape and a click outside close it. */
export function sheet(title, body, onOpen = () => {}) {
  const shut = h("button", { class: "quiet", type: "button", text: "Close", on: { click: () => el.close() } });
  const id = "sheet" + title.replace(/\W/g, ""), el = h("dialog", { class: "sheet", "aria-labelledby": id }, h("header", { class: "sheethead" }, h("h2", { id, text: title }), shut), body);
  let down = false; // a drag that starts inside and ends outside isn't a click outside
  const outside = (e) => { const r = el.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  el.addEventListener("pointerdown", (e) => { down = e.target === el && outside(e); });
  el.addEventListener("click", (e) => { if (down && e.target === el && outside(e)) el.close(); });
  return { el, open() { if (!el.isConnected) document.body.append(el); el.showModal(); onOpen(); }, close: () => el.close() };
}

// One menu for the whole page: a popover, so Escape and a click elsewhere close it and it
// sits above everything without a z-index.
/** Makes button open a menu of items: [{ label, run }]. */
export function attachMenu(button, items) {
  const pop = h("div", { class: "menu", role: "menu", popover: "auto" }, items.map((it) => h("button", { type: "button", role: "menuitem", tabindex: -1, on: { click: () => { pop.hidePopover(); it.run(); } } }, it.label)));
  document.body.append(pop);
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  pop.addEventListener("toggle", (e) => { const open = e.newState === "open"; button.setAttribute("aria-expanded", String(open)); if (open) pop.firstElementChild.focus(); else if (pop.contains(document.activeElement) || document.activeElement === document.body) button.focus(); });
  pop.addEventListener("keydown", (e) => {
    const all = [...pop.children], i = all.indexOf(document.activeElement);
    const next = { Home: 0, End: all.length - 1, ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length }[e.key];
    if (next == null) return;
    all[next].focus();
    e.preventDefault();
  });
  button.addEventListener("click", () => {
    pop.togglePopover();
    const r = button.getBoundingClientRect();
    pop.style.setProperty("top", `${r.bottom + 4}px`);
    pop.style.setProperty("left", `${Math.max(8, r.right - pop.offsetWidth)}px`);
  });
}

/** Storage that may be missing or blocked: reads give null, writes are dropped. */
export const storage = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode, or full */ } },
  remove(key) { try { localStorage.removeItem(key); } catch (e) { /* same */ } },
};
