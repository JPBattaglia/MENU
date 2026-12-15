// Dec 14, 2026 (owner): only the Monday Bay Area search runs (it feeds the Walk-in Routes page). No outreach, no reply sync.
// Run: node --no-warnings --test booking-api/prospect-kick.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './test-support/d1.mjs';

const { kickProspectJobs, dueSlots, SLOTS } = await import('./src/marketing/prospect-kick.js');
const at = (iso) => Date.parse(iso);

test('only the Monday Bay Area search (walk-in routes) is scheduled', () => {
  assert.deepEqual(SLOTS.map((s) => s.key), ['prospects']);
  assert.equal(SLOTS[0].inputs, null, 'Bay Area (region default)');
  assert.deepEqual(dueSlots(at('2026-11-09T18:30:00Z')).map((s) => s.key), ['prospects'], 'Monday 10:30 am');
  assert.deepEqual(dueSlots(at('2026-11-10T18:30:00Z')), [], 'nothing on Tuesdays');
});

test('the search starts once on Monday', async () => {
  const calls = [];
  const DB = createD1();
  DB.raw.exec(readFileSync(new URL('./migrations/0021_guest_app_engagement.sql', import.meta.url), 'utf8'));
  const env = { DB, GITHUB_DISPATCH_TOKEN: 't', GITHUB_DISPATCH_FETCH: async (url) => { calls.push(url); return new Response(null, { status: 204 }); } };
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-09T18:30:00Z')), ['prospects']);
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-09T18:35:00Z')), [], 'not twice');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /prospects\.yml\/dispatches$/);
});
