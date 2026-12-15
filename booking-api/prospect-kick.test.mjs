// ALL prospect runs stopped Dec 14, 2026 (owner: "stop prospect runs"). The worker starts nothing: no search, no sync.
// Run: node --no-warnings --test booking-api/prospect-kick.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './test-support/d1.mjs';

const { kickProspectJobs, dueSlots, SLOTS } = await import('./src/marketing/prospect-kick.js');
const at = (iso) => Date.parse(iso);

test('no prospect job is scheduled (owner, Dec 14, 2026)', async () => {
  assert.deepEqual(SLOTS, []);
  assert.deepEqual(dueSlots(at('2026-11-09T18:30:00Z')), [], 'Monday 10:30 am: nothing');
  const calls = [];
  const env = { DB: createD1(), GITHUB_DISPATCH_TOKEN: 't', GITHUB_DISPATCH_FETCH: async (url) => { calls.push(url); return new Response(null, { status: 204 }); } };
  assert.deepEqual(await kickProspectJobs(env, at('2026-11-09T18:30:00Z')), []);
  assert.equal(calls.length, 0, 'GitHub is never asked to start a prospect workflow');
});
