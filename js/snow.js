/* ============================================================
   할래말래 Christmas — 눈 내리는 효과
   · Canvas 눈송이, pointer-events: none 으로 클릭·스와이프를 막지 않아요
   · prefers-reduced-motion 이면 애니메이션 없이 정지된 눈만 그려요
   ============================================================ */
(function () {
  'use strict';
  var canvas = document.getElementById('snow');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) { reduceMotion = false; }

  var dpr = 1, W = 0, H = 0;
  var flakes = [];
  var running = false;
  var rafId = 0;

  function rand(min, max) { return min + Math.random() * (max - min); }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth || document.documentElement.clientWidth || 360;
    H = window.innerHeight || document.documentElement.clientHeight || 640;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeFlakes();
  }

  function makeFlakes() {
    var count = Math.max(28, Math.min(90, Math.round(W / 13)));
    flakes = [];
    for (var i = 0; i < count; i++) {
      flakes.push({
        x: rand(0, W),
        y: rand(0, H),
        r: rand(1.2, 3.4),
        speed: rand(14, 42),
        drift: rand(-12, 12),
        sway: rand(0.4, 1.6),
        phase: rand(0, Math.PI * 2),
        alpha: rand(0.35, 0.85),
        gold: Math.random() < 0.18
      });
    }
  }

  function drawFlake(f) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fillStyle = f.gold
      ? 'rgba(255, 236, 179, ' + f.alpha + ')'
      : 'rgba(255, 255, 255, ' + f.alpha + ')';
    ctx.fill();
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) drawFlake(flakes[i]);
  }

  var last = 0;
  function tick(ts) {
    if (!running) return;
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    var t = ts / 1000;
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.speed * dt;
      f.x += (f.drift + Math.sin(t * f.sway + f.phase) * 14) * dt;
      if (f.y - f.r > H + 4) { f.y = -6; f.x = rand(0, W); }
      if (f.x < -8) f.x = W + 8;
      if (f.x > W + 8) f.x = -8;
      drawFlake(f);
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function start() {
    if (running || reduceMotion) return;
    running = true; last = 0;
    rafId = window.requestAnimationFrame(tick);
  }
  function stop() {
    running = false;
    if (rafId) window.cancelAnimationFrame(rafId);
  }

  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resize();
      if (reduceMotion) drawStatic(); else { stop(); start(); }
    }, 150);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else if (!reduceMotion) start();
  });

  canvas.style.pointerEvents = 'none';
  resize();
  if (reduceMotion) drawStatic();
  else start();
})();
