import assert from "node:assert/strict";
import test from "node:test";
import { handleHappyDonutForm } from "./src/client-forms/happy-donut.js";
import worker from "./src/worker.js";

const real = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = real; });
function setup({ status = 200, to = "shop@example.com" } = {}) {
  const store = new Map(); const mail = [];
  globalThis.fetch = async (_u, init) => { mail.push(JSON.parse(init.body)); return new Response("{}", { status }); };
  return { store, mail, env: { RESEND_API_KEY: "k", DB: { prepare: () => ({ first: async () => (to ? { value: to } : null) }) }, ASSETS: {
    put: async (k, v) => { store.set(k, v); },
    list: async ({ prefix }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)) }) } } };
}
function post(fields, origin = "https://myhappydonut.com") {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  return new Request("https://menu-made.com/api/client-form/happy-donut", { method: "POST", body, headers: { Origin: origin, "CF-Connecting-IP": "1.2.3.4" } });
}
test("a message goes to the shop, with Reply going to the customer", async () => {
  const { env, mail, store } = setup();
  const res = await worker.fetch(post({ fname: "Ann", email_address: "ann@example.com", service: "Catering", message: "<i>3 dozen</i>" }), env, { waitUntil() {} });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://myhappydonut.com");
  assert.deepEqual(mail[0].to, ["shop@example.com"]);
  assert.equal(mail[0].reply_to, "ann@example.com");
  assert.match(mail[0].subject, /Catering.*Ann/);
  assert.ok(mail[0].html.includes("&lt;i&gt;3 dozen"));
  assert.equal(store.size, 1);
});
test("bad requests are refused, robots dropped, and limits and failures reported", async () => {
  const { env, mail } = setup();
  const status = async (r, e = env) => (await handleHappyDonutForm(r, e, new Date("2026-12-30T05:00:00Z"))).status;
  assert.equal(await status(post({ message: "x" }, "https://evil.example")), 403);
  assert.equal(await status(post({ fname: "x" })), 400);
  assert.equal(await status(post({ message: "x", email_address: "nope" })), 400);
  assert.equal(await status(post({ message: "x", website: "spam" })), 200);
  assert.equal(mail.length, 0);
  for (let i = 0; i < 5; i++) assert.equal(await status(post({ message: "x" })), 201);
  assert.equal(await status(post({ message: "x" })), 429);
  assert.equal(await status(post({ message: "x" }), setup({ to: null }).env), 503);
  assert.equal(await status(post({ message: "x" }), setup({ status: 500 }).env), 503);
});
