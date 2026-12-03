// Prospect outreach STOPPED Dec 3, 2026 (owner). The worker starts the Monday Bay Area search (since Dec 2 it feeds the
// Walk-in Routes page, not emails) and the weekday iCloud reply sync: no nationwide search and no getmenumade.com sender.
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

test('the Bay Area search (walk-in routes) and the reply sync are left: no nationwide search or sender', () => {
  assert.deepEqual(SLOTS.map((s) => s.key), ['prospects', 'drafts']);
  assert.equal(SLOTS[0].inputs, null, 'the Monday search stays Bay Area (region default)');
  const yml = readFileSync(new URL('../.github/workflows/prospect-drafts.yml', import.meta.url), 'utf8');
  assert.ok(!/send\.mjs|ZOHO_APP_PASSWORD/.test(yml), 'the workflow has no send step');
});

test('Pacific clock and due slots: Monday search from 5:23 am, the sync weekdays from 7:37 am', () => {
  assert.deepEqual(pacific(MON_1030_PST), { day: '2026-11-09', weekday: 1, minutes: 630 });
  assert.deepEqual(dueSlots(MON_1030_PST).map((s) => s.key).sort(), ['drafts', 'prospects']);
  assert.deepEqual(dueSlots(at('2026-11-09T14:00:00Z')).map((s) => s.key), ['prospects'], 'Monday 6 am: only the search');
  assert.deepEqual(dueSlots(at('2026-11-10T15:30:00Z')), [], 'Tuesday 7:30 am: nothing yet, and no search on Tuesdays');
  assert.deepEqual(dueSlots(at('2026-11-14T18:30:00Z')), [], 'nothing on Saturdays');
  assert.deepEqual(dueSlots(at('2026-11-11T02:00:00Z')), [], 'more than 6 hours late is skipped');
});

test('each slot starts once a day with no inputs', async () => {
  const { env, calls } = setup();
  assert.deepEqual((await kickProspectJobs(env, MON_1030_PST)).sort(), ['drafts', 'prospects']);
  assert.equal(calls.length, 2);
  assert.ok(calls.some((c) => /prospects\.yml\/dispatches$/.test(c.url)));
  assert.ok(calls.some((c) => /prospect-drafts\.yml\/dispatches$/.test(c.url)));
  assert.ok(calls.every((c) => !c.body.inputs));
  assert.deepEqual(await kickProspectJobs(env, MON_1030_PST + 5 * 60000), [], 'the next tick starts nothing');
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-10T18:30:00Z')), ['drafts'], 'Tuesday gets only its sync');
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
