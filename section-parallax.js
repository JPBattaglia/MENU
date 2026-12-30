// Photo sections (.mm-para in main.css): loads each photo when its section is close, and moves it on scroll in browsers
// without scroll-driven animations. Everywhere else the browser moves it by itself. Nothing moves for visitors who ask
// for less motion.
(function () {
  'use strict';
  var all = [].slice.call(document.querySelectorAll('.mm-para'));
  if (!all.length) return;
  if (!('IntersectionObserver' in window)) { all.forEach(function (s) { s.classList.add('is-near'); }); return; }
  var near = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-near'); near.unobserve(e.target); } }); }, { rootMargin: '900px 0px' });
  all.forEach(function (s) { near.observe(s); });

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (calm.matches || (window.CSS && CSS.supports && CSS.supports('animation-timeline: view()'))) return;
  var waiting = false;
  function move() {
    waiting = false;
    var vh = window.innerHeight, a = window.innerWidth <= 620 ? .12 : .17;
    // Read every place first, then write, so scrolling never waits on layout.
    var y = all.map(function (s) {
      var r = s.getBoundingClientRect();
      return r.bottom < -vh || r.top > 2 * vh ? null : Math.max(-1, Math.min(1, 1 - 2 * (r.bottom / (vh + r.height)))) * a * (vh + r.height);
    });
    all.forEach(function (s, i) { if (y[i] !== null) s.style.setProperty('--para-y', y[i].toFixed(1) + 'px'); });
  }
  function ask() { if (!waiting) { waiting = true; requestAnimationFrame(move); } }
  window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask); window.addEventListener('load', ask); ask();
})();
