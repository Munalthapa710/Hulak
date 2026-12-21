import test from "node:test";
import assert from "node:assert/strict";
import { codeSample, languages } from "../src/lib/code-samples.js";
const request = {
  method: "POST",
  url: "{{baseurl}}/api/users?email={{email}}&api_key=HIDDEN#HIDDEN",
  headers:
    "Authorization: Bearer HIDDEN\nX-API-Key: HIDDEN\nCookie: HIDDEN\nAccept: application/json\nX-Request-ID: {{id}}",
  bodyMode: "json",
  body: '{"name":"{{name}}","nested":[{"password":"HIDDEN"}],"private_key":"HIDDEN"}',
};
test("five templates preserve unresolved values and omit credentials from URLs, nested JSON and headers", () => {
  for (const lang of languages) {
    const source = codeSample(request, lang);
    for (const key of ["baseurl", "email", "id", "name"])
      assert.ok(source.includes("{{" + key + "}}"), lang);
    assert.doesNotMatch(source, /HIDDEN|Authorization|X-API-Key|Cookie/);
    assert.match(source, /application\/json/);
    assert.doesNotMatch(
      codeSample(
        { ...request, url: "https://alice:HIDDEN@example.org/?toKen=HIDDEN" },
        lang,
      ),
      /alice|HIDDEN/,
    );
  }
});
test("snippets encode path literals, keep variable references and mask sensitive keys", () => {
  const r = {
    ...request,
    url: "{{baseurl}}/users/:id/:token?to=/:id",
    pathParams: [
      { key: "id", value: "a/b {{row}}" },
      { key: "token", value: "HIDDEN" },
    ],
  };
  for (const lang of languages) {
    const source = codeSample(r, lang);
    assert.ok(source.includes("/users/a%2Fb%20{{row}}/"));
    assert.ok(source.includes("?to=/:id"));
    assert.doesNotMatch(source, /HIDDEN/);
  }
});
test("form templates preserve repeats, ignore disabled fields and substitute files without paths", () => {
  const body = JSON.stringify([
    { key: "tag", value: "first", enabled: true, type: "text" },
    { key: "tag", value: "second", enabled: true, type: "text" },
    { key: "token", value: "HIDDEN", type: "text", enabled: true },
    { key: "skip", value: "HIDDEN", type: "text", enabled: false },
    { key: "document", value: "HIDDEN", type: "file", enabled: true },
  ]);
  for (const lang of languages) {
    const sample = codeSample({ ...request, bodyMode: "formdata", body }, lang);
    assert.doesNotMatch(sample, /HIDDEN/);
    assert.ok(
      sample.includes("first") &&
        sample.includes("second") &&
        sample.includes("document"),
    );
    assert.match(sample, /file|File/);
  }
});
test("raw text escaping, empty GET and GraphQL preserve body semantics", () => {
  const raw = { ...request, bodyMode: "text", body: 'O\'Brien\n"नमस्ते"' };
  assert.ok(codeSample(raw).includes("'\\''"));
  for (const lang of languages) {
    assert.doesNotMatch(codeSample({ ...raw, method: "GET" }, lang), /Brien/);
    assert.match(codeSample(raw, lang), /नमस्ते/);
    const gql = codeSample(
      {
        ...request,
        bodyMode: "graphql",
        body: JSON.stringify({
          query: "query Me { me { id } }",
          variables: '{"id":"{{userId}}","token":"HIDDEN"}',
        }),
      },
      lang,
    );
    assert.doesNotMatch(gql, /HIDDEN/);
    assert.match(gql, /query Me/);
    assert.ok(gql.includes("{{userId}}"));
  }
});
test("browser and Node snippets execute against a stub without resolving private state", async () => {
  for (const lang of ["JavaScript Fetch", "Node.js"]) {
    const run = codeSample(request, lang);
    let called;
    const stub = async (url, opts) => {
      called = { url, opts };
      return new Response("ok");
    };
    await Function("fetch", "console", "return " + run)(stub, { log() {} });
    assert.equal(called.opts.method, "POST");
    assert.equal(called.opts.headers.has("Authorization"), false);
    assert.equal(JSON.parse(called.opts.body).name, "{{name}}");
    assert.equal(called.opts.credentials, "omit");
  }
});
