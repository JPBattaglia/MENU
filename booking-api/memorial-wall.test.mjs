import assert from "node:assert/strict";
import test from "node:test";
import worker from "./src/worker.js";

const real = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = real; });
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const B = "https://menu-made.com/api/memorial/";
function setup() {
  const store = new Map(); const mail = [];
  globalThis.fetch = async (_u, init) => { mail.push(JSON.parse(init.body)); return new Response("{}"); };
  const env = { RESEND_API_KEY: "k", PRODUCTION_RUNNER_SECRET: "s", OWNER_EMAIL: "owner@example.com", ASSETS: {
    put: async (k, v, o) => { store.set(k, { v, o }); },
    get: async (k) => { const x = store.get(k); return x ? { httpMetadata: x.o?.httpMetadata, text: async () => String(x.v), arrayBuffer: async () => x.v.buffer } : null; },
    list: async ({ prefix }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)) }) } };
  return { env, mail, go: (path, init) => worker.fetch(new Request(path.startsWith("http") ? path : B + path, init), env, { waitUntil() {} }) };
}
function memory(fields, photo, origin = "https://battagliatony.com") {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  if (photo) body.append("photo", new File([photo], "p.png"));
  return { method: "POST", body, headers: { Origin: origin, "CF-Connecting-IP": "1.2.3.4" } };
}
const choose = (choice) => { const body = new FormData(); body.append("choice", choice); return { method: "POST", body }; };

test("a memory waits for the owner, shows once approved, and comes down again", async () => {
  const { mail, go } = setup();
  assert.equal((await go("memory", memory({ name: "Ann <b>", relation: "Friend", email: "ann@example.com", message: "He made me laugh" }, PNG))).status, 201);
  assert.deepEqual(mail[0].to, ["owner@example.com"]);
  assert.equal(mail[0].attachments.length, 1);
  assert.ok(mail[0].html.includes("Ann &lt;b&gt;"));
  const link = mail[0].text.match(/https:\/\/menu-made\.com\/\S+/)[0];
  const id = link.match(/memory\/([^?]+)/)[1];
  const list = async () => (await (await go("memories")).json()).memories;
  assert.deepEqual(await list(), []);
  assert.equal((await go(`photo/${id}`)).status, 404);
  const review = await go(link);
  assert.equal(review.status, 200);
  assert.match(await review.text(), /Approve and show it/);
  assert.deepEqual(await list(), [], "opening the link must not approve");
  assert.equal((await go(link, choose("approve"))).status, 200);
  const shown = await list();
  assert.equal(shown.length, 1);
  assert.equal(shown[0].message, "He made me laugh");
  assert.ok(!JSON.stringify(shown).includes("ann@example.com"));
  const photo = await go(`photo/${id}`);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get("Content-Type"), "image/png");
  await go(link, choose("remove"));
  assert.deepEqual(await list(), []);
  assert.equal((await go(`photo/${id}`)).status, 404);
});
test("only the emailed link can approve, and bad memories are refused", async () => {
  const { mail, go } = setup();
  await go("memory", memory({ name: "A", message: "x" }));
  await go("memory", memory({ name: "B", message: "y" }));
  const [a, b] = mail.map((m) => new URL(m.text.match(/https:\/\/menu-made\.com\/\S+/)[0]));
  assert.equal((await go(`${a.origin}${a.pathname}`, choose("approve"))).status, 403);
  assert.equal((await go(`${a.origin}${a.pathname}${b.search}`, choose("approve"))).status, 403);
  const status = async (...args) => (await go("memory", memory(...args))).status;
  assert.equal(await status({ name: "A", message: "x" }, null, "https://evil.example"), 403);
  assert.equal(await status({ message: "x" }), 400);
  assert.equal(await status({ name: "A" }), 400);
  assert.equal(await status({ name: "A", message: "x" }, new TextEncoder().encode("<svg onload=1>")), 400);
  const sent = mail.length;
  assert.equal(await status({ name: "A", message: "x", website: "spam" }), 200);
  assert.equal(mail.length, sent);
  await status({ name: "A", message: "x" }); await status({ name: "A", message: "x" });
  assert.equal(await status({ name: "A", message: "x" }), 429);
});
