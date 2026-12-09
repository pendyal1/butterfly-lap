'use strict';
// Dark-only; apply optional saved motion preferences before the first paint.
(() => {
  const root = document.documentElement;
  let motionPaused = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  root.dataset.theme = 'dark';
  try {
    localStorage.removeItem('what-if-theme');
    motionPaused = localStorage.getItem('what-if-motion') === 'paused';
  } catch (_) {}
  function applyMotion() {
    const paused = motionPaused || reducedMotion.matches;
    root.dataset.motion = paused ? 'paused' : 'running';
    const button = document.getElementById('motion-toggle');
    document.dispatchEvent(new Event('ambientmotionchange'));
    if (!button) return;
    const label = reducedMotion.matches ? 'Background motion off: reduced motion enabled' : paused ? 'Resume background motion' : 'Pause background motion';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(paused));
    button.title = label;
    button.disabled = reducedMotion.matches;
    const caption = button.querySelector('.motion-caption');
    if (caption) caption.textContent = reducedMotion.matches ? 'Motion off' : paused ? 'Motion paused' : 'Motion on';
  }
  applyMotion();
  document.addEventListener('DOMContentLoaded', () => {
    applyMotion();
    document.getElementById('motion-toggle')?.addEventListener('click', () => {
      motionPaused = !motionPaused;
      try { localStorage.setItem('what-if-motion', motionPaused ? 'paused' : 'running'); } catch (_) {}
      applyMotion();
    });
  });
  reducedMotion.addEventListener('change', applyMotion);
  document.addEventListener('visibilitychange', () => { root.dataset.pageHidden = String(document.hidden); });
  window.addEventListener('storage', event => {
    if (event.key === 'what-if-motion') { motionPaused = event.newValue === 'paused'; applyMotion(); }
  });
})();
