// Depth on scroll (owner, Dec 28, 2026: "add in some dimension like parallax into the sections", then "a little
// smoother as it scrolls"). Anything with data-depth="N" moves as its section crosses the screen, up to about a third of N pixels: high
// numbers feel close, negative ones far away.
//   - Browsers with scroll-driven animations: main.css (.mm-glide) moves the layers inside the browser's own scrolling,
//     so they never lag behind it. This file only hands each layer its distance.
//   - Other browsers: moved here, easing toward the right place on every frame instead of jumping there.
// With a mouse, layers in .mm-scene also lean a little toward the pointer. Nothing moves for visitors who ask for less
// motion.
(function () {
  'use strict';
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!('IntersectionObserver' in window) || (calm && calm.matches)) return;
  var glide = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: view()') && CSS.supports('overflow: clip'));
  var groups = [].map.call(document.querySelectorAll('[data-depth-section]'), function (s) {
    return { el: s, scene: s.querySelector('.mm-scene') || s, on: false, mid: 0, at: null, mx: 0, my: 0, tx: 0, ty: 0,
      layers: [].map.call(s.querySelectorAll('[data-depth]'), function (l) { var d = Number(l.dataset.depth) || 0; l.style.setProperty('--d', d); return { el: l, d: d, lean: !!l.closest('.mm-scene') }; }) };
  });
  if (glide) document.documentElement.classList.add('mm-glide');
  var running = false, last = 0, vh = 0, k = 1;

  // Places are measured once and after the page changes size, never while scrolling.
  function measure() {
    vh = window.innerHeight; k = window.innerWidth < 621 ? .2 : .32;
    groups.forEach(function (g) { var r = g.scene.getBoundingClientRect(); g.mid = r.top + window.pageYOffset + r.height / 2; });
    wake();
  }
  function wake() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
  function frame(now) {
    var dt = last ? Math.min(50, now - last) : 16, soft = 1 - Math.exp(-dt / 110), lean = 1 - Math.exp(-dt / 160), busy = false, y = window.pageYOffset;
    last = now;
    groups.forEach(function (g) {
      if (!g.on) return;
      if (!glide) {
        var to = Math.max(-1, Math.min(1, (g.mid - y - vh / 2) / vh));
        if (g.at === null) g.at = to;
        g.at += (to - g.at) * soft; if (Math.abs(to - g.at) > .0004) busy = true; else g.at = to;
      }
      g.mx += (g.tx - g.mx) * lean; g.my += (g.ty - g.my) * lean;
      if (Math.abs(g.tx - g.mx) + Math.abs(g.ty - g.my) > .001) busy = true;
      g.layers.forEach(function (l) {
        if (!glide) l.el.style.translate = '0 ' + (g.at * l.d * k).toFixed(3) + 'px';
        if (l.lean) l.el.style.transform = 'translate3d(' + (g.mx * l.d * .07).toFixed(3) + 'px,' + (g.my * l.d * .045).toFixed(3) + 'px,0)';
      });
    });
    if (busy) requestAnimationFrame(frame); else running = false;
  }
  var see = new IntersectionObserver(function (es) { es.forEach(function (e) { groups.forEach(function (g) { if (g.el === e.target) { g.on = e.isIntersecting; if (!g.on) g.at = null; } }); }); wake(); }, { rootMargin: '20% 0px' });
  var mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  groups.forEach(function (g) {
    see.observe(g.el);
    if (!mouse) return;
    g.el.addEventListener('pointermove', function (e) { var r = g.el.getBoundingClientRect(); g.tx = (e.clientX - r.left) / r.width - .5; g.ty = Math.max(-.5, Math.min(.5, (e.clientY - vh / 2) / vh)); wake(); }, { passive: true });
    g.el.addEventListener('pointerleave', function () { g.tx = g.ty = 0; wake(); });
  });
  if (!glide) window.addEventListener('scroll', wake, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
  window.addEventListener('resize', measure); window.addEventListener('load', measure); measure();
})();
