// Types out the hero terminal. Without JavaScript (or with reduced motion)
// the full text is simply shown. External file so the CSP stays strict.
(function () {
  var term = document.querySelector('[data-terminal]');
  if (!term) return;
  var lines = Array.prototype.slice.call(term.querySelectorAll('.t-line'));
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function showAll() {
    lines.forEach(function (l) { l.classList.add('is-shown'); });
  }
  if (reduce) { showAll(); return; }

  var cursor = document.createElement('span');
  cursor.className = 't-cursor';
  cursor.setAttribute('aria-hidden', 'true');

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function typeInto(el, text) {
    el.textContent = '';
    el.appendChild(cursor);
    for (var i = 0; i < text.length; i++) {
      cursor.insertAdjacentText('beforebegin', text[i]);
      await sleep(26 + Math.random() * 38);
    }
  }

  async function run() {
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      line.classList.add('is-shown');
      if (line.getAttribute('data-kind') === 'cmd') {
        var target = line.querySelector('.t-text');
        var text = target.getAttribute('data-text') || target.textContent;
        await typeInto(target, text);
        cursor.remove();
        await sleep(380);
      } else if (line.getAttribute('data-kind') === 'prompt') {
        line.appendChild(cursor);
      } else {
        await sleep(110);
      }
    }
  }
  // keep the terminal readable for assistive tech even while it types
  term.setAttribute('aria-label', 'Terminal animation: author and topics');
  run();
})();
