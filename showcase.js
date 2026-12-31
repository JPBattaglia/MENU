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
  // The 15 menu designs (owner, Dec 30, 2026): sample menus in samples/menus/, pictures from tools/menu-showcase/make.mjs.
  var MENUS = [
    ['sitebistro', 'Bistro', 'A teal banner, with dishes as cards.', '#12a594'],
    ['sitenight', 'Night Market', 'Black and gold, with giant poster type.', '#ffb000'],
    ['pop', 'Café Pop', 'A pink wavy header and sticker boards.', '#ff5c9a'],
    ['trattoria', 'Trattoria', 'A deep red banner and dotted price lines.', '#b4472b'],
    ['coastal', 'Coastal', 'Navy and sand, with a wave under the name.', '#2f86c4'],
    ['neon', 'Neon', 'A glowing sign and neon-edged boards.', '#ff3fa4'],
    ['fresh', 'Fresh', 'Bright and friendly, with rounded cards.', '#2e9d3a'],
    ['sitenoren', 'Noren', 'Rice paper, ink and vermilion waves.', '#c8402f'],
    ['farmhouse', 'Farmhouse', 'Kraft paper and framed chalkboards.', '#c98a4b'],
    ['lounge', 'Lounge', 'Plum and brass, with the name in an arch.', '#c19a5b'],
    ['taproom', 'Taproom', 'Bottle green and brass tap boards.', '#c9a227'],
    ['sitefine', 'Fine Dining', 'Quiet ivory, with centered courses.', '#b99a63'],
    ['garden', 'Garden', 'Deep green leaves and rounded cards.', '#3f8f5c'],
    ['diner', 'Diner', 'A checkered edge, red banners and price tags.', '#d63a3a'],
    ['yours', 'Original', 'The colors and type of your own printed menu.', '#7fae8d']
  ];
  // data-showcase="menus" shows the menus; any other showcase shows the websites.
  var KINDS = {
    sites: { list: DESIGNS, pics: 'assets/designs/', page: function (k) { return 'samples/' + k + '/index.html'; }, desk: function (n) { return 'Sample cafe website in the ' + n + ' design'; }, phone: 'Its menu page on a phone' },
    menus: { list: MENUS, pics: 'assets/menu-designs/', page: function (k) { return 'samples/menus/' + k + '.html'; }, desk: function (n) { return 'Sample cafe menu in the ' + n + ' design'; }, phone: 'The same menu on a phone' }
  };
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function start(root) {
    var kind = KINDS[root.getAttribute('data-showcase')] || KINDS.sites, list = kind.list;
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
      index = (i + list.length) % list.length; ticket++;
      var d = list[index];
      swap(desk, kind.pics + d[0] + '-desktop.webp', kind.desk(d[1]));
      swap(phone, kind.pics + d[0] + '-phone.webp', kind.phone);
      root.style.setProperty('--show-accent', d[3]);
      name.textContent = d[1]; blurb.textContent = d[2]; open.href = kind.page(d[0]);
      if (count) count.textContent = (index + 1) + ' of ' + list.length;
      picks.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.design === d[0])); });
      keepInRow();
      plan();
    }
    // Where the names are one row to swipe (tablets and phones), the row follows the design on screen, unless the visitor
    // moved the row in the last 10 seconds. Only the row moves, never the page.
    var row = root.querySelector('.mm-show-picks'), touched = 0;
    if (row) ['touchstart', 'wheel', 'pointerdown'].forEach(function (t) { row.addEventListener(t, function () { touched = Date.now(); }, { passive: true }); });
    function keepInRow() {
      if (!row || row.scrollWidth - row.clientWidth < 4 || Date.now() - touched < 10000) return;
      var on = row.querySelector('[aria-pressed="true"]'); if (!on) return;
      row.scrollTo({ left: on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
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
        list.some(function (d, i) { if (d[0] !== b.dataset.design) return false; show(i); return true; });
        var stage = root.querySelector('.mm-show-stage'), top = stage.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * .6) stage.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      });
    });
    root.style.setProperty('--show-accent', list[0][3]);
    setPlaying(playing); root.classList.add('is-ready');
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; plan(); }, { threshold: .25 }).observe(root.querySelector('.mm-show-stage'));
    else { visible = true; plan(); }
  }
  [].forEach.call(document.querySelectorAll('[data-showcase]'), start);
})();
