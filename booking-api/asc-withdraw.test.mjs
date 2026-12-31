import test from "node:test";
import assert from "node:assert/strict";
import { withdraw } from "./scripts/asc-withdraw.mjs";

const apple = (state) => {
  const calls = [];
  const call = async (method, path, body) => {
    calls.push([method, path.split("?")[0], body?.data?.attributes?.canceled]);
    if (path.startsWith("/apps?")) return { data: [{ id: "1", attributes: { bundleId: "a.b" } }] };
    if (path.includes("appStoreVersions")) return { data: [{ id: "v", attributes: { appStoreState: state.now } }] };
    if (method === "PATCH") { state.now = "DEVELOPER_REJECTED"; return {}; }
    return { data: [{ id: "s" }] };
  };
  return { call, calls };
};
test("a version waiting for review is taken out", async () => {
  const a = apple({ now: "WAITING_FOR_REVIEW" });
  assert.deepEqual(await withdraw(a.call, "a.b", "1.0.7", async () => {}), { withdrawn: true, state: "DEVELOPER_REJECTED" });
  assert.deepEqual(a.calls.find((c) => c[0] === "PATCH"), ["PATCH", "/reviewSubmissions/s", true]);
});
test("a version in review or live is never touched", async () => {
  for (const now of ["IN_REVIEW", "READY_FOR_SALE"]) {
    const a = apple({ now });
    assert.deepEqual(await withdraw(a.call, "a.b", "1.0.7", async () => {}), { withdrawn: false, state: now });
    assert.ok(!a.calls.some((c) => c[0] === "PATCH"));
  }
});
