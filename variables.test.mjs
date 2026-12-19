import test from "node:test";
import assert from "node:assert/strict";
import { values, expand, checkRows, importedRows, curl } from "./variables.js";
import { build, make } from "./core.js";
const rows = ["Global", "Collection", "Environment"].map((scope, i) => ({
  scope,
  target: ["", "Users", "Dev"][i],
  key: "baseurl",
  value: "https://host" + i + ".test",
  enabled: true,
}));
test("Environment overrides collection and global, disabled entries fall through", () => {
  checkRows(rows);
  assert.equal(values(rows, "Users", "Dev").baseurl, rows[2].value);
  assert.equal(values(rows, "Users", "Other").baseurl, rows[1].value);
  assert.equal(values(rows, "Posts", "Other").baseurl, rows[0].value);
  assert.equal(
    values(
      [...rows.slice(0, 2), { ...rows[2], enabled: false }],
      "Users",
      "Dev",
    ).baseurl,
    rows[1].value,
  );
  assert.throws(() => checkRows([...rows, rows[0]]));
  assert.throws(() => checkRows([{ ...rows[0], key: "api_key" }], true));
});
test("dynamic, nested and missing variables", () => {
  const vars = { ...values(rows, "Users", "Dev"), api: "{{baseurl}}/v1" };
  assert.equal(expand("{{api}}/users", vars), "https://host2.test/v1/users");
  assert.match(expand("{{$guid}}", vars), /^[a-f0-9-]{36}$/);
  assert.match(expand("{{$timestamp}}", vars), /^\d+$/);
  assert.throws(() => expand("{{a}}", { a: "{{a}}" }), /Circular/);
  assert.throws(() => expand("{{x}}", vars), /Missing/);
  const req = make("Users", "Users", "POST", "{{api}}", '{"id":"{{$guid}}"}');
  req.headers = "X-Host: {{baseurl}}";
  const [url, o] = build(req, vars, undefined, {
    type: "bearer",
    token: "{{baseurl}}",
  });
  assert.equal(o.headers.get("X-Host"), vars.baseurl);
  assert.equal(o.headers.get("Authorization"), "Bearer " + vars.baseurl);
  assert.equal(url, "https://host2.test/v1");
});
test("Postman collection variables and redacted cURL", () => {
  const r = make("List", "C", "GET", "{{baseurl}}");
  const list = importedRows(
    {
      variable: [
        { key: "baseurl", value: "abc" },
        { key: "password", value: "hidden" },
      ],
    },
    [r],
  );
  assert.equal(list.length, 1);
  r.headers = "Authorization: dont-copy";
  assert.ok(!curl(r).includes("dont-copy"));
});
