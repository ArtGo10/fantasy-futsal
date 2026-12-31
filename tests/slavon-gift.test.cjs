const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

const original = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  module._compile(outputText, filename);
};
const router = require("../convex/http.ts").default;
if (original) require.extensions[".ts"] = original;
else delete require.extensions[".ts"];

const path = "/slavon/gift";
const origin = "https://www.fantasyfutsal.app";
const fakeGift = "https://store.steampowered.com/account/ackgift/TESTONLY?client=1&redeemer=test%40example.org";

// Exercise the registered handler in memory. No requests go to Steam.
function submit(body = "action=claim", headers = {}) {
  const [action] = router.lookup(path, "POST");
  const request = new Request("https://test.invalid" + path, {
    method: "POST",
    headers: { origin, "content-type": "application/x-www-form-urlencoded", ...headers },
    body,
  });
  return action._handler({}, request);
}

test("the gift is returned only as an uncached navigation redirect", async (t) => {
  const previous = process.env.SLAVON_STEAM_GIFT_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.SLAVON_STEAM_GIFT_URL;
    else process.env.SLAVON_STEAM_GIFT_URL = previous;
  });
  process.env.SLAVON_STEAM_GIFT_URL = fakeGift;
  assert.equal(router.lookup(path, "GET"), null);
  for (const headers of [{}, { "sec-fetch-mode": "navigate" }]) {
    const res = await submit(undefined, headers);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), fakeGift);
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.equal(await res.text(), "");
  }
  for (const res of [
    await submit(""),
    await submit("action=preview"),
    await submit(undefined, { origin: "https://example.org" }),
    await submit(undefined, { "sec-fetch-mode": "cors" }),
    await submit(undefined, { "content-type": "text/plain" }),
  ]) {
    assert.equal(res.status, 403);
    assert.equal(res.headers.has("location"), false);
  }
  for (const value of ["", "broken", fakeGift.replace(".com/", ".com.example.org/")]) {
    process.env.SLAVON_STEAM_GIFT_URL = value;
    const res = await submit();
    assert.equal(res.status, 503);
    assert.equal(res.headers.has("location"), false);
  }
});
