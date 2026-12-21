import test from "node:test";
import assert from "node:assert/strict";
import { values, expand, checkRows, importedRows, curl } from "../src/lib/variables.js";
import { build, make } from "../src/lib/core.js";
import { dynamic } from "../src/lib/dynamic-values.js";
import { importVariables, exportVariables } from "../src/lib/variable-files.js";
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
test("Postman environment drafts preserve existing data and round-trip toggles and scalar values", () => {
  const input = {
    name: "Dev",
    _postman_variable_scope: "environment",
    values: [
      { key: "host", value: "{{baseurl}}/v1" },
      { key: "disabled", value: false, enabled: false },
      { key: "zero", value: 0 },
      { key: "zero", value: 9 },
      { key: "bad name", value: 1 },
      { key: "obj", value: {} },
    ],
  };
  const draft = importVariables(input, rows);
  assert.equal(draft.target, "Dev (2)");
  assert.equal(draft.list.length, rows.length + 3);
  assert.equal(rows.length, 3);
  assert.equal(values(draft.list, "Users", draft.target).zero, "0");
  const { data, skipped } = exportVariables(
    draft.list,
    draft.scope,
    draft.target,
  );
  assert.equal(skipped, 0);
  assert.equal(data._postman_variable_scope, "environment");
  assert.equal(data.values[1].enabled, false);
  assert.equal(data.values[1].value, "false");
  assert.deepEqual(importVariables(data, []).list, draft.list.slice(3));
  assert.throws(() => importVariables({ values: [] }, []), /Postman/);
  assert.throws(
    () =>
      importVariables(
        { ...input, values: [{ key: "over", value: "x".repeat(8193) }] },
        [],
      ),
    /valid name/,
  );
});
test("Global file import never overwrites existing names or leaks private values and credential inputs", () => {
  const policies = {
    request: { auth: { type: "bearer", token: "{{access}}" } },
  };
  const source = {
    _postman_variable_scope: "globals",
    values: [
      { key: "baseurl", value: "overwritten" },
      { key: "access", value: "{{component}}" },
      { key: "component", value: "credential-part" },
      { key: "private", value: "session-value", type: "secret" },
      { key: "alias", value: "{{private}}" },
      { key: "token", value: "example-token", enabled: false },
      { key: "endpoint", value: "https://example.test/?key=hidden" },
      { key: "allowed", value: "a" },
    ],
  };
  const draft = importVariables(source, rows, policies);
  assert.equal(draft.target, "");
  assert.ok(
    draft.list
      .slice(3)
      .every((v) => !v.shared && v.private === (v.key !== "allowed")),
  );
  const { data, skipped } = exportVariables(draft.list, "Global", "", policies);
  assert.equal(data._postman_variable_scope, "globals");
  assert.equal(skipped, 6);
  assert.deepEqual(
    data.values.map((v) => v.value),
    [rows[0].value, "a"],
  );
  assert.throws(() => importVariables(source, draft.list), /No new variables/);
});
test("Export chooses the active override and suppresses values referenced in auth even for disabled rows", () => {
  const row = rows[0];
  const list = [
    { ...row, shared: true },
    { ...row, value: "own" },
    { ...row, key: "other", enabled: false, value: "private" },
  ];
  const { data } = exportVariables(list, "Global", "", {
    req: { auth: { type: "bearer", token: "{{other}}" } },
  });
  assert.deepEqual(data.values, [
    { key: "baseurl", value: "own", enabled: true, type: "default" },
  ]);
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
test("Synthetic dynamic values expand in request templates with predictable formats", () => {
  for (const key of Object.keys(dynamic)) {
    const generated = expand("{{" + key + "}}", {});
    assert.ok(
      generated && generated !== "undefined" && generated.length < 8192,
      key,
    );
  }
  assert.match(
    expand("{{$randomEmail}}", {}),
    /^[A-Za-z.0-9]+@[a-z0-9]+\.example\.(com|org|net)$/,
  );
  assert.match(expand("{{$randomHexColor}}", {}), /^#[0-9a-f]{6}$/);
  assert.match(expand("{{$randomMACAddress}}", {}), /^02(:[0-9a-f]{2}){5}$/);
  assert.match(expand("{{$randomBoolean}}", {}), /^(true|false)$/);
  assert.match(expand("{{$randomFullName}}", {}), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  const now = Date.now();
  assert.ok(Date.parse(expand("{{$randomDateFuture}}", {})) >= now);
});
test("all 118 documented dynamic names include safe synthetic sample formats", () => {
  assert.equal(Object.keys(dynamic).length, 118);
  const value = (name) => expand("{{$random" + name + "}}", {});
  assert.match(value("Password"), /^[a-zA-Z0-9]{15}$/);
  assert.match(value("BankAccount"), /^\d{8}$/);
  assert.match(value("BankAccountBic"), /^[A-Z]{6}[A-Z0-9]{2}$/);
  assert.match(value("BankAccountIban"), /^GB00[A-Z]{4}\d{14}$/);
  assert.match(value("CreditCardMask"), /^\d{4}$/);
  assert.match(value("Bitcoin"), /^[13][a-km-zA-HJ-NP-Z1-9]{33}$/);
  assert.match(value("Ingverb"), /ing$/);
  assert.equal(value("CatchPhrase").split(" ").length, 3);
  assert.equal(value("Bs").split(" ").length, 3);
  assert.match(value("UserAgent"), /^Mozilla\/5\.0/);
  assert.match(
    decodeURIComponent(value("ImageDataUri")),
    /^data:image\/svg\+xml[^,]*,<svg .*<\/svg>$/,
  );
  for (const key of Object.keys(dynamic).filter((key) =>
    /Image(?:Url)?$/.test(key),
  )) {
    assert.equal(new URL(dynamic[key]()).hostname, "images.example.org");
  }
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
