// Both looks (owner, 9 Dec 2026): the line that explains a page or a panel waits behind a small round "i" beside its
// heading; ws.css hides it until opened. html.gl-js (set in the head, before the page paints) tells the stylesheet that
// this script will run, so without scripts every explanation simply stays on screen.
(() => {
  const INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.8"/>'
    + '<path d="M12 10.8v5.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/></svg>';
  const run = () => {
    const page = document.querySelector('.hk-native .page-body');
    if (!page) return;
    let n = 0;
    page.querySelectorAll('h1, h2, h3').forEach((h) => {
      const p = h.nextElementSibling;
      if (!p || !p.matches('p.lede-sm, p.muted, p.ws-lede') || h.querySelector('.gl-info')) return;
      if (!p.id) p.id = 'gl-more-' + (++n);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gl-info';
      b.title = 'More';
      b.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-controls', p.id);
      b.setAttribute('aria-label', 'More about ' + h.textContent.trim());
      b.innerHTML = INFO;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        const open = p.classList.toggle('gl-open');
        b.setAttribute('aria-expanded', String(open));
      });
      h.append(b);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
