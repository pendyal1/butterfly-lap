'use strict';
// Apply the saved choice before the first paint. Storage can be disabled.
(() => {
  const root = document.documentElement;
  let theme = 'dark';
  let motionPaused = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  try { if (localStorage.getItem('what-if-theme') === 'light') theme = 'light'; } catch (_) {}
  try { motionPaused = localStorage.getItem('what-if-motion') === 'paused'; } catch (_) {}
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
    if (meta) meta.content = theme === 'dark' ? '#080f19' : '#eaf0f4';
  }
  function applyMotion() {
    const paused = motionPaused || reducedMotion.matches;
    root.dataset.motion = paused ? 'paused' : 'running';
    const button = document.getElementById('motion-toggle');
    if (!button) return;
    const label = reducedMotion.matches ? 'Background motion off: reduced motion enabled' : paused ? 'Resume background motion' : 'Pause background motion';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(paused));
    button.title = label;
    button.disabled = reducedMotion.matches;
    const caption = button.querySelector('.motion-caption');
    if (caption) caption.textContent = reducedMotion.matches ? 'Motion off' : paused ? 'Motion paused' : 'Motion on';
  }
  apply(theme, false);
  applyMotion();
  document.addEventListener('DOMContentLoaded', () => {
    apply(theme, false);
    applyMotion();
    document.getElementById('theme-toggle')?.addEventListener('click', () => apply(theme === 'dark' ? 'light' : 'dark', true));
    document.getElementById('motion-toggle')?.addEventListener('click', () => {
      motionPaused = !motionPaused;
      try { localStorage.setItem('what-if-motion', motionPaused ? 'paused' : 'running'); } catch (_) {}
      applyMotion();
    });
  });
  reducedMotion.addEventListener('change', applyMotion);
  document.addEventListener('visibilitychange', () => { root.dataset.pageHidden = String(document.hidden); });
  window.addEventListener('storage', event => {
    if (event.key === 'what-if-theme') apply(event.newValue, false);
    if (event.key === 'what-if-motion') { motionPaused = event.newValue === 'paused'; applyMotion(); }
  });
})();
