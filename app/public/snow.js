/**
 * 淡淡的雪：60 片，慢慢落，不影响阅读（层级在内容之下）
 */
(function () {
  const host = document.getElementById('snowLayer');
  if (!host) return;

  const canvas = document.createElement('canvas');
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0, flakes = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = host.clientWidth;
    H = host.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function make() {
    const n = Math.round((W * H) / 26000);
    flakes = [];
    for (let i = 0; i < Math.min(n, 90); i++) {
      flakes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.2 + Math.random() * 2.1,
        vy: 0.18 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.18,
        a: 0.4 + Math.random() * 0.4,
        ph: Math.random() * Math.PI * 2,
      });
    }
  }

  function tick(t) {
    ctx.clearRect(0, 0, W, H);
    for (const f of flakes) {
      f.y += f.vy;
      f.x += f.vx + Math.sin(t / 2400 + f.ph) * 0.22;
      if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
      if (f.x < -4) f.x = W + 4;
      if (f.x > W + 4) f.x = -4;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.95, f.a + 0.15) + ')';
      ctx.shadowColor = 'rgba(96,140,170,.30)';
      ctx.shadowBlur = 3;
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  resize();
  make();
  requestAnimationFrame(tick);
  window.addEventListener('resize', () => { resize(); make(); });
})();
