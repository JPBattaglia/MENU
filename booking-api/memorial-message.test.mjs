import assert from "node:assert/strict";
import test from "node:test";
import { handleMemorialMessage, MAX_TOTAL } from "./src/memorial/message.js";
import worker from "./src/worker.js";

function setup(status = 200) {
  const store = new Map(); const mail = [];
  const env = { RESEND_API_KEY: "k", OWNER_EMAIL: "owner@example.com", ASSETS: {
    put: async (k, v) => { store.set(k, v); },
    list: async ({ prefix, delimiter }) => {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix));
      return delimiter ? { objects: [], delimitedPrefixes: [...new Set(keys.map((k) => prefix + k.slice(prefix.length).split("/")[0] + "/"))] } : { objects: keys };
    } } };
  globalThis.fetch = async (_url, init) => { mail.push(JSON.parse(init.body)); return new Response("{}", { status }); };
  return { env, store, mail };
}
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
function post(fields, files = [], origin = "https://battagliatony.com") {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  for (const [name, bytes] of files) body.append("files", new File([bytes], name));
  return new Request("https://menu-made.com/api/memorial/message", { method: "POST", body, headers: { Origin: origin, "CF-Connecting-IP": "1.2.3.4" } });
}
const real = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = real; });

test("a message with files is stored privately and emailed with attachments, through the worker route", async () => {
  const { env, store, mail } = setup();
  const res = await worker.fetch(post({ firstName: "Marty", email: "m@example.com", message: "<b>Fair winds</b>" }, [["ship.png", PNG], ["a.txt", new TextEncoder().encode("hi")]]), env, { waitUntil() {} });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://battagliatony.com");
  assert.deepEqual(mail[0].to, ["owner@example.com"]);
  assert.equal(mail[0].reply_to, "m@example.com");
  assert.deepEqual(mail[0].attachments.map((a) => a.filename), ["ship.png", "a.txt"]);
  assert.equal(mail[0].attachments[0].content, Buffer.from(PNG).toString("base64"));
  assert.ok(mail[0].html.includes("&lt;b&gt;Fair winds") && mail[0].html.includes('content="light dark"'));
  assert.ok([...store.keys()].every((k) => k.startsWith("private/memorial/")));
});
test("refuses other sites, disguised files, bad emails, empty and oversized messages", async () => {
  const { env, mail } = setup();
  const status = async (r) => (await handleMemorialMessage(r, env)).status;
  assert.equal(await status(post({ message: "x" }, [], "https://evil.example")), 403);
  assert.equal(await status(post({ message: "x" }, [["run.exe", PNG]])), 400);
  assert.equal(await status(post({ message: "x" }, [["photo.jpg", PNG]])), 400);
  assert.equal(await status(post({ message: "x", email: "nope" })), 400);
  assert.equal(await status(post({ firstName: "A" })), 400);
  assert.equal(await status(post({ message: "x" }, Array.from({ length: 6 }, () => ["a.png", PNG]))), 400);
  assert.equal(await status(post({ message: "x" }, [["a.txt", new Uint8Array(MAX_TOTAL + 1).fill(65)]])), 413);
  assert.equal(mail.length, 0);
});
test("robots are dropped quietly, visitors are limited to 5 an hour, and a failed email is reported", async () => {
  const { env, mail } = setup();
  assert.equal((await handleMemorialMessage(post({ message: "x", website: "spam" }), env)).status, 200);
  assert.equal(mail.length, 0);
  const now = new Date("2026-12-30T05:00:00Z");
  for (let i = 0; i < 5; i++) assert.equal((await handleMemorialMessage(post({ message: "x" }), env, now)).status, 201);
  assert.equal((await handleMemorialMessage(post({ message: "x" }), env, now)).status, 429);
  const broken = setup(500);
  assert.equal((await handleMemorialMessage(post({ message: "x" }), broken.env)).status, 503);
});
