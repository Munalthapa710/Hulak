import test from "node:test";
import assert from "node:assert/strict";
import { make, build, toPostman, fromPostman, parse } from "./core.js";
test("saved request identifiers survive collection export and cannot silently collide", () => {
  const a = make("Read", "Fixture", "GET", "https://example.org");
  const b = make("Call", "Fixture", "GET", "https://example.org");
  b.preScript = 'await pm.execution.runRequest("' + a.id + '")';
  const collection = toPostman([a, b]);
  const [copy, caller] = fromPostman(collection);
  assert.equal(copy.id, a.id);
  assert.ok(caller.preScript.includes(copy.id));
  assert.throws(() => fromPostman(collection, [a]), /Duplicate request ID/);
});
test("collection, folder and request scripts import in order, remain unarmed and round-trip", async () => {
  const event = (exec, listen = "prerequest") => ({ listen, script: { exec } });
  const [r] = fromPostman({
    info: { name: "Test" },
    event: [event(["outer()"])],
    item: [
      {
        name: "Folder",
        event: [event("folder()")],
        item: [
          {
            name: "Call",
            request: { method: "GET", url: "https://example.org" },
            event: [
              event(["inner()"]),
              event("test()", "test"),
              { ...event("skip()"), disabled: true },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(r.preScript, "outer()\n;\nfolder()\n;\ninner()");
  assert.equal(r.postScript, "test()");
  assert.equal((await import("./scripting.js")).isArmed(r, "pre"), false);
  const [copy] = fromPostman(toPostman([r]));
  assert.equal(copy.preScript, r.preScript);
  assert.equal(copy.postScript, r.postScript);
});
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
