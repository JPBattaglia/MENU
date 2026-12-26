// The 15-minute call calendar on contact.html (owner, Dec 24, 2026). Open times come from /api/calls/times; asking for
// one holds it, and the visitor hears by email once the owner confirms (booking-api/src/booking/calls.js).
(() => {
  'use strict';
  const form = document.getElementById('callForm');
  if (!form) return;
  const $ = id => document.getElementById(id);
  const status = $('callStatus'), fields = $('callFields'), daysBox = $('callDays'), timesBox = $('callTimes'), submit = $('callSubmit');
  const FALLBACK = 'The calendar isn’t available right now. Please call (415) 937-0669 or send the form on this page.';
  let days = [], day = '', start = '', id = '', sending = false;
  const say = text => { status.textContent = text; };
  const dayText = (value, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(value + 'T12:00:00Z'));

  function choice(name, value, lines, checked, pick) {
    const wrap = document.createElement('label');
    wrap.className = 'call-choice';
    const input = document.createElement('input');
    input.type = 'radio'; input.name = name; input.value = value; input.checked = checked;
    input.addEventListener('change', () => pick(value));
    const text = document.createElement('span');
    lines.forEach(part => { const line = document.createElement('span'); line.textContent = part; text.append(line, ' '); });
    wrap.append(input, text);
    return wrap;
  }
  function drawTimes() {
    const found = days.find(d => d.day === day);
    timesBox.replaceChildren(...found.times.map(t => choice('callTime', t.start, [t.label], t.start === start, value => { start = value; say(''); })));
  }
  function pickDay(value) { day = value; start = ''; drawTimes(); }
  async function load() {
    try {
      const response = await fetch('/api/calls/times', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error('unavailable');
      days = data.days.filter(d => d.times.length);
      if (!days.length) throw new Error('full');
      if (!days.some(d => d.day === day)) day = days[0].day;
      start = '';
      daysBox.replaceChildren(...days.map(d => choice('callDay', d.day, [dayText(d.day, { weekday: 'short' }), dayText(d.day, { month: 'short', day: 'numeric' })], d.day === day, pickDay)));
      drawTimes();
      fields.hidden = false;
      return true;
    } catch { fields.hidden = true; say(FALLBACK); return false; }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    if (!start) { say('Please pick a time.'); timesBox.querySelector('input')?.focus(); return; }
    if (!form.reportValidity()) return;
    if ($('callPhone').value.replace(/\D/g, '').length < 10) { say('Please enter a phone number with its area code.'); $('callPhone').focus(); return; }
    sending = true; submit.disabled = true; submit.textContent = 'Sending…';
    id = id || crypto.randomUUID();
    const value = key => $(key).value.trim();
    try {
      const response = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, start, name: value('callName'), business: value('callBusiness'), phone: value('callPhone'), email: value('callEmail'), notes: value('callNotes'), website: $('callWebsite').value }) });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.ok) {
        fields.hidden = true;
        say(`Thanks. We’re holding ${data.when} for you and will email you to confirm.`);
        return;
      }
      id = '';
      if (data.reason === 'taken') { if (await load()) say('Someone just took that time. Please pick another.'); }
      else if (response.status === 429) say('That’s a lot of requests for today. Please call (415) 937-0669 instead.');
      else if (response.status === 400) say('Please check your name, phone and email.');
      else say('That didn’t send. Please try again, or call (415) 937-0669.');
    } catch { say('That didn’t send. Please check your connection and try again.'); }
    finally { sending = false; submit.disabled = false; submit.textContent = 'Request this time'; }
  });
  load().then(ok => { if (ok) say(''); });
})();
