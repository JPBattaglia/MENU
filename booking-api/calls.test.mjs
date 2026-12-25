import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './test-support/d1.mjs';
import { mmWorkerWithBooking as worker } from './src/worker.js';
import { ownerEmailAddress } from './src/lib/config.js';
import { allTimes, callUrl, pacificInstant, INVITE_KIND, OWNER_KIND } from './src/booking/calls.js';

const CLIENT = 'client@example.com';
const setup = () => {
  const mails = [];
  const env = { DB: createD1(), RESEND_API_KEY: 'x', PRODUCTION_RUNNER_SECRET: 'secret' };
  const real = globalThis.fetch;
  globalThis.fetch = async (_url, init) => { mails.push(JSON.parse(init.body)); return Response.json({ id: 'm' }); };
  const waits = [];
  const call = async (path, init) => { const r = await worker.fetch(new Request('https://menu-made.com' + path, init), env, { waitUntil: p => waits.push(p) }); await Promise.all(waits); return r; };
  const ask = (over = {}, ip = '1.1.1.1', origin = 'https://menu-made.com') => call('/api/calls', { method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: crypto.randomUUID(), start: allTimes()[1].times[0], name: 'Client <b>', business: 'Example Client', phone: '(415) 555-0100', email: CLIENT, notes: '', website: '', ...over }) });
  return { env, mails, call, ask, done: () => { globalThis.fetch = real; } };
};
const local = url => url.replace('https://menu-made.com', '');
const answer = value => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `answer=${value}` });

test('times are Pacific on both sides of a clock change, on weekdays, from the next day, without holidays', () => {
  assert.equal(pacificInstant('2027-01-04', 9), '2027-01-04T17:00:00.000Z');
  assert.equal(pacificInstant('2027-07-06', 15), '2027-07-06T22:00:00.000Z');
  const days = allTimes(Date.parse('2026-12-25T04:00:00Z')).map(d => d.day);
  assert.equal(days[0], '2026-12-28');
  for (const closed of ['2026-12-31', '2027-01-01', '2027-01-02']) assert.ok(!days.includes(closed));
  assert.equal(days.length, 15);
});

test('a time can be held once; the owner confirms by button, not by opening the link; the caller gets the event', async () => {
  const t = setup();
  try {
    const id = crypto.randomUUID(), start = allTimes()[1].times[0];
    assert.equal((await t.ask({ id })).status, 201);
    assert.equal((await t.ask({ id })).status, 200, 'a retry is the same request');
    assert.equal(t.mails.length, 2);
    assert.equal(t.mails[0].to[0], ownerEmailAddress(t.env)); assert.equal(t.mails[1].to[0], CLIENT);
    assert.doesNotMatch(t.mails[0].html, /Client <b>/); assert.doesNotMatch(t.mails[1].html, /Your account/);
    const second = await t.ask({}, '2.2.2.2');
    assert.equal(second.status, 409); assert.equal((await second.json()).reason, 'taken');
    assert.ok(!(await (await t.call('/api/calls/times')).text()).includes(start));
    const link = local(await callUrl(t.env, id, OWNER_KIND));
    assert.match(await (await t.call(link)).text(), /Confirm the call/);
    assert.equal((await t.env.DB.prepare('SELECT status FROM mm_calls').first()).status, 'REQUESTED');
    const invite = local(await callUrl(t.env, id, INVITE_KIND, '/invite.ics'));
    assert.equal((await t.call(invite)).status, 404, 'no event before it is confirmed');
    assert.match(await (await t.call(link, answer('confirm'))).text(), /Call confirmed/);
    await t.call(link, answer('decline'));
    assert.equal((await t.env.DB.prepare('SELECT status FROM mm_calls').first()).status, 'CONFIRMED');
    assert.equal(t.mails.length, 3); assert.match(t.mails[2].subject, /^Confirmed/);
    const ics = await (await t.call(invite)).text();
    assert.match(ics, /BEGIN:VEVENT/); assert.match(ics, /TRIGGER:-PT15M/); assert.ok(!ics.includes(CLIENT));
    assert.equal((await t.call(local(await callUrl(t.env, id, INVITE_KIND)))).status, 403, "the caller's link can't answer");
  } finally { t.done(); }
});

test('declining opens the time again and tells the caller', async () => {
  const t = setup();
  try {
    const id = crypto.randomUUID();
    await t.ask({ id });
    await t.call(local(await callUrl(t.env, id, OWNER_KIND)), answer('decline'));
    assert.match(t.mails[2].subject, /another time/);
    assert.equal((await t.ask({}, '2.2.2.2')).status, 201);
  } finally { t.done(); }
});

test('bad details, made-up times, other sites, bots and floods are refused', async () => {
  const t = setup();
  try {
    assert.equal((await t.ask({ phone: '555' })).status, 400);
    assert.equal((await t.ask({ email: 'nope' })).status, 400);
    assert.equal((await t.ask({ website: 'spam' })).status, 400);
    assert.equal((await t.ask({ start: '2030-01-01T03:00:00.000Z' })).status, 409);
    assert.equal((await t.ask({}, '1.1.1.1', 'https://other.example')).status, 403);
    const times = allTimes()[2].times;
    for (let i = 0; i < 3; i++) assert.equal((await t.ask({ start: times[i] })).status, 201);
    assert.equal((await t.ask({ start: times[3] })).status, 429);
  } finally { t.done(); }
});
