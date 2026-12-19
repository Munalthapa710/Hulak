import assert from "node:assert/strict";
import test from "node:test";
import { applyAuthorization, hasAuthorization } from "./authorization.js";
import { expand } from "./variables.js";

const bearer = { type: "bearer", token: "{{token}}" };
const vars = {
  token: "example",
  name: "X-Client-Key",
  key: "demo +?&",
  username: "Māyā",
  password: "admin:test",
};
function prepare(auth, collectionAuth) {
  const url = new URL("https://api.example.org/users?limit=3&client=old");
  const headers = new Headers({ Accept: "application/json" });
  applyAuthorization(url, headers, auth, collectionAuth, (s) =>
    expand(s, vars),
  );
  return { url, headers };
}
test("Request auth inherits collection by default and No Auth opts out", () => {
  assert.equal(
    prepare(undefined, bearer).headers.get("authorization"),
    "Bearer example",
  );
  assert.equal(
    prepare({ type: "inherit" }, bearer).headers.get("authorization"),
    "Bearer example",
  );
  assert.equal(hasAuthorization(undefined, bearer), true);
  const none = { type: "none" };
  assert.equal(hasAuthorization(none, bearer), false);
  assert.equal(prepare(none, bearer).headers.has("Authorization"), false);
  assert.equal(prepare().headers.get("Accept"), "application/json");
});
test("Basic uses UTF-8, preserves password colons and rejects ambiguous usernames", () => {
  const basic = {
    type: "basic",
    username: "{{username}}",
    password: "{{password}}",
  };
  assert.equal(
    prepare(basic, bearer).headers.get("authorization"),
    "Basic " + Buffer.from("Māyā:admin:test").toString("base64"),
  );
  assert.throws(() => prepare({ ...basic, username: "a:b" }), /colon/);
});
test("API keys resolve name and value and replace duplicate query keys", () => {
  const auth = { type: "apiKey", name: "{{name}}", value: "{{key}}" };
  assert.equal(prepare(auth).headers.get("x-client-key"), vars.key);
  const { url, headers } = prepare({
    ...auth,
    location: "query",
    name: "client",
  });
  assert.deepEqual(url.searchParams.getAll("client"), [vars.key]);
  assert.equal(url.searchParams.get("limit"), "3");
  assert.equal(headers.has("x-client-key"), false);
  assert.throws(() => prepare({ ...auth, name: "Cookie" }), /browser/);
});
test("Custom and legacy authorization work without disclosing invalid values in errors", () => {
  const custom = { type: "custom", value: "Token {{token}}" };
  for (const auth of [custom, custom.value])
    assert.equal(prepare(auth).headers.get("authorization"), "Token example");
  assert.throws(
    () => prepare({ ...custom, value: "private\r\ninvalid" }),
    (e) => !e.message.includes("private"),
  );
  assert.throws(() => prepare({ type: "bearer" }), /bearer token/);
  assert.throws(
    () => prepare({ type: "bearer", token: "{{missing}}" }),
    /Missing variable/,
  );
});
