// Prospect outreach STOPPED Dec 3, 2026 (owner). The worker starts only the weekday iCloud reply sync now: no prospect
// searches and no getmenumade.com sender.
// Run: node --no-warnings --test booking-api/prospect-kick.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './test-support/d1.mjs';

const { kickProspectJobs, dueSlots, pacific, SLOTS } = await import('./src/marketing/prospect-kick.js');

// Pacific Standard Time is UTC-8 in November.
const at = (iso) => Date.parse(iso);
const MON_1030_PST = at('2026-11-09T18:30:00Z');

function setup(status = 204) {
  const calls = [];
  const DB = createD1();
  DB.raw.exec(readFileSync(new URL('./migrations/0021_guest_app_engagement.sql', import.meta.url), 'utf8'));
  const env = {
    DB, GITHUB_DISPATCH_TOKEN: 'test-token',
    GITHUB_DISPATCH_FETCH: async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(null, { status }); }
  };
  return { env, calls };
}

test('only the reply sync is left: no prospect search, nationwide search or sender', () => {
  assert.deepEqual(SLOTS.map((s) => s.key), ['drafts']);
  const yml = readFileSync(new URL('../.github/workflows/prospect-drafts.yml', import.meta.url), 'utf8');
  assert.ok(!/send\.mjs|ZOHO_APP_PASSWORD/.test(yml), 'the workflow has no send step');
});

test('Pacific clock and due slots: the sync runs weekdays from 7:37 am', () => {
  assert.deepEqual(pacific(MON_1030_PST), { day: '2026-11-09', weekday: 1, minutes: 630 });
  assert.deepEqual(dueSlots(MON_1030_PST).map((s) => s.key), ['drafts']);
  assert.deepEqual(dueSlots(at('2026-11-09T15:30:00Z')), [], 'not before 7:37');
  assert.deepEqual(dueSlots(at('2026-11-14T18:30:00Z')), [], 'nothing on Saturdays');
  assert.deepEqual(dueSlots(at('2026-11-11T02:00:00Z')), [], 'more than 6 hours late is skipped');
});

test('the sync starts once a day with no inputs', async () => {
  const { env, calls } = setup();
  assert.deepEqual(await kickProspectJobs(env, MON_1030_PST), ['drafts']);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /prospect-drafts\.yml\/dispatches$/);
  assert.deepEqual(calls[0].body, { ref: 'master' });
  assert.deepEqual(await kickProspectJobs(env, MON_1030_PST + 5 * 60000), [], 'the next tick starts nothing');
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-10T18:30:00Z')), ['drafts'], 'Tuesday gets its own sync');
});

test('a refused start is retried after 15 minutes, and nothing runs without the token', async () => {
  const { env, calls } = setup(500);
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-11T18:30:00Z')), []);
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-11T18:35:00Z')), []);
  assert.equal(calls.length, 1, 'no retry within 15 minutes');
  await kickProspectJobs(env, at('2026-11-11T18:46:00Z'));
  assert.equal(calls.length, 2);
  assert.deepEqual(await kickProspectJobs({ DB: env.DB }, at('2026-11-12T18:30:00Z')), []);
});
