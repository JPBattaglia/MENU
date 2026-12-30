// Free site generator preview (owner, Nov 5, 2026). Uploads the menu the same way checkout does (stored, no emails),
// then asks the worker to build the site. booking-api/src/marketing/website-preview.js holds the limits.
// Rep mode (a signed link from the owner's email, kept on this device by menu-preview.js) skips the limits.
(() => {
  'use strict';
  const form = document.getElementById('siteTryForm');
  if (!form) return;
  // A plan that hosts a website (Pro or Max) starts here (owner, Nov 8 and Dec 29, 2026): keep it on this device so the
  // checkout that "Choose this site" opens has it ready (start.js reads mm-site-then).
  const then = new URLSearchParams(location.search).get('then');
  if (then && then.length < 400) {
    try { localStorage.setItem('mm-site-then', JSON.stringify({ q: then, at: Date.now() })); } catch { /* storage off */ }
    const q = new URLSearchParams(then);
    const names = { MENU_PRO: 'MΞNU Pro plan', BUNDLE_PREMIUM: 'MΞNU Max plan', BUNDLE_PRO: 'Pro plan', WEBSITE_CARE: 'Website Care' };
    const label = q.get('custom') ? 'your own plan' : (names[q.get('plan')] || 'your plan');
    const note = document.createElement('p');
    note.className = 'mm-try-rep';
    note.textContent = q.get('claim')
      ? `Pick your website here. Your plan hosts it${q.get('free') === '1' ? ', and building it is included' : ''}.`
      : `Step 1: pick your site here. Your ${label} comes with it to checkout.`;
    form.prepend(note);
  }
  const $ = id => document.getElementById(id);
  const status = $('siteTryStatus');
  const button = $('siteTryBtn');
  const API = window.MenuMadeCatalog?.API || '';
  let busy = false;
  let upload = null; // { key, requestId } so a retry doesn't upload the same file twice
  let rep = new URLSearchParams(location.search).get('rep') || '';
  try { if (rep) localStorage.setItem('mm-rep', rep); else rep = localStorage.getItem('mm-rep') || ''; } catch { /* storage off */ }
  if (!rep && new URLSearchParams(location.search).get('rep-off') === '1') {
    const off = document.createElement('p');
    off.className = 'mm-try-rep';
    off.textContent = 'Rep mode is off on this device. Open your newest rep link from your email to turn it on.';
    form.prepend(off);
  }
  if (rep) {
    const label = form.querySelector('label[for="site_email"]');
    if (label) label.textContent = 'Email (we send you the link)';
    $('site_email').required = false;
    const note = document.createElement('p');
    note.className = 'mm-try-rep';
    note.textContent = 'Rep mode is on for this device.';
    form.prepend(note);
    // A canceled or expired link turns itself off here, so "Rep mode is on" is never shown when it isn't (owner, Dec 28, 2026).
    fetch(`${API}/api/menu-preview/rep-check`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rep }) })
      .then(r => r.ok ? r.json() : null).then(r => {
        if (r?.rep !== false) return;
        try { localStorage.removeItem('mm-rep'); } catch { /* storage off */ }
        location.replace(location.pathname + '?rep-off=1#try-free');
      }).catch(() => { /* offline: leave it as it is */ });
    // General mode (owner, Dec 5, 2026), rep mode only for now: a business that isn't food or drink gets its site
    // built from its own website, with what it offers (services, programs, classes) where the menu would be.
    const fileLabel = form.querySelector('label[for="site_file"]'), linkLabel = form.querySelector('label[for="site_link"]');
    if (fileLabel && linkLabel) {
      const pick = document.createElement('div');
      pick.innerHTML = '<label for="site_kind">Kind of business</label><select id="site_kind"><option value="food">Food or drink (built from a menu)</option><option value="services">Any other business (built from its website)</option></select>';
      fileLabel.before(...pick.childNodes);
      const linkText = linkLabel.innerHTML;
      const linkHolder = $('site_link').placeholder;
      $('site_kind').addEventListener('change', () => {
        const other = $('site_kind').value === 'services';
        fileLabel.hidden = $('site_file').hidden = other;
        linkLabel.innerHTML = other ? 'Their website' : linkText;
        $('site_link').placeholder = other ? 'www.theirplace.org' : linkHolder;
        const current = form.querySelector('label[for="site_current"]');
        if (current) current.hidden = $('site_current').hidden = other;
      });
    }
  }
  // Full site (owner, Dec 5, 2026; open to everyone Dec 8, 2026): every page in their website's menu, rebuilt in all
  // 12 designs. Home, Menu, About and Contact are included in $299; each extra page is $50 at checkout.
  const currentInput = $('site_current');
  if (currentInput) {
    const full = document.createElement('label');
    full.className = 'mm-full-opt';
    full.innerHTML = rep
      ? '<input type="checkbox" id="site_full"> Full site: rebuild every page in their website\'s menu (a few minutes; about 2 to 4 cents of AI a page)'
      : '<input type="checkbox" id="site_full"><span>Full site: rebuild every page of my current website too <small>(takes a few minutes; Home, Menu, About and Contact are included, each extra page is $50)</small></span>';
    currentInput.after(full);
  }
  const generalMode = () => Boolean(rep) && $('site_kind')?.value === 'services';
  // Full site: one short request per step (plan, then a few pages at a time) until every page is built.
  async function buildFullSite(result, website) {
    const link = `<a class="btn ghost" href="${esc(result.url)}" target="_blank" rel="noopener">Open the 4-page version<span class="mm-sr"> (opens in a new tab)</span></a>`;
    if (!website) { say(rep ? `The 4-page site is ready, but the full site needs their website. ${link}` : `Your 4-page site is ready. For the full site, add your current website above. ${link}`, true); return; }
    stopWait();
    let step = null, tries = 0;
    while (true) {
      say(step ? `Building the full site: ${step.done + step.failed.length} of ${step.total} pages read…` : 'Building the full site: reading their website\'s menu…');
      const response = await fetch(`${API}/api/website-preview/fullsite/${result.token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(rep ? { rep } : {}), website }) }).catch(() => null);
      const answer = await response?.json().catch(() => null);
      if (!answer?.ok) {
        if (++tries < 3 && (!response || response.status >= 500)) { await new Promise((r) => setTimeout(r, 3000)); continue; }
        say(`${esc(answer?.error || 'The full site stopped partway.')} ${link}`, true); return;
      }
      tries = 0; step = answer;
      if (answer.stage === 'finished') break;
    }
    const missed = step.failed.length ? ` ${step.failed.length} page${step.failed.length === 1 ? '' : 's'} couldn't be read: ${esc(step.failed.join(', '))}.` : '';
    const extra = rep ? '' : ` When you choose your design: $299 plus $50 for each of the ${step.done} extra page${step.done === 1 ? '' : 's'}, $${299 + 50 * step.done} in all.`;
    say(`Full site ready: ${step.done} ${rep ? 'of their' : 'of your'} pages plus Home, About and Contact.${missed}${extra} <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Show the full site<span class="mm-sr"> (opens in a new tab)</span></a>`);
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
  // Google Ads "free preview" conversion (owner, Nov 19, 2026): counted once per new preview a visitor makes.
  // Rep-mode demos, sandbox tests and a reopened (reused) preview are not counted. gtag is absent when the visitor
  // has Do Not Track / Global Privacy Control on, so nothing is sent then.
  const countPreview = (result, requestId) => {
    if (rep || window.MenuMadeSandbox === true || result?.reused) return;
    // Meta Pixel "Lead" = a new free preview (owner, Nov 23, 2026); no-op until the pixel is set up.
    window.mmMeta?.('Lead', { content_name: 'website_preview' }, requestId ? 'preview-' + requestId : undefined);
    if (typeof window.gtag !== 'function') return;
    try { window.gtag('event', 'conversion', { send_to: 'AW-18554819883/zfRWCLDyxLsdEKuq0I9F', transaction_id: String(requestId || '') }); } catch { /* ads blocked */ }
  };
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // A pasted menu link also says where their website is (its logo, photos and details are read from there).
  const siteOf = link => { try { const u = new URL(/^https?:/i.test(link.trim()) ? link.trim() : 'https://' + link.trim()); return /\.(pdf|jpe?g|png|webp)$/i.test(u.pathname) && /cdn|images|static|cloudfront|amazonaws/i.test(u.hostname) ? '' : u.origin; } catch { return ''; } };
  // No menu (owner, Dec 2, 2026): a bar or venue with no food menu (catering, buyouts) still gets its site, built from
  // its website with private events where the menu would be. When a link turns up no menu, the build just carries on
  // without one ("it should just bypass the menu if it can't find one").
  const NO_MENU = /couldn.t find a menu|no menu on it/i;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const business = $('site_business').value.trim();
    const email = $('site_email').value.trim() || (rep ? 'info@menu-made.com' : '');
    let file = $('site_file').files[0];
    // No menu file (Nov 19, 2026): the menu is looked for at the menu link, or else on the current website.
    const link = $('site_link')?.value.trim() || $('site_current').value.trim();
    if (!business) { say('Add your business name.', true); $('site_business').focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Add an email address we can send the link to.', true); $('site_email').focus(); return; }
    // A likely typo (gmial.com, .con) is pointed out once; tapping again sends it as typed (Nov 16, 2026).
    const typo = !rep && window.MenuMadeDocuments?.emailTypo?.(email);
    if (typo && form.dataset.typoWarned !== email) { form.dataset.typoWarned = email; say(`Did you mean <strong>${esc(typo)}</strong>? Fix the email, or tap again to use it as typed.`, true); $('site_email').focus(); return; }
    const general = generalMode();
    if (general) file = null;
    if (general && !$('site_link')?.value.trim()) { say('Add their website.', true); $('site_link').focus(); return; }
    if (!file && !link) { say('Choose your menu file (a Word document, a PDF or a photo), or paste a link to your menu.', true); $('site_file').focus(); return; }
    if (file && !/\.(docx|pdf|png|jpe?g|webp)$/i.test(file.name)) { say(/\.doc$/i.test(file.name) ? 'That is an older Word file (.doc). In Word, choose Save As and pick Word Document (.docx) or PDF, then try again.' : 'Previews work from a Word document (.docx), a PDF or a photo (PNG, JPEG or WebP).', true); return; }
    let withoutMenu = false;
    busy = true; button.disabled = true; button.textContent = general ? 'Reading their website…' : file ? 'Sending your menu…' : 'Finding your menu…';
    if (!general) showWait(file ? ['Sending your menu…'] : ['Opening your link…', 'Finding your menu on the page…'], file ? 'a few seconds' : 'up to half a minute');
    try {
      if (general) withoutMenu = true;
      else if (!file) {
        try { file = await window.MenuMadeDocuments.fromLink(link); } catch (error) {
          if (!(NO_MENU.test(error?.message || '') && siteOf(link))) throw error;
          withoutMenu = true;
        }
        if (!withoutMenu) showWait(['Sending your menu…'], 'a few seconds');
      }
      if (withoutMenu) upload = null;
      else window.MenuMadeDocuments.validate(file);
      const key = withoutMenu ? '' : [business, email.toLowerCase(), await window.MenuMadeDocuments.fingerprint(file)].join('|');
      if (!withoutMenu && (!upload || upload.key !== key)) {
        const requestId = crypto.randomUUID();
        await window.MenuMadeDocuments.send({ type: 'inquiry', purpose: 'checkout', service: 'Other project', name: business, business, email,
          notes: 'Free website preview', website: $('site_hp').value, requestId }, file);
        upload = { key, requestId };
      }
      button.textContent = 'Building your website…';
      showWait([withoutMenu ? (general ? 'Reading their website…' : 'Reading your website…') : 'Reading your menu…', 'Writing your pages…', 'Building your website in every design…', 'Almost there…'], 'usually about a minute');
      window.MenuMadeFunnel?.track?.('website_preview_start');
      const response = await fetch(API + '/api/website-preview/create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(withoutMenu ? { no_menu: true } : { request_id: upload.requestId }), ...(general ? { kind: 'services' } : {}), email, business, phone: $('site_phone').value, address: $('site_address').value,
          hours: $('site_hours').value, website: general ? $('site_link').value.trim() : $('site_current').value.trim() || siteOf($('site_link')?.value || ''), city: $('site_city')?.value || '', tracking: window.MenuMadeFunnel?.tracking?.() || {}, ...(rep ? { rep } : {}), ...(window.MenuMadeSandbox === true ? { sandbox: true, sandbox_token: window.MenuMadeSandboxToken } : {}) })
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok && result.url) {
        window.MenuMadeFunnel?.track?.('website_preview_ready');
        countPreview(result, upload?.requestId || result.token);
        if ($('site_full')?.checked) { await buildFullSite(result, general ? $('site_link').value.trim() : $('site_current').value.trim() || siteOf($('site_link')?.value || '')); return; }
        if (rep) say(`Ready in ${esc(result.seconds ?? '?')} seconds. <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Show my website<span class="mm-sr"> (opens in a new tab)</span></a> The link is emailed too.`);
        else say(`Your website preview is ready. <a class="btn primary" href="${esc(result.url)}" target="_blank" rel="noopener">Open my website<span class="mm-sr"> (opens in a new tab)</span></a> We’ve emailed you the link too.`);
        return;
      }
      if (result?.used && result.start) { say(`${esc(result.error)} <a class="btn ghost" href="${esc(result.start)}">Start my order</a>`, true); return; }
      if (response.status === 410 || response.status === 404) upload = null;
      say(esc(result?.error || 'Something went wrong making your preview. Please try again.'), true);
    } catch (error) {
      say(esc(error?.message || 'Something went wrong. Please try again.'), true);
    } finally {
      stopWait();
      busy = false; button.disabled = false; button.textContent = 'Generate my site';
    }
  });
})();
