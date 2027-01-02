/* Light or dark, set before the first paint. A plain script in <head>, in a file of its
   own because the security policy forbids inline ones.

   The choice is kept in the localStorage entry design.settings, which this site shares
   with areeb's others: only its `theme` field is read and written here, and the rest is
   left as it was. Those sites have more themes than two, so a saved name counts as light
   or dark by what it looks like there. With no choice saved, the page follows the system,
   live, until the switch is used. */
(function () {
  var KEY = "design.settings", OLD = "laplaceanalyser.theme";
  var LIGHT = ["light", "ink", "sepia", "solar-light", "rose"];
  var DARK = ["dark", "void", "console", "amber", "arctic", "ocean", "forest", "retro", "solar-dark", "synthwave"];
  var root = document.documentElement, system = matchMedia("(prefers-color-scheme: dark)"), listeners = [];

  function stored() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* blocked, or not JSON */ }
    return s && typeof s === "object" && !Array.isArray(s) ? s : null;
  }
  // "light", "dark", or "" when nothing has been chosen
  function chosen() {
    var s = stored(), t = s && s.theme;
    if (!t) try { t = localStorage.getItem(OLD); } catch (e) { /* blocked */ }
    return LIGHT.indexOf(t) >= 0 ? "light" : DARK.indexOf(t) >= 0 ? "dark" : "";
  }
  var choice = chosen();
  function apply() {
    var scheme = choice || (system.matches ? "dark" : "light");
    if (root.getAttribute("data-scheme") === scheme) return;
    root.setAttribute("data-scheme", scheme);
    listeners.forEach(function (fn) { fn(scheme); });
  }
  apply();
  system.addEventListener("change", apply);
  // another of areeb's sites, or another tab, changed it
  addEventListener("storage", function (e) { if (e.key === KEY) { choice = chosen(); apply(); } });

  window.Scheme = {
    get: function () { return root.getAttribute("data-scheme"); },
    set: function (scheme) {
      choice = scheme;
      apply();
      var s = stored() || {};
      s.theme = scheme;
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* this visit only */ }
    },
    on: function (fn) { listeners.push(fn); },
  };
})();
