// Depth on scroll (owner, Dec 28, 2026: "add in some dimension like parallax into the sections"). Anything with
// data-depth="N" moves up to N pixels as its section crosses the screen: high numbers feel close, negative ones far
// away. With a mouse, layers inside .mm-scene also lean a little toward the pointer. Only sections on screen are moved,
// and nothing moves for visitors who ask for less motion.
(function () {
  'use strict';
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!('IntersectionObserver' in window) || (calm && calm.matches)) return;
  var groups = [].map.call(document.querySelectorAll('[data-depth-section]'), function (s) {
    return { el: s, on: false, mx: 0, my: 0, tx: 0, ty: 0, layers: [].map.call(s.querySelectorAll('[data-depth]'), function (l) { return { el: l, d: Number(l.dataset.depth) || 0, scene: !!l.closest('.mm-scene') }; }) };
  });
  var asked = false;
  function ask() { if (!asked) { asked = true; requestAnimationFrame(draw); } }
  function draw() {
    asked = false;
    var h = window.innerHeight, small = window.innerWidth < 621 ? .55 : 1, again = false;
    var at = groups.map(function (g) { if (!g.on) return 0; var r = (g.el.querySelector('.mm-scene') || g.el).getBoundingClientRect(); return Math.max(-1, Math.min(1, (r.top + r.height / 2 - h / 2) / h)); });
    groups.forEach(function (g, i) {
      if (!g.on) return;
      g.mx += (g.tx - g.mx) * .12; g.my += (g.ty - g.my) * .12;
      if (Math.abs(g.tx - g.mx) + Math.abs(g.ty - g.my) > .004) again = true;
      g.layers.forEach(function (l) {
        var x = l.scene ? g.mx * l.d * .22 : 0, y = at[i] * l.d * small + (l.scene ? g.my * l.d * .14 : 0);
        l.el.style.translate = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
      });
    });
    if (again) ask();
  }
  var see = new IntersectionObserver(function (es) { es.forEach(function (e) { groups.forEach(function (g) { if (g.el === e.target) g.on = e.isIntersecting; }); }); ask(); }, { rootMargin: '15% 0px' });
  groups.forEach(function (g) {
    see.observe(g.el);
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      g.el.addEventListener('pointermove', function (e) { var r = g.el.getBoundingClientRect(); g.tx = (e.clientX - r.left) / r.width - .5; g.ty = (e.clientY - r.top) / r.height - .5; ask(); });
      g.el.addEventListener('pointerleave', function () { g.tx = g.ty = 0; ask(); });
    }
  });
  window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask);
})();
