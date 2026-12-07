'use strict';
// Apply the saved choice before the first paint. Storage can be disabled.
(() => {
  const root = document.documentElement;
  let theme = 'dark';
  try { if (localStorage.getItem('what-if-theme') === 'light') theme = 'light'; } catch (_) {}
  function apply(value, persist) {
    theme = value === 'light' ? 'light' : 'dark';
    root.dataset.theme = theme;
    if (persist) { try { localStorage.setItem('what-if-theme', theme); } catch (_) {} }
    const button = document.getElementById('theme-toggle');
    if (button) {
      button.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      button.setAttribute('aria-pressed', String(theme === 'light'));
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#0b0d0e' : '#f6f4f1';
  }
  apply(theme, false);
  document.addEventListener('DOMContentLoaded', () => {
    apply(theme, false);
    document.getElementById('theme-toggle')?.addEventListener('click', () => apply(theme === 'dark' ? 'light' : 'dark', true));
  });
  window.addEventListener('storage', event => {
    if (event.key === 'what-if-theme') apply(event.newValue, false);
  });
})();
