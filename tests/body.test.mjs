import test from "node:test";
import assert from "node:assert/strict";
import { prepareBody, importBody, exportBody, fieldRows } from "../src/lib/body.js";
import {
  indentBody,
  breakBodyLine,
  bodyMatches,
  replaceBodyMatches,
} from "../src/lib/raw-editor.js";

test("Body search is literal and replacement preserves punctuation and Unicode coordinates", () => {
  const text = "🪻{{ID}} {{id}} $&";
  const hits = bodyMatches(text, "{{id}}", false);
  assert.deepEqual(hits, [2, 9]);
  assert.deepEqual(bodyMatches(text, "{{id}}", true), [9]);
  assert.equal(replaceBodyMatches(text, hits, 6, "$&"), "🪻$& $& $&");
  assert.deepEqual(bodyMatches(text, "", false), []);
  assert.throws(
    () =>
      replaceBodyMatches(
        "a".repeat(2000),
        Array.from({ length: 2000 }, (_, i) => i),
        1,
        ".".repeat(1200),
      ),
    /exceeds/,
  );
});
test("Request body indentation, mixed whitespace and smart line breaks preserve adjacent lines", () => {
  assert.deepEqual(indentBody("  abc", 0, 0, "  ", true), {
    from: 0,
    to: 2,
    insert: "",
    anchor: 0,
    focus: 0,
  });
  assert.deepEqual(indentBody("a\nb\nc", 0, 4, "  "), {
    from: 0,
    to: 3,
    insert: "  a\n  b",
    anchor: 2,
    focus: 8,
  });
  assert.deepEqual(indentBody("  a\n\tb\nc", 2, 7, "  ", true), {
    from: 0,
    to: 6,
    insert: "a\nb",
    anchor: 0,
    focus: 4,
  });
  assert.deepEqual(indentBody("end", 0, 0, "\t"), {
    from: 0,
    to: 0,
    insert: "\t",
    anchor: 1,
    focus: 1,
  });
  assert.deepEqual(breakBodyLine("  {}", 3, 3, "  ", true), {
    from: 3,
    to: 3,
    insert: "\n    \n  ",
    anchor: 8,
    focus: 8,
  });
  assert.equal(breakBodyLine("  a", 3, 3, "  ", false).insert, "\n  ");
});
const req = (bodyMode, body) => ({ method: "POST", bodyMode, body });
const expand = (s) => s.replaceAll("{{name}}", "Maya & Ali");
test("Raw Postman formats preserve language, body, and explicit content type", () => {
  for (const [language, mime] of Object.entries({
    javascript: "application/javascript",
    html: "text/html",
    xml: "application/xml",
  })) {
    const original = {
      mode: "raw",
      raw: "<x>{{name}}</x>",
      options: { raw: { language } },
    };
    const request = { method: "POST", ...importBody(original) };
    assert.deepEqual(exportBody(request), original);
    const h = new Headers();
    assert.equal(prepareBody(request, h, expand), "<x>Maya & Ali</x>");
    assert.equal(h.get("content-type"), mime);
    h.set("content-type", "application/custom");
    prepareBody(request, h, expand);
    assert.equal(h.get("content-type"), "application/custom");
  }
});
test("JSON comments are removed before variable expansion, preserving quoted URLs", () => {
  const payload = req(
    "json",
    '{/* {{unused}} */ "url":"https://example.test/x//y", // line\n "name":"{{name}}"}',
  );
  assert.deepEqual(JSON.parse(prepareBody(payload, new Headers(), expand)), {
    url: "https://example.test/x//y",
    name: "Maya & Ali",
  });
  assert.throws(
    () => prepareBody(req("json", "{} /*"), new Headers(), expand),
    /Unclosed/,
  );
});
test("GraphQL queries and variables round-trip as Postman strings and send as JSON objects", () => {
  const source = {
    mode: "graphql",
    graphql: {
      query: "query User($name: String!) { user(name: $name) { id } }",
      variables: '{"name":"{{name}}"}',
      operationName: "User",
    },
  };
  const r = { method: "POST", ...importBody(source) };
  assert.deepEqual(exportBody(r), source);
  const h = new Headers();
  assert.deepEqual(JSON.parse(prepareBody(r, h, expand)), {
    query: source.graphql.query,
    variables: { name: "Maya & Ali" },
    operationName: "User",
  });
  assert.equal(h.get("Content-Type"), "application/json");
  for (const variables of ["[1]", "null", "{"]) {
    assert.throws(
      () =>
        prepareBody(
          req("graphql", JSON.stringify({ query: "{ me { id } }", variables })),
          h,
          expand,
        ),
      /GraphQL variables/,
    );
  }
  assert.throws(
    () => prepareBody(req("graphql", ""), h, expand),
    /GraphQL query/,
  );
});
const data = [
  { key: "tag", value: "{{name}}", type: "text", enabled: true },
  { key: "tag", value: "二", type: "text", enabled: true },
  { key: "skip", value: "x", type: "text", enabled: false },
];
test("JSON, raw text, explicit content type and bodyless methods", () => {
  const h = new Headers();
  assert.equal(
    prepareBody(req(undefined, '{"hello":"{{name}}"}'), h, expand),
    '{"hello":"Maya & Ali"}',
  );
  assert.equal(h.get("Content-Type"), "application/json");
  assert.throws(() => prepareBody(req("json", "{"), h, expand));
  const plain = new Headers();
  assert.equal(prepareBody(req("text", "hi"), plain, expand), "hi");
  assert.match(plain.get("content-type"), /^text\/plain/);
  const other = new Headers({ "Content-Type": "application/xml" });
  assert.equal(prepareBody(req("text", "<a/>"), other, expand), "<a/>");
  assert.equal(other.get("Content-Type"), "application/xml");
  for (const method of ["HEAD", "GET"])
    assert.equal(
      prepareBody({ method, bodyMode: "binary" }, h, expand),
      undefined,
    );
  assert.equal(prepareBody(req("none", "old"), h, expand), undefined);
});
test("urlencoded fields preserve duplicates, escaping and Unicode", () => {
  const h = new Headers();
  const body = prepareBody(req("urlencoded", JSON.stringify(data)), h, expand);
  assert.equal(body.toString(), "tag=Maya%20%26%20Ali&tag=%E4%BA%8C");
  assert.match(h.get("content-type"), /^application\/x-www-form-urlencoded/);
  assert.throws(() => fieldRows("[1]"));
});
test("real multipart serialization generates a boundary and preserves uploaded bytes", async () => {
  const rows = [
    ...data,
    { type: "file", enabled: true, key: "document", value: "" },
  ];
  const r = req("formdata", JSON.stringify(rows));
  const headers = new Headers({ "Content-Type": "application/json" });
  assert.throws(() => prepareBody(r, headers, expand), /Choose a local file/);
  const file = new File(["test data"], "note.txt", { type: "text/plain" });
  const body = prepareBody(r, headers, expand, { 3: file });
  const request = new Request("https://example.org/", {
    headers,
    method: "POST",
    body,
  });
  assert.match(
    request.headers.get("content-type"),
    /^multipart\/form-data; boundary=/,
  );
  const decoded = await request.formData();
  assert.deepEqual(decoded.getAll("tag"), ["Maya & Ali", "二"]);
  assert.equal(decoded.get("document").name, "note.txt");
  assert.equal(await decoded.get("document").text(), "test data");
  assert.equal(
    prepareBody(req("binary", ""), headers, expand, { 0: file }),
    file,
  );
  assert.doesNotMatch(JSON.stringify(exportBody(r)), /note.txt|test data/);
});
test("Postman import and export preserve fields while excluding file paths", () => {
  const imported = importBody({
    mode: "formdata",
    formdata: [
      { type: "file", key: "avatar", src: "/private/path.jpg" },
      { key: "name", value: "T", disabled: true },
    ],
  });
  assert.doesNotMatch(imported.body, /private/);
  assert.deepEqual(exportBody(imported).formdata, [
    { type: "file", key: "avatar", src: null, disabled: false },
    { type: "text", key: "name", value: "T", disabled: true },
  ]);
  assert.equal(importBody({ mode: "raw", raw: '{"x":2}' }).bodyMode, "json");
  assert.equal(importBody({ mode: "raw", raw: "hello" }).bodyMode, "text");
});
