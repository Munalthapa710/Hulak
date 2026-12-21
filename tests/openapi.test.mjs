import test from "node:test";
import assert from "node:assert/strict";
import { fromOpenApi } from "../src/lib/openapi.js";

test("OpenAPI imports path, query, inherited parameters, notes and successful status", () => {
  const data = {
    openapi: "3.1.0",
    info: { title: "Products" },
    servers: [{ url: "https://{tenant}.example.org/v1/" }],
    paths: {
      "/items/{id}": {
        parameters: [
          { in: "query", name: "category" },
          { in: "header", name: "X-Org" },
        ],
        get: {
          tags: ["Store"],
          summary: "Look up",
          description: "Find an item",
          parameters: [
            { in: "query", name: "category" },
            { in: "header", name: "Authorization", example: "do not import" },
          ],
          responses: { 404: {}, 200: {} },
        },
      },
    },
  };
  const [r] = fromOpenApi(data);
  assert.equal(
    r.url,
    "https://{{tenant}}.example.org/v1/items/{{id}}?category={{category}}",
  );
  assert.equal(r.name, "Look up");
  assert.equal(r.expected, "200");
  assert.equal(r.group, "Products / Store");
  assert.equal(r.note, "Find an item");
  assert.equal(r.headers, "X-Org: {{X-Org}}");
});
test("OpenAPI generates a bounded JSON sample from local references", () => {
  const data = {
    openapi: "3.0.3",
    components: {
      schemas: {
        Item: {
          type: "object",
          properties: {
            id: { readOnly: true },
            name: { type: "string", example: "Maya" },
            token: { example: "private" },
            active: { type: "boolean" },
            qty: { type: "integer" },
            tags: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    paths: {
      "/items": {
        post: {
          servers: [{ url: "/v3" }],
          requestBody: {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Item" },
              },
            },
          },
          responses: { 201: {} },
        },
      },
    },
  };
  const [r] = fromOpenApi(data);
  assert.equal(r.url, "{{baseurl}}/v3/items");
  assert.equal(r.method, "POST");
  assert.equal(r.expected, "201");
  assert.deepEqual(JSON.parse(r.body), {
    name: "Maya",
    token: "{{token}}",
    active: false,
    qty: 0,
    tags: [""],
  });
});
test("OpenAPI never fetches references and discards invalid or credential-bearing servers", () => {
  for (const url of [
    "ftp://example.org",
    "https://a:pass@example.org",
    "//invalid",
    "https://example.org?token=secret",
  ]) {
    const [r] = fromOpenApi({
      openapi: "3.1.1",
      servers: [{ url }],
      paths: {
        "/go": {
          put: { requestBody: { $ref: "https://example.org/schema.json" } },
        },
        "/cycle": { $ref: "#/paths/~1cycle" },
      },
    });
    assert.equal(r.url, "{{baseurl}}/go");
    assert.equal(r.body, "");
  }
  assert.throws(() => fromOpenApi({ swagger: "2.0", paths: {} }));
  assert.throws(() => fromOpenApi({ openapi: "3.1.0", paths: {} }));
});
