'use strict';
// Decorative terrain adapted from The Receipts. It does not represent race data.
(() => {
  const canvas = document.getElementById('ambient-wireframe');
  const context = canvas?.getContext('2d');
  if (!context) return;
  const root = document.documentElement;
  let width = 0, height = 0, frame = 0, last = 0, time = 4;
  let ink, accent, glow;
  const running = () => root.dataset.motion === 'running' && !document.hidden;

  function draw() {
    if (!width || !height) return;
    const ctx = context, w = width, h = height;
    const columns = w < 700 ? 32 : 58, rows = w < 700 ? 30 : 42;
    const points = [];
    ctx.clearRect(0, 0, w, h);
    for (let j = 0; j <= rows; j++) {
      const row = [], z = (j / rows - .5) * 10;
      for (let i = 0; i <= columns; i++) {
        const x = (i / columns - .5) * 17;
        const wave = Math.sin(x * .55 + time * .62) * .95
          + Math.cos(z * .6 + time * .46) * .72
          + Math.sin(x * .18 - z * .5 + time * .34) * .5;
        const depth = 1 + z * .045;
        row.push([w * .5 + (x + z * .48) * w * .085 / depth,
          h * .49 + (z * .44 - wave * .8 - x * .065) * h * .16 / depth]);
      }
      points.push(row);
    }
    for (let j = 0; j <= rows; j++) {
      const highlighted = j === Math.round(rows * .59);
      ctx.strokeStyle = highlighted ? accent : ink;
      ctx.lineWidth = highlighted ? 1.4 : .8;
      ctx.beginPath();
      points[j].forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
      ctx.stroke();
    }
    ctx.strokeStyle = ink; ctx.lineWidth = .8;
    for (let i = 0; i <= columns; i++) {
      ctx.beginPath();
      points.forEach((row, j) => j ? ctx.lineTo(...row[i]) : ctx.moveTo(...row[i]));
      ctx.stroke();
    }
    const point = points[Math.round(rows * .59)][Math.round(columns * .77)];
    ctx.fillStyle = accent; ctx.shadowColor = glow; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(...point, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  }

  function loop(now) {
    frame = 0;
    if (!running()) return;
    if (now - last >= 40) {
      time += Math.min((now - last) / 1000, .1);
      last = now;
      draw();
    }
    frame = requestAnimationFrame(loop);
  }

  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    const style = getComputedStyle(root);
    ink = style.getPropertyValue('--wire-ink').trim();
    accent = style.getPropertyValue('--wire-accent').trim();
    glow = style.getPropertyValue('--wire-glow').trim();
    draw();
    if (running()) { last = performance.now(); frame = requestAnimationFrame(loop); }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect(), scale = Math.min(devicePixelRatio || 1, 1.5);
    width = rect.width; height = rect.height;
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    draw();
  }

  new MutationObserver(sync).observe(root, {attributes:true, attributeFilter:['data-theme','data-motion']});
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(resize).observe(canvas);
  sync(); resize();
})();
