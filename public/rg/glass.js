// Glass look (Settings & Audit → Look): fewer words on screen. The line that explains a page or a panel waits
// behind a small round "i" beside its heading (glass.css hides it until opened); counts of zero on tabs step back;
// the time of each activity moves into its tooltip. Classic never loads this file.
(() => {
  const INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.8"/>'
    + '<path d="M12 10.8v5.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.3" fill="currentColor"/></svg>';
  const run = () => {
    const page = document.querySelector('.page-body');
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
    document.querySelectorAll('.cx-tab .n').forEach((c) => { if (c.textContent.trim() === '0') c.hidden = true; });
    document.querySelectorAll('.cx-feed time').forEach((t) => { const li = t.closest('li'); if (li) li.title = t.textContent.trim(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
