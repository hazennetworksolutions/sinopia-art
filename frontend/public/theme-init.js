// Applies the visitor's saved theme before first paint. External file (not
// inline) so the CSP needs no 'unsafe-inline' for it.
try {
  var t = localStorage.getItem("theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {}
