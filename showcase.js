// The website designs, shown as a computer and a phone (owner, Dec 28, 2026). Each design is a real sample site in
// samples/<key>/; the pictures come from tools/site-showcase/make.mjs. The page scrolls inside the computer, then the
// next design comes up. It stops when a design is picked, on Pause, off screen, and never starts for visitors who ask
// for less motion.
(function () {
  'use strict';
  var DESIGNS = [
    ['bistro', 'Bistro', 'A clean split layout with big photos.', '#12a594'],
    ['night', 'Night Market', 'Dark and loud, with huge type.', '#ffb000'],
    ['pop', 'Café Pop', 'Playful pastels and wavy edges.', '#ff5c9a'],
    ['trattoria', 'Trattoria', 'Warm and classic, with serif type.', '#b4472b'],
    ['coastal', 'Coastal', 'Sand and navy, with the menu down the side.', '#2f86c4'],
    ['neon', 'Neon', 'A glowing sign after dark.', '#ff3fa4'],
    ['fresh', 'Fresh', 'Bright and friendly, with rounded cards.', '#2e9d3a'],
    ['studio', 'Noren', 'Rice paper, ink and vermilion.', '#c8402f'],
    ['farmhouse', 'Farmhouse', 'Handmade feel, on paper.', '#c98a4b'],
    ['lounge', 'Lounge', 'Dark and elegant, with an arched photo.', '#c19a5b'],
    ['taproom', 'Taproom', 'A crest sign with the hours up front.', '#c9a227'],
    ['fine', 'Fine Dining', 'Quiet, refined and full of space.', '#b99a63']
  ];
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function start(root) {
    var desk = root.querySelector('.mm-show-desktop .mm-show-screen'), phone = root.querySelector('.mm-show-phone .mm-show-screen');
    var name = root.querySelector('[data-show-name]'), blurb = root.querySelector('[data-show-blurb]'), open = root.querySelector('[data-show-open]');
    var count = root.querySelector('[data-show-count]'), pause = root.querySelector('[data-show-pause]');
    var picks = [].slice.call(root.querySelectorAll('[data-design]'));
    var index = 0, playing = !still, visible = false, timer = null, scrollTimer = null, ticket = 0;

    // Puts a picture in a screen over the one before it, which goes once the new one has faded in.
    function swap(screen, src, alt) {
      var img = new Image(); img.alt = alt; img.className = 'is-next';
      var mine = ticket;
      img.onload = function () {
        if (mine !== ticket) return;
        var old = [].slice.call(screen.querySelectorAll('img'));
        screen.appendChild(img); void img.offsetWidth; img.classList.remove('is-next');
        setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, still ? 0 : 650);
      };
      img.src = src;
    }
    function show(i) {
      index = (i + DESIGNS.length) % DESIGNS.length; ticket++;
      var d = DESIGNS[index];
      swap(desk, 'assets/designs/' + d[0] + '-desktop.webp', 'Sample cafe website in the ' + d[1] + ' design');
      swap(phone, 'assets/designs/' + d[0] + '-phone.webp', 'Its menu page on a phone');
      root.style.setProperty('--show-accent', d[3]);
      name.textContent = d[1]; blurb.textContent = d[2]; open.href = 'samples/' + d[0] + '/index.html';
      if (count) count.textContent = (index + 1) + ' of ' + DESIGNS.length;
      picks.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.design === d[0])); });
      plan();
    }
    function scrollDown(screen) {
      var img = screen.lastElementChild; if (!img) return;
      var far = img.offsetHeight - screen.clientHeight;
      if (far > 4) { img.style.transitionDuration = '.6s, ' + Math.min(4.2, 1.2 + far / 160) + 's'; img.style.transform = 'translateY(' + -far + 'px)'; }
    }
    function plan() {
      clearTimeout(timer); clearTimeout(scrollTimer);
      if (!playing || !visible) return;
      scrollTimer = setTimeout(function () { scrollDown(desk); scrollDown(phone); }, 1700);
      timer = setTimeout(function () { show(index + 1); }, 7200);
    }
    function setPlaying(on) {
      playing = on; pause.textContent = on ? 'Pause' : 'Play'; pause.setAttribute('aria-label', on ? 'Pause the designs' : 'Play the designs');
      plan();
    }
    pause.addEventListener('click', function () { setPlaying(!playing); });
    [].forEach.call(root.querySelectorAll('[data-show-step]'), function (b) { b.addEventListener('click', function () { setPlaying(false); show(index + Number(b.dataset.showStep)); }); });
    picks.forEach(function (b) {
      b.addEventListener('click', function () {
        setPlaying(false);
        DESIGNS.some(function (d, i) { if (d[0] !== b.dataset.design) return false; show(i); return true; });
        var stage = root.querySelector('.mm-show-stage'), top = stage.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * .6) stage.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      });
    });
    root.style.setProperty('--show-accent', DESIGNS[0][3]);
    setPlaying(playing); root.classList.add('is-ready');
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; plan(); }, { threshold: .25 }).observe(root.querySelector('.mm-show-stage'));
    else { visible = true; plan(); }
  }
  [].forEach.call(document.querySelectorAll('[data-showcase]'), start);
})();
