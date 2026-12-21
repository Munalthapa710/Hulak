import test from "node:test";
import assert from "node:assert/strict";
import { checked, auditSpec } from "../src/lib/governance.js";
function fixture() {
  return checked(
    JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Test", version: "1" },
      security: [],
      paths: {
        "/users": {
          get: {
            tags: ["users"],
            summary: "List users",
            operationId: "list",
            responses: {
              200: { description: "ok" },
              default: { description: "error" },
            },
          },
        },
      },
    }),
  );
}
test("governance honors global security, optional policy choices and TLS checks", () => {
  const doc = fixture();
  assert.deepEqual(auditSpec(doc), []);
  doc.servers = [{ url: "http://example.org" }];
  delete doc.security;
  assert.deepEqual(
    auditSpec(doc).map((x) => x.rule),
    ["tls", "security"],
  );
  assert.deepEqual(auditSpec(doc, null, ["tags"]), []);
});
test("contract comparison inspects new inputs, removed routes and success codes", () => {
  const doc = fixture(),
    prev = fixture(),
    op = doc.paths["/users"].get;
  op.parameters = [{ name: "id", in: "query", required: true }];
  op.requestBody = { required: true };
  delete op.responses[200];
  assert.equal(auditSpec(doc, prev, []).length, 3);
  doc.paths = {};
  assert.match(auditSpec(doc, prev, [])[0].message, /removed/);
  assert.throws(() => checked("{}"), /openapi/);
});
