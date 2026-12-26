// Holiday look by date (owner, Dec 21, 2026): New Year's from Dec 25 (Pacific), moved up from Dec 26 on Dec 25, 2026. Loaded in the
// head before the page draws, so the page never flashes the wrong look. ?look=newyear shows the New Year's look early.
(function () {
  'use strict';
  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  var early = false;
  try { early = new URLSearchParams(location.search).get('look') === 'newyear'; } catch (e) { /* old browser */ }
  if (!early && (today < '2026-12-25' || today >= '2027-11-01')) return;
  document.documentElement.classList.add('mm-nye');
  // Random fireworks instead of falling snow (owner, Dec 21, 2026): each goes up at its own spot, time, size and colour.
  function fireworks(host, cls) {
    var cv = document.createElement('canvas'), g = cv.getContext && cv.getContext('2d');
    if (!g) return;
    cv.className = cls; cv.setAttribute('aria-hidden', 'true');
    host.insertBefore(cv, host.firstChild);
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var hues = [['#ffe9a8', '#f0c75e'], ['#ffffff', '#cfd8ff'], ['#ffd0e6', '#ff6fae'], ['#c9f4ff', '#4fd6f0'], ['#e2d2ff', '#a07bff'], ['#ffd9b0', '#ff9d4a']];
    var w = 0, h = 0, rockets = [], sparks = [], next = 200, last = 0;
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function size() {
      var d = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
    }
    function burst(x, y) {
      var c = hues[Math.floor(Math.random() * hues.length)], n = Math.round(rnd(60, 110)), v = rnd(0.17, 0.36) * (w < 600 ? 0.7 : 1), ring = Math.random() < 0.25, life = rnd(1500, 2400);
      for (var i = 0; i < n; i++) {
        var a = i / n * 6.283 + rnd(-0.05, 0.05), s = v * (ring ? rnd(0.93, 1) : Math.sqrt(rnd(0.08, 1)));
        sparks.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, mark: 0, trail: [[x, y]], life: life * rnd(0.7, 1), c: c[Math.random() < 0.45 ? 0 : 1], r: rnd(1.3, 2.6) });
      }
    }
    function step(ms) {
      next -= ms;
      if (next <= 0 && rockets.length < 3) { rockets.push({ x: rnd(0.06, 0.94) * w, y: h + 5, top: rnd(0.12, 0.6) * h, v: rnd(0.5, 0.75) * h / 1000 }); next = rnd(350, 1300); }
      rockets = rockets.filter(function (r) { r.y -= r.v * ms; if (r.y > r.top) return true; burst(r.x, r.top); return false; });
      var drag = Math.pow(0.9985, ms);
      sparks = sparks.filter(function (p) { p.t += ms; p.vx *= drag; p.vy = p.vy * drag + 0.00005 * ms; p.x += p.vx * ms; p.y += p.vy * ms; if (p.t - p.mark >= 32) { p.mark = p.t; p.trail.push([p.x, p.y]); if (p.trail.length > 9) p.trail.shift(); } return p.t < p.life; });
    }
    function draw() {
      // Wiped every frame, so nothing is left behind; each spark's trail is drawn from the places it has just been.
      g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      rockets.forEach(function (r) {
        g.strokeStyle = '#ffe9a8'; g.lineWidth = 1.6;
        for (var i = 0; i < 4; i++) { g.globalAlpha = 0.7 - i * 0.17; g.beginPath(); g.moveTo(r.x, r.y + i * 14); g.lineTo(r.x, r.y + i * 14 + 14); g.stroke(); }
      });
      sparks.forEach(function (p) {
        var k = Math.min(1, (1 - p.t / p.life) * 1.5) * 0.9, q = p.trail, n = q.length;
        g.strokeStyle = p.c; g.lineWidth = p.r;
        for (var i = n - 1; i > 0; i--) { g.globalAlpha = k * i / n; g.beginPath(); g.moveTo(q[i][0], q[i][1]); g.lineTo(q[i - 1][0], q[i - 1][1]); g.stroke(); }
      });
      g.globalAlpha = 1;
    }
    function frame(now) {
      if (!cv.isConnected) { window.removeEventListener('resize', size); return; }
      step(Math.min(now - (last || now), 50)); last = now; draw(); requestAnimationFrame(frame);
    }
    size(); window.addEventListener('resize', size);
    // Reduced motion asked: a few bursts drawn once, holding still.
    if (still) { for (var i = 0; i < 4; i++) burst(rnd(0.1, 0.9) * w, rnd(0.1, 0.6) * h); next = 1e9; for (var j = 0; j < 30; j++) step(20); draw(); window.removeEventListener('resize', size); return; }
    requestAnimationFrame(frame);
  }
  window.MenuMadeFireworks = fireworks;
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('img[src*="MENU-christmas-nav"]').forEach(function (img) {
      img.src = 'MENU-newyear-nav.png';
      if (img.alt) img.alt = "Menu-Made gear in New Year's gold";
    });
    if (document.body.classList.contains('mm-xmas')) fireworks(document.body, 'mm-fireworks');
    if (document.body.classList.contains('mm-xmas')) document.title = "New Year's Eve Menu with a QR Code — MENU-MADE";
    // The designs that suit either holiday: their samples with a New Year's Eve menu.
    document.querySelectorAll('.mm-holiday-designs img').forEach(function (img) {
      var name = (/(winterlights|candlelight|silvergold)\.webp/.exec(img.getAttribute('src')) || [])[1];
      if (!name) return;
      img.src = 'assets/holiday/' + name + '-ny.webp';
      img.dataset.large = 'assets/holiday/' + name + '-ny-large.webp';
    });
    // Christmas can no longer be ordered: New Year's Eve is the one choice left.
    var pick = document.querySelector('input[name="occasion"][value="newyear"]');
    if (pick) pick.checked = true;
  });
})();
