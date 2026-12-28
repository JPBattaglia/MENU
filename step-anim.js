// Plays the three moving step pictures on the home page (main.css .mm-anim) while they are on screen, with a Pause
// button. Visitors who ask for less motion get the finished pictures, still.
(function () {
  'use strict';
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!('IntersectionObserver' in window) || (calm && calm.matches)) return;
  [].forEach.call(document.querySelectorAll('[data-step-anims]'), function (box) {
    var see = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('is-seen', e.isIntersecting); }); }, { threshold: .25 });
    [].forEach.call(box.querySelectorAll('.mm-anim'), function (a) { see.observe(a); });
    box.classList.add('mm-playing');
    var b = document.createElement('button'); b.type = 'button'; b.className = 'mm-an-pause'; b.textContent = 'Pause animation';
    b.addEventListener('click', function () { b.textContent = box.classList.toggle('mm-playing') ? 'Pause animation' : 'Play animation'; });
    box.insertAdjacentElement('afterend', b);
  });
})();
