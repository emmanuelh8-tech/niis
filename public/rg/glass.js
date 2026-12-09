// Glass look only (Settings & Audit → Look): counts of zero on tabs step back, and the time of each activity moves into
// its tooltip. The "i" buttons beside headings come from more.js, in both looks. Classic never loads this file.
(() => {
  const run = () => {
    document.querySelectorAll('.cx-tab .n').forEach((c) => { if (c.textContent.trim() === '0') c.hidden = true; });
    document.querySelectorAll('.cx-feed time').forEach((t) => { const li = t.closest('li'); if (li) li.title = t.textContent.trim(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
