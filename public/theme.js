// Loaded synchronously in <head> (before first paint) so there is no theme flash.
// External file instead of inline script, so the server CSP can stay strict.
(function () {
  var root = document.documentElement;
  var stored = null;
  try {
    stored = localStorage.getItem('theme');
  } catch (e) {}
  // Terminal look: dark unless the visitor explicitly prefers light.
  var prefersLight = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches;
  root.setAttribute('data-theme', stored || (prefersLight ? 'light' : 'dark'));
  root.classList.add('js');

  document.addEventListener('click', function (event) {
    var btn = event.target.closest && event.target.closest('[data-theme-toggle]');
    if (!btn) return;
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try {
      localStorage.setItem('theme', next);
    } catch (e) {}
  });
})();
