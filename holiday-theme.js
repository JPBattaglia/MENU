// Holiday look by date (owner, Dec 21, 2026): Christmas through Dec 25, New Year's from Dec 26 (Pacific). Loaded in the
// head before the page draws, so the page never flashes the wrong look. ?look=newyear shows the New Year's look early.
(function () {
  'use strict';
  var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  var early = false;
  try { early = new URLSearchParams(location.search).get('look') === 'newyear'; } catch (e) { /* old browser */ }
  if (!early && (today < '2026-12-26' || today >= '2027-11-01')) return;
  document.documentElement.classList.add('mm-nye');
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('img[src*="MENU-christmas-nav"]').forEach(function (img) {
      img.src = 'MENU-newyear-nav.png';
      if (img.alt) img.alt = "Menu-Made gear in New Year's gold";
    });
    if (document.body.classList.contains('mm-xmas')) document.title = "New Year's Eve Menu with a QR Code — MENU-MADE";
    // Christmas can no longer be ordered: New Year's Eve is the one choice left.
    var pick = document.querySelector('input[name="occasion"][value="newyear"]');
    if (pick) pick.checked = true;
  });
})();
