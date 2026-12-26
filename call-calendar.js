// The 15-minute call calendar on contact.html (owner, Dec 24, 2026). Open times come from /api/calls/times; asking for
// one holds it, and the visitor hears by email once the owner confirms (booking-api/src/booking/calls.js).
(() => {
  'use strict';
  const form = document.getElementById('callForm');
  if (!form) return;
  const $ = id => document.getElementById(id);
  const status = $('callStatus'), fields = $('callFields'), dayBox = $('callDay'), timeBox = $('callTime'), submit = $('callSubmit');
  const FALLBACK = 'The calendar isn’t available right now. Please call (415) 937-0669 or send the form on this page.';
  let days = [], day = '', start = '', id = '', sending = false;
  const say = text => { status.textContent = text; };
  const dayText = (value, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(value + 'T12:00:00Z'));

  // Date and time are two dropdowns side by side (owner, Dec 25, 2026); the first line of each is its label.
  // Each item is [value, text, section]: dates by week, times by morning and afternoon (dropdowns.js draws them).
  function fill(select, label, items, chosen) {
    const sections = new Map();
    items.forEach(([value, text, section]) => {
      if (!sections.has(section)) { const group = document.createElement('optgroup'); group.label = section; sections.set(section, group); }
      sections.get(section).append(new Option(text, value));
    });
    select.replaceChildren(new Option(label, ''), ...sections.values());
    select.value = chosen;
  }
  function weekOf(value) {
    const monday = new Date(value + 'T12:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return 'Week of ' + dayText(monday.toISOString().slice(0, 10), { month: 'short', day: 'numeric' });
  }
  function drawTimes() {
    const found = days.find(d => d.day === day);
    fill(timeBox, 'Time *', found ? found.times.map(t => [t.start, t.label, /AM/i.test(t.label) ? 'Morning' : 'Afternoon']) : [], start);
    timeBox.disabled = !found;
  }
  dayBox.addEventListener('change', () => { day = dayBox.value; start = ''; say(''); drawTimes(); });
  timeBox.addEventListener('change', () => { start = timeBox.value; say(''); });
  async function load() {
    try {
      const response = await fetch('/api/calls/times', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error('unavailable');
      days = data.days.filter(d => d.times.length);
      if (!days.length) throw new Error('full');
      if (!days.some(d => d.day === day)) day = '';
      start = '';
      fill(dayBox, 'Date *', days.map(d => [d.day, dayText(d.day, { weekday: 'short', month: 'short', day: 'numeric' }), weekOf(d.day)]), day);
      drawTimes();
      fields.hidden = false;
      return true;
    } catch { fields.hidden = true; say(FALLBACK); return false; }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    if (!start) { say(day ? 'Please pick a time.' : 'Please pick a date.'); (day ? timeBox : dayBox).focus(); return; }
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
