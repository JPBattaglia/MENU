// Free Online Menu + QR preview (Nov 4, 2026). Uploads the menu the same way checkout does (stored, no emails), then
// asks the worker to build the preview. booking-api/src/marketing/public-preview.js holds the limits.
// The Holiday Menu page (holiday-menu.html, Nov 10, 2026) uses the same form with a Christmas / New Year's Eve choice:
// its preview shows the holiday designs and "Make it live" goes to the Holiday Menu checkout.
(() => {
  'use strict';
  const form = document.getElementById('tryForm');
  if (!form) return;
  const $ = id => document.getElementById(id);
  const status = $('tryStatus');
  const button = $('tryBtn');
  const API = window.MenuMadeCatalog?.API || '';
  let busy = false;
  let upload = null; // { key, requestId } so a retry doesn't upload the same file twice

  // Rep mode (owner, Nov 5, 2026): /online-menu?rep=<signed link from the owner's email>. For showing a business its
  // own phone menu during a visit: their email is optional (blank = the link goes to the Menu-made inbox) and the
  // public limits don't apply. The link is kept on this device so a home-screen shortcut keeps working.
  const params = new URLSearchParams(location.search);
  let rep = params.get('rep') || '';
  // The link emailed after an order for both holidays (?occasion=...) is the buyer's own upload, never a rep visit.
  const buyerLink = /^(christmas|newyear)$/.test(params.get('occasion') || '');
  try { if (rep) localStorage.setItem('mm-rep', rep); else if (!buyerLink) rep = localStorage.getItem('mm-rep') || ''; } catch { /* storage off */ }
  if (rep) {
    form.classList.add('is-rep');
    const label = form.querySelector('label[for="try_email"]');
    if (label) label.textContent = 'Email (we send you the link)';
    $('try_email').required = false;
    const fine = form.querySelector('.mm-try-fine');
    if (fine) fine.textContent = 'Rep mode: no limits for you. Take a photo of their menu or upload the PDF.';
    const intro = document.createElement('p');
    intro.className = 'mm-try-rep';
    intro.textContent = 'Rep mode is on for this device.';
    form.prepend(intro);
    // A canceled or expired link turns itself off here, so "Rep mode is on" is never shown when it isn't (owner, Dec 28, 2026).
    fetch(`${API}/api/menu-preview/rep-check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rep }) })
      .then(r => r.ok ? r.json() : null).then(r => {
        if (r?.rep !== false) return;
        try { localStorage.removeItem('mm-rep'); } catch { /* storage off */ }
        location.replace(location.pathname + '?rep-off=1#try-free');
      }).catch(() => { /* offline: leave it as it is */ });
  } else if (params.get('rep-off') === '1') {
    const off = document.createElement('p');
    off.className = 'mm-try-rep';
    off.textContent = 'Rep mode is off on this device. Open your newest rep link from your email to turn it on.';
    form.prepend(off);
  }

  const say = (html, isError = false) => { stopWait(); status.innerHTML = html; status.classList.toggle('is-error', isError); };

  // Loading animation while the preview is made (owner, Nov 12, 2026): the MΞNU gear turning, what is happening now,
  // and the seconds so far, so the wait never looks stuck. Returns a stop function; say() then replaces it.
  let waitTimer = null;
  const stopWait = () => { if (waitTimer) { clearInterval(waitTimer); waitTimer = null; } };
  const showWait = (steps, expect) => {
    stopWait();
    const started = Date.now();
    status.classList.remove('is-error');
    status.innerHTML = '<span class="mm-wait"><img class="mm-wait-gear" src="MENU=.png" alt="" width="56" height="56">'
      + '<span class="mm-wait-text"><strong class="mm-wait-step"></strong><span class="mm-wait-time"></span></span></span>';
    const step = status.querySelector('.mm-wait-step'), time = status.querySelector('.mm-wait-time');
    const tick = () => {
      const s = Math.floor((Date.now() - started) / 1000);
      step.textContent = steps[Math.min(steps.length - 1, Math.floor(s / 15))];
      time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${expect}. Keep this page open.`;
    };
    tick();
    waitTimer = setInterval(tick, 1000);
  };
  // Holiday picker: the "which menu now" question shows only for Both; ?occasion=newyear (the link emailed after a
  // both-holidays order) picks that holiday.
  {
    const first = document.getElementById('occasionFirst');
    const wanted = params.get('occasion');
    const pick = form.querySelector(`input[name="occasion"][value="${wanted === 'newyear' || wanted === 'christmas' ? wanted : ''}"]`);
    if (pick) pick.checked = true;
    const sync = () => { if (first) first.hidden = form.querySelector('input[name="occasion"]:checked')?.value !== 'both'; };
    form.querySelectorAll('input[name="occasion"]').forEach(input => input.addEventListener('change', sync));
    sync();
  }
  // Google Ads "free preview" conversion (owner, Nov 19, 2026): counted once per new preview a visitor makes.
  // Rep-mode demos, sandbox tests and a reopened (reused) preview are not counted. gtag is absent when the visitor
  // has Do Not Track / Global Privacy Control on, so nothing is sent then.
  const countPreview = (result, requestId) => {
    if (rep || window.MenuMadeSandbox === true || result?.reused) return;
    // Meta Pixel "Lead" = a new free preview (owner, Nov 23, 2026); no-op until the pixel is set up.
    window.mmMeta?.('Lead', { content_name: 'menu_preview' }, requestId ? 'preview-' + requestId : undefined);
    if (typeof window.gtag !== 'function') return;
    try { window.gtag('event', 'conversion', { send_to: 'AW-18554819883/zfRWCLDyxLsdEKuq0I9F', transaction_id: String(requestId || '') }); } catch { /* ads blocked */ }
  };
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const business = $('try_business').value.trim();
    const email = $('try_email').value.trim() || (rep ? 'info@menu-made.com' : '');
    let file = $('try_file').files[0];
    const link = $('try_link')?.value.trim() || '';
    // Holiday picker: "Both: $89" (owner, Nov 12, 2026) uploads one holiday's menu now; the choice rides to checkout
    // in this browser (start.js reads mm-holiday-both), where it can still be ticked or unticked.
    let occasion = form.querySelector('input[name="occasion"]:checked')?.value || '';
    const both = occasion === 'both';
    if (both) occasion = form.querySelector('input[name="occasion_first"]:checked')?.value || 'christmas';
    if (occasion) { try { if (both) localStorage.setItem('mm-holiday-both', '1'); else localStorage.removeItem('mm-holiday-both'); } catch { /* storage off */ } }
    if (!business) { say('Add your business name.', true); $('try_business').focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Add an email address we can send the link to.', true); $('try_email').focus(); return; }
    // A likely typo (gmial.com, .con) is pointed out once; tapping again sends it as typed (Nov 16, 2026).
    const typo = !rep && window.MenuMadeDocuments?.emailTypo?.(email);
    if (typo && form.dataset.typoWarned !== email) { form.dataset.typoWarned = email; say(`Did you mean <strong>${esc(typo)}</strong>? Fix the email, or tap again to use it as typed.`, true); $('try_email').focus(); return; }
    if (!file && !link) { say('Choose your menu file (a PDF or a photo), or paste a link to your menu.', true); $('try_file').focus(); return; }
    if (file && !/\.(docx|pdf|png|jpe?g|webp)$/i.test(file.name)) { say(/\.doc$/i.test(file.name) ? 'That is an older Word file (.doc). In Word, choose Save As and pick Word Document (.docx) or PDF, then try again.' : 'Previews work from a Word document (.docx), a PDF or a photo (PNG, JPEG or WebP).', true); return; }
    busy = true; button.disabled = true; button.textContent = file ? 'Sending your menu…' : 'Finding your menu…';
    showWait(file ? ['Sending your menu…'] : ['Opening your link…', 'Finding your menu on the page…'], file ? 'a few seconds' : 'up to half a minute');
    try {
      // A link and no file (Nov 19, 2026): the menu is found at the link and sent on as if it had been chosen.
      if (!file) { file = await window.MenuMadeDocuments.fromLink(link); showWait(['Sending your menu…'], 'a few seconds'); }
      window.MenuMadeDocuments.validate(file);
      const key = [business, email.toLowerCase(), occasion, await window.MenuMadeDocuments.fingerprint(file)].join('|');
      if (!upload || upload.key !== key) {
        const requestId = crypto.randomUUID();
        await window.MenuMadeDocuments.send({ type: 'inquiry', purpose: 'checkout', service: 'Other project', name: business, business, email,
          notes: occasion ? 'Free holiday menu preview' : 'Free menu preview', website: $('try_website').value, requestId }, file);
        upload = { key, requestId };
      }
      button.textContent = 'Reading your menu…';
      showWait(['Reading your menu…', 'Finding the sections, dishes and prices…', 'Drawing your menu in every design…', 'Almost there…'], 'usually about a minute');
      window.MenuMadeFunnel?.track?.('menu_preview_start');
      const response = await fetch(API + '/api/menu-preview/create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: upload.requestId, email, business, tracking: window.MenuMadeFunnel?.tracking?.() || {}, ...(rep ? { rep } : {}), ...(window.MenuMadeSandbox === true ? { sandbox: true, sandbox_token: window.MenuMadeSandboxToken } : {}), ...(occasion ? { occasion } : {}), ...(both ? { both: true } : {}) })
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok && result.url) {
        window.MenuMadeFunnel?.track?.('menu_preview_ready');
        countPreview(result, upload.requestId);
        if (rep) say(`Ready in ${esc(result.seconds ?? '?')} seconds. <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Show my menu<span class="mm-sr"> (opens in a new tab)</span></a> The link is emailed too.`);
        else if (result.reused) say(`You already have a preview of this menu. <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Open my menu<span class="mm-sr"> (opens in a new tab)</span></a>`);
        else say(`Your preview is ready. <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Open my menu<span class="mm-sr"> (opens in a new tab)</span></a> We’ve emailed you the link too.`);
        return;
      }
      if (result?.used && result.start) {
        say(`${esc(result.error)} <a class="btn ghost" href="${esc(result.start)}">Start my order</a>`, true);
        return;
      }
      if (response.status === 410 || response.status === 404) upload = null;
      say(esc(result?.error || 'Something went wrong making your preview. Please try again.'), true);
    } catch (error) {
      say(esc(error?.message || 'Something went wrong. Please try again.'), true);
    } finally {
      stopWait();
      busy = false; button.disabled = false; button.textContent = 'Generate menu';
    }
  });
})();
