// The real-object designs' small behaviours (owner, 9 Dec 2026; public/rg/objects.css).
// Submit data's calculator: its keys type into the Value field; the field still takes the keyboard.
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var key = e.target.closest && e.target.closest('[data-ob-k]');
    if (!key) return;
    var pad = key.closest('[data-ob-keypad]');
    var input = pad && document.getElementById(pad.getAttribute('data-ob-keypad'));
    if (!input) return;
    e.preventDefault();
    var v = input.value, k = key.getAttribute('data-ob-k');
    if (k === 'back') v = v.slice(0, -1);
    else if (k === '.') { if (v.indexOf('.') < 0) v = (v || '0') + '.'; }
    else v = v === '0' ? k : v + k;
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
})();
