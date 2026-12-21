import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSpec,
  formatSpec,
  parseSpec,
  inspectSpec,
  validateResponse,
} from "../src/lib/spec-studio.js";
import { fromOpenApi } from "../src/lib/openapi.js";

const request = {
  id: "a",
  group: "Inventory",
  name: "Update item",
  method: "PATCH",
  url: "{{baseurl}}/items/{{id}}?key=private&sort=priority",
  body: '{"name":"Jane","price":2.2,"available":true}',
  headers: "Authorization: private",
  expected: "201",
};
const response = {
  status: "201 Created",
  raw: '{"id":123,"tags":["internal"]}',
};
test("Generated JSON and YAML specs round trip and omit credentials and literal values", () => {
  const doc = generateSpec([request], request, response);
  for (const format of ["JSON", "YAML"]) {
    const source = formatSpec(doc, format);
    assert.doesNotMatch(source, /private|Jane|priority|internal|123|2\.2/);
    const parsed = parseSpec(source);
    const report = inspectSpec(parsed);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.operations, ["PATCH /items/{id}"]);
    assert.equal(report.schemas[0].status, "201");
    assert.equal(
      validateResponse(parsed, report.schemas[0].schema, response.raw).pass,
      true,
    );
    assert.match(fromOpenApi(parsed)[0].url, /items\/\{\{id\}\}/);
  }
});
test("Duplicate routes combine parameters and current response takes priority", () => {
  const doc = generateSpec(
    [
      { ...request, id: "b", url: "https://demo.invalid/items/:id?offset=1" },
      request,
    ],
    request,
    response,
  );
  const op = doc.paths["/items/{id}"].patch;
  assert.equal(op["x-relay-variants"], 2);
  assert.equal(op.parameters.length, 4);
  assert.equal(Object.keys(doc.paths).length, 1);
});
test("Local schema checks report missing properties, additional fields, enums, bounds and unsupported rules", () => {
  const spec = {
    components: {
      schemas: {
        User: {
          type: "object",
          required: ["id", "group"],
          properties: {
            id: { type: "integer", minimum: 1 },
            group: { enum: ["admin", "user"] },
          },
          additionalProperties: false,
        },
      },
    },
  };
  const schema = {
    type: "array",
    items: { $ref: "#/components/schemas/User" },
  };
  assert.equal(
    validateResponse(spec, schema, '[{"id":1,"group":"user"}]').pass,
    true,
  );
  const out = validateResponse(
    spec,
    schema,
    '[{"id":0,"group":"other","extra":true},{}]',
  );
  assert.equal(out.errors.length, 5);
  const incomplete = validateResponse(
    spec,
    { type: "string", pattern: "a+" },
    '"aaa"',
  );
  assert.equal(incomplete.pass, false);
  assert.deepEqual(incomplete.unsupported, ["pattern"]);
  assert.throws(() => validateResponse(spec, schema, "not json"));
});
test("Diagnostics reject malformed documents, duplicate keys, external and missing references", () => {
  assert.throws(() => parseSpec("openapi: 3.1.0\nopenapi: 3.0.0"));
  assert.throws(() => parseSpec("sample: &a [1, 2]\ncopy: *a"));
  assert.throws(() => parseSpec('{"invalid": }'));
  assert.ok(inspectSpec({}).errors.length);
  for (const ref of ["https://example.org/spec", "#/missing", "#/paths/~1a"]) {
    const doc = {
      openapi: "3.1.0",
      info: { title: "A", version: "1" },
      paths: { "/a": { $ref: ref } },
    };
    assert.ok(inspectSpec(doc).errors.length);
  }
  const doc = generateSpec([request], request);
  doc.paths["/items/{id}"].patch.parameters = [];
  assert.match(inspectSpec(doc).errors[0], /parameter id/);
});
