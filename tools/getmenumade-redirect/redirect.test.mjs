import test from "node:test";
import assert from "node:assert/strict";
import worker, { redirectUrl } from "./worker.js";

test("home page goes to menu-made.com tagged as print", () => {
  assert.equal(redirectUrl("https://getmenumade.com/"), "https://menu-made.com/?utm_source=getmenumade&utm_medium=print");
});

test("path and query are kept, www too", () => {
  assert.equal(redirectUrl("https://www.getmenumade.com/plans?x=1"), "https://menu-made.com/plans?x=1&utm_source=getmenumade&utm_medium=print");
});

test("a link's own utm tags win", () => {
  assert.equal(redirectUrl("https://getmenumade.com/?utm_source=walkin&utm_campaign=sf"), "https://menu-made.com/?utm_source=walkin&utm_campaign=sf");
});

test("worker answers 301 with the target", async () => {
  const res = await worker.fetch(new Request("https://getmenumade.com/holiday-menu"));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("Location"), "https://menu-made.com/holiday-menu?utm_source=getmenumade&utm_medium=print");
});
