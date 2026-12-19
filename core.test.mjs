import test from "node:test";
import assert from "node:assert/strict";
import { make, build, toPostman, fromPostman, parse } from "./core.js";
test("variable expansion, JSON and session authorization", () => {
  const r = make("New", "API", "POST", "{{host}}/users", '{"name":"{{name}}"}');
  const [url, o] = build(
    r,
    parse("host: https://example.com\nname: Maya"),
    "Bearer test",
  );
  assert.equal(url, "https://example.com/users");
  assert.equal(o.headers.get("authorization"), "Bearer test");
  assert.equal(o.credentials, "omit");
  assert.equal(JSON.parse(o.body).name, "Maya");
});
test("reject invalid JSON, unknown variables and non HTTP URLs", () => {
  for (const url of [
    "file:///etc",
    "{{missing}}",
    "https://user:pass@example.com",
  ])
    assert.throws(() => build(make("", "", "GET", url), {}));
  assert.throws(() =>
    build(make("", "", "POST", "https://example.com", "{"), {}),
  );
});
test("collection round trip omits sensitive headers", () => {
  const r = make("Read", "API", "GET", "https://example.com");
  r.headers = "Authorization: Bearer private\nAccept: text/plain";
  const data = toPostman([r]);
  assert.ok(!JSON.stringify(data).includes("private"));
  assert.equal(fromPostman(data)[0].headers, "Accept: text/plain");
});
