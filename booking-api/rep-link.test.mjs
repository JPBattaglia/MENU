// The rep mode link (Dec 28, 2026): doesn't expire, can be canceled, and older links keep working until then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRepCheck, REP_DAYS, handleRepOpen, isRep, repEnds, repUrl } from './src/marketing/rep-link.js';
import { signLinkToken } from './src/lib/links.js';

const make = () => { const settings = {}; return { settings, PRODUCTION_RUNNER_SECRET: 'test-secret', DB: { prepare: () => ({ bind: (key) => ({ first: async () => key in settings ? { value: settings[key] } : null }) }) } }; };
const keyOf = async (env) => new URL(await repUrl(env)).searchParams.get('rep');
const check = async (env, rep) => (await handleRepCheck(new Request('https://menu-made.com/api/menu-preview/rep-check', { method: 'POST', body: JSON.stringify({ rep }) }), env)).json();

test('the link lasts, and opens a page with no analytics that saves the key', async () => {
  const env = make(), key = await keyOf(env);
  assert.ok(JSON.parse(Buffer.from(key.split('.')[0], 'base64url')).e > Date.now() / 1000 + 50 * 365 * 86400);
  assert.equal(await isRep(env, key), true);
  const res = await handleRepOpen(new Request(await repUrl(env)), env), html = await res.text();
  assert.equal(res.status, 200);
  assert.ok(html.includes(`setItem("mm-rep","${key}")`));
  assert.doesNotMatch(html, /gtag|fbq|<script[^>]+src/);
  assert.equal(res.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.match(res.headers.get('Set-Cookie'), /^mm_rep=.+; HttpOnly; Secure; SameSite=Lax$/);
});

test('raising the version cancels every link that is out there', async () => {
  const env = make(), old = await keyOf(env), older = await signLinkToken(env, { kind: 'menu-rep', id: 'owner', ttlDays: 120 });
  assert.equal(await isRep(env, older), true, 'links from before Dec 28 still work');
  env.settings.rep_link_version = '2';
  assert.equal(await isRep(env, old), false);
  assert.equal(await isRep(env, older), false);
  assert.deepEqual(await check(env, old), { ok: true, rep: false });
  assert.equal(await isRep(env, await keyOf(env)), true);
  assert.equal((await handleRepOpen(new Request(`https://menu-made.com/api/menu-preview/rep?rep=${old}`), env)).status, 410);
});

test('nothing else opens rep mode: made-up keys, script in the address, other signed links, preview tokens', async () => {
  const env = make(), key = await keyOf(env);
  const other = await signLinkToken(env, { kind: 'something-else', id: 'owner-1', ttlDays: 5 });
  for (const bad of ['', 'x', `${key}x`, '"</script><script>alert(1)</script>', other, 'a'.repeat(36), null, {}]) assert.equal(await isRep(env, bad), false, String(bad));
  const html = await (await handleRepOpen(new Request('https://menu-made.com/api/menu-preview/rep?rep=%22%3C/script%3E'), env)).text();
  assert.doesNotMatch(html, /mm-rep|"<\/script>/);
});

test('if the setting cannot be read, the check says so instead of turning rep mode off', async () => {
  const env = make(), key = await keyOf(env); env.DB = { prepare() { throw new Error('down'); } };
  assert.equal(await isRep(env, key), false);
  assert.equal((await handleRepCheck(new Request('https://menu-made.com/', { method: 'POST', body: JSON.stringify({ rep: key }) }), env)).status, 503);
});

test('rep previews last 10 days, and their pages give the end date', () => {
  assert.equal(REP_DAYS, 10);
  assert.equal(repEnds('Free preview: no QR code, ends in 3 days. A private preview, ends in 21 days.', '2027-01-08T05:30:00.000Z'), 'Free preview: no QR code, ends Jan 7. A private preview, ends Jan 7.');
});
