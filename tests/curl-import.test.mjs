import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCurl } from "../src/lib/curl-import.js";
import { fieldRows } from "../src/lib/body.js";
test("Parses multiline cURL and removes credentials throughout the request", () => {
  const cmd =
    'curl --location \'https://user:private@api.example.com/items?limit=2&api_key=private\' \\\n-H \'Authorization: Bearer private\' -u user:private -H \'Accept: application/json\' --json \'{"data":{"name":"Alice","password":"private"}}\'';
  const { request, warnings } = parseCurl(cmd, "Services");
  assert.equal(request.method, "POST");
  assert.equal(request.group, "Services");
  assert.equal(request.url, "https://api.example.com/items?limit=2");
  assert.equal(request.bodyMode, "json");
  assert.deepEqual(JSON.parse(request.body), { data: { name: "Alice" } });
  assert.doesNotMatch(JSON.stringify(request), /private/);
  assert.equal(request.headers, "Accept: application/json");
  assert.ok(warnings.length >= 2);
});
test("Supports variable references, encoded forms and query values", () => {
  const { request } = parseCurl(
    "curl -XPUT --url='{{baseurl}}/users' -d 'name=John+Doe&token=hidden'",
  );
  assert.equal(request.method, "PUT");
  assert.equal(request.bodyMode, "urlencoded");
  assert.equal(request.url, "{{baseurl}}/users");
  assert.deepEqual(
    fieldRows(request.body).map((v) => v.value),
    ["John Doe"],
  );
  assert.equal(
    parseCurl("curl -G 'https://example.com' --data-urlencode 'q=one & two'")
      .request.url,
    "https://example.com?q=one+%26+two",
  );
});
test("Multipart files require fresh manual selection", () => {
  const { request, warnings } = parseCurl(
    "curl https://example.com -F 'label=test' -F 'image=@/private/f.jpg'",
  );
  assert.equal(request.bodyMode, "formdata");
  assert.deepEqual(
    fieldRows(request.body).map((v) => v.type),
    ["text", "file"],
  );
  assert.doesNotMatch(request.body, /private/);
  assert.ok(warnings.length);
});
test("Rejects chained commands, shell substitution, files and unsupported schemes", () => {
  for (const cmd of [
    "curl https://example.com | sort",
    "curl $(echo hi)",
    "curl file:///hello",
    "curl https://example.com -d @input",
    "curl --config x",
    "curl https://example.com '",
  ])
    assert.throws(() => parseCurl(cmd));
});
