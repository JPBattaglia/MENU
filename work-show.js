// Our Work: each project's site scrolls down inside its computer and phone while it is on screen, rests, then goes back
// up (owner, Dec 28, 2026). Pause stops it, and it never starts for visitors who ask for less motion.
(function () {
  'use strict';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  [].forEach.call(document.querySelectorAll('[data-project]'), function (root) {
    var imgs = [].slice.call(root.querySelectorAll('.mm-show-screen img')), pause = root.querySelector('[data-project-pause]');
    var playing = !still, visible = false, down = false, timer = null;
    function far(img) { return Math.max(0, img.offsetHeight - img.parentNode.clientHeight); }
    function secs(img) { return Math.max(3, Math.min(14, far(img) / 90)); }
    function step() {
      clearTimeout(timer); if (!playing || !visible) return;
      if (imgs.some(function (i) { return !i.complete || !i.naturalWidth; })) { timer = setTimeout(step, 400); return; }
      down = !down; var longest = 0;
      imgs.forEach(function (img) {
        var t = down ? secs(img) : 1.6; longest = Math.max(longest, t);
        img.style.transitionDuration = '.6s, ' + t + 's'; img.style.transform = 'translateY(' + (down ? -far(img) : 0) + 'px)';
      });
      timer = setTimeout(step, longest * 1000 + 1800);
    }
    // Holds the pictures exactly where they are.
    function hold() { clearTimeout(timer); imgs.forEach(function (img) { var now = getComputedStyle(img).transform; img.style.transitionDuration = '0s, 0s'; img.style.transform = now; }); down = false; }
    function label() { pause.textContent = playing ? 'Pause' : 'Play'; pause.setAttribute('aria-label', pause.getAttribute('aria-label').replace(/^(Pause|Play)/, pause.textContent)); }
    pause.addEventListener('click', function () { playing = !playing; label(); if (playing) step(); else hold(); });
    label();
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) {
      var on = e[e.length - 1].isIntersecting; if (on === visible) return; visible = on;
      if (on) timer = setTimeout(step, 1200); else if (playing) hold();
    }, { threshold: .35 }).observe(root.querySelector('.mm-show-stage'));
  });
})();
