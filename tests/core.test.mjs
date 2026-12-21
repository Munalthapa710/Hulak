import test from "node:test";
import { responseDiff, inspectSample } from "../src/lib/response-diff.js";
import * as treeFixture from "../src/lib/collections.js";
test("Response comparisons show deterministic line numbers without resending", () => {
  const diff = responseDiff("A\nB\nC", "A\nnew\nC\nlast");
  assert.deepEqual(
    diff.rows.filter((v) => v.kind !== "same"),
    [
      { kind: "removed", old: 2, value: "B" },
      { kind: "added", current: 2, value: "new" },
      { kind: "added", current: 4, value: "last" },
    ],
  );
  assert.equal(diff.added, 2);
  assert.equal(diff.removed, 1);
  assert.equal(responseDiff("stable", "stable").rows.length, 0);
  assert.equal(responseDiff("one", "").removed, 1);
  assert.throws(() => responseDiff("x".repeat(300001), ""), /300,000/);
  assert.throws(
    () => responseDiff("x\n".repeat(1500), "y\n".repeat(1500)),
    /Too many/,
  );
});
test("Offline cookie sample reports attribute mismatches without retaining its value", () => {
  const result = inspectSample(
    "Set-Cookie: theme=dark; Domain=example.test; Path=/api; Max-Age=60; Secure; HttpOnly",
    "https://sub.example.test/api/items",
    10,
  );
  assert.deepEqual(result.flags, []);
  assert.equal(result.expires, 60010);
  assert.equal(result.httpOnly, true);
  assert.ok(!JSON.stringify(result).includes("dark"));
  const bad = inspectSample(
    "theme=light; Path=/api; Secure; Max-Age=0",
    "http://example.test/apix",
  );
  assert.equal(bad.flags.length, 3);
  assert.throws(
    () => inspectSample("incomplete", "https://example.test/"),
    /name=value/,
  );
});
test("Offline cookie sample derives the default path from the request URL", () => {
  const inspect = (address, attribute = "") =>
    inspectSample("session=abc" + attribute, "https://example.com" + address).path;
  assert.equal(inspect("/account/login"), "/account");
  assert.equal(inspect("/account/"), "/account");
  assert.equal(inspect("/account"), "/");
  assert.equal(inspect("/"), "/");
  assert.equal(inspect("/account/login", "; Path=/custom"), "/custom");
  assert.equal(inspect("/account/login", "; Path=invalid"), "/account");
});
test("Tree operations sort naturally, leave inputs intact and preserve request IDs", () => {
  const source = treeFixture.organize(
    ["Route 10", "Route 2", "Alpha"].map((name, i) => ({
      id: "r" + i,
      group: "Local",
      name,
    })),
  );
  const root = source.layout[0].id;
  const copy = treeFixture.sortChildren(source, root);
  assert.deepEqual(
    copy.items.map((i) => i.id),
    ["r2", "r1", "r0"],
  );
  assert.deepEqual(
    source.items.map((i) => i.id),
    ["r0", "r1", "r2"],
  );
  assert.deepEqual(
    treeFixture.sortChildren(copy, root, true).items.map((i) => i.id),
    ["r0", "r1", "r2"],
  );
  assert.equal(
    treeFixture.renameEntry(copy, "r2", "Extra").items[0].name,
    "Extra",
  );
  assert.equal(copy.items[0].name, "Alpha");
  assert.throws(() => treeFixture.renameEntry(copy, "r2", " "));
  assert.throws(() => treeFixture.renameEntry(copy, root, "different"));
  const nodes = treeFixture.entries(
    treeFixture.addFolder(source, root, "Folder").layout,
  );
  const collapsed = treeFixture.disclose(nodes, [], true);
  assert.equal(collapsed.length, 2);
  assert.deepEqual(treeFixture.disclose(nodes, collapsed, false, root), []);
});
import { selectJson } from "../src/lib/response-filter.js";
import { exportCollection } from "../src/lib/core.js";
import { composerMethod } from "../src/lib/http-method.js";
test("read-only response paths support wildcards, quoted keys and negative indexes", () => {
  const raw = JSON.stringify({
    data: [{ "full.name": "A" }, { "full.name": "B" }],
  });
  assert.deepEqual(selectJson(raw, '$.data[*]["full.name"]'), ["A", "B"]);
  assert.deepEqual(selectJson(raw, "$.data[-1]['full.name']"), ["B"]);
  assert.deepEqual(selectJson(raw, "$.data.constructor"), []);
  assert.deepEqual(selectJson(raw, "$.data[?(@.secret)]"), []);
  assert.throws(() => selectJson(raw, "$.data[?(@.name.toLowerCase())]"));
});
test("response filters support recursive descent and strict, grouped comparisons", () => {
  const raw = JSON.stringify({
    min: 2,
    groups: [
      {
        rows: [
          { id: 1, role: "admin", opt: false },
          { id: 2, role: "editor", opt: null },
        ],
      },
      {
        rows: [
          { id: 3, role: "viewer" },
          { id: "4", role: "admin" },
        ],
      },
    ],
  });
  assert.deepEqual(selectJson(raw, "$..id"), [1, 2, 3, "4"]);
  assert.deepEqual(
    selectJson(
      raw,
      "$..rows[?(@.id >= $.min && (@.role == 'editor' || @.role == 'admin'))].id",
    ),
    [2],
  );
  assert.deepEqual(selectJson(raw, "$..rows[?(@.opt)].id"), [1, 2]);
  assert.deepEqual(selectJson(raw, "$..rows[?(@.opt == null)].id"), [2]);
  assert.deepEqual(selectJson(raw, "$..rows[?(!@.opt)].id"), [3, "4"]);
  assert.deepEqual(selectJson(raw, "$..rows[?(@.id == 4)]"), []);
  assert.deepEqual(selectJson(raw, "$..rows[1,0].id"), [2, 1, "4", 3]);
  assert.deepEqual(selectJson(raw, "$..rows[?(@.constructor)]"), []);
  for (const expr of [
    "$..",
    "$..rows[?(@.id = 2)]",
    "$..rows[?(@.name())]",
    "$..rows[?(@.id > 0; false)]",
  ])
    assert.throws(() => selectJson(raw, expr));
  assert.throws(
    () => selectJson(JSON.stringify(Array(10001).fill(1)), "$[*]"),
    /10,000/,
  );
});
test("standalone collections keep separate variables and safe custom verbs", () => {
  const root = (name, port) => ({
    info: { name },
    variable: [
      { key: "base", value: "http://localhost:" + port },
      { key: "apiKey", value: "never-export" },
    ],
    item: [
      {
        name: "Inspect",
        request: { method: "PROPFIND", url: "{{base}}/test" },
      },
    ],
  });
  const a = importCollection(root("one", 4001)),
    b = importCollection(root("two", 4002));
  const items = [...a.items, ...b.items],
    policies = { ...a.policies, ...b.policies };
  const both = toPostman(items, [...a.layout, ...b.layout], policies);
  assert.equal(both.variable, undefined);
  const single = exportCollection(items, a.layout[0], policies);
  assert.equal(single.item.length, 1);
  assert.equal(single.variable[0].value, "http://localhost:4001");
  assert.doesNotMatch(JSON.stringify(single), /4002|never-export/);
  assert.equal(importCollection(single).items[0].method, "PROPFIND");
  for (const name of ["CONNECT", "TRACE", "TRACK", "A B", "A\nB", ""])
    assert.equal(composerMethod(name), false);
});
import { tokens, previewValues } from "../src/lib/url-preview.js";
test("URL preview follows send precedence without disclosing indirect credentials", () => {
  const rows = [
    {
      scope: "Collection",
      key: "baseUrl",
      value: "http://localhost",
      target: "A",
      enabled: true,
    },
    {
      scope: "Environment",
      key: "baseUrl",
      value: "http://127.0.0.1",
      target: "Test",
      enabled: true,
    },
  ];
  const path = [{ id: "f" }],
    policies = {
      f: {
        variables: [
          { key: "baseUrl", value: "http://localhost:43828" },
          { key: "alias", value: "{{baseUrl}}/api" },
          { key: "hidden", value: "{{session}}" },
          { key: "session", value: "dummy-only" },
        ],
        auth: { type: "bearer", token: "{{session}}" },
      },
    };
  const preview = previewValues(rows, "A", "Test", path, policies);
  assert.equal(preview("alias").value, "http://127.0.0.1/api");
  assert.equal(preview("baseUrl").scope, "Environment");
  assert.equal(
    previewValues(rows, "A", "Local", path, policies)("baseUrl").scope,
    "Folder",
  );
  assert.ok(preview("hidden").masked && preview("vault:abc").masked);
  assert.ok(preview("absent").missing);
  const template = "{{baseUrl}}/users/{{ id }}?q={{id}}";
  assert.equal(
    tokens(template)
      .map((x) => x.text)
      .join(""),
    template,
  );
});
import { savedPolicies, resolvePolicy, changedScope } from "../src/lib/scope-policy.js";
import { scriptContext, applyScriptChanges } from "../src/lib/scripting.js";
import { executeRun } from "../src/lib/datasets.js";

test("nested auth and variables resolve per request, iteration and move over loopback", async (t) => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push([req.url, req.headers.authorization, req.headers["x-dummy"]]);
    res.end("ok");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/?q={{zone}}";
  const req = (name, auth) => ({ name, request: { method: "GET", url, auth } });
  const source = {
    info: { name: "Scope" },
    auth: {
      type: "bearer",
      bearer: [{ key: "token", value: "{{dummyToken}}" }],
    },
    item: [
      {
        name: "Outer",
        variable: [{ key: "zone", value: "outer" }],
        item: [
          {
            name: "Inner",
            variable: [{ key: "zone", value: "a&b" }],
            item: [req("Private"), req("Public", { type: "noauth" })],
          },
        ],
      },
      {
        name: "Open",
        auth: { type: "noauth" },
        variable: [{ key: "zone", value: "public" }],
        item: [],
      },
    ],
  };
  // Raw URL interpolation remains literal, so use a structured query for the test.
  const changeUrl = (items) =>
    items.forEach((i) =>
      i.item
        ? changeUrl(i.item)
        : (i.request.url = {
            protocol: "http",
            host: ["127.0.0.1"],
            port: String(server.address().port),
            path: [],
            query: [{ key: "q", value: "{{zone}}" }],
          }),
    );
  changeUrl(source.item);
  const doc = importCollection(source);
  const { layout, policies, items } = doc;
  const [outer, open] = layout[0].children,
    inner = outer.children[0];
  const rows = ["Global", "Collection", "Environment"].map((scope, i) => ({
    scope,
    target: ["", "Scope", "dev"][i],
    enabled: true,
    key: "zone",
    value: scope,
  }));
  rows.push({
    scope: "Global",
    key: "dummyToken",
    value: "dummy",
    enabled: true,
    target: "",
  });
  function context(d, r, env = "local", extra = {}, iteration = {}) {
    const path = entries(d.layout).find((e) => e.id === r.id).parents;
    const { auth, folder } = resolvePolicy(path, policies, r.id);
    const ctx = scriptContext(rows, r.group, env, extra, iteration, folder);
    return { ctx, auth };
  }
  const { ctx } = context(doc, items[0], "dev", { zone: "data" });
  assert.equal(applyScriptChanges(ctx, {}).zone, "data");
  assert.equal(
    applyScriptChanges(ctx, { variables: { zone: "local" } }).zone,
    "local",
  );
  assert.equal(
    applyScriptChanges(context(doc, items[0], "dev").ctx, {}).zone,
    "Environment",
  );
  const send = async (d, r, extra, iteration) => {
    const { ctx, auth } = context(d, r, "local", extra, iteration);
    const response = await fetch(
      ...build(r, applyScriptChanges(ctx, {}), auth),
    );
    await response.text();
    return { pass: true, status: response.status };
  };
  await executeRun({
    requests: items,
    rows: [{}, { zone: "data" }],
    signal: new AbortController().signal,
    send: (...args) => send(doc, ...args),
    onProgress: () => {},
    onResult: () => {},
  });
  assert.deepEqual(seen.splice(0), [
    ["/?q=a%26b", "Bearer dummy", undefined],
    ["/?q=a%26b", undefined, undefined],
    ["/?q=data", "Bearer dummy", undefined],
    ["/?q=data", undefined, undefined],
  ]);
  const moved = moveNode(doc, inner.id, open.id);
  assert.ok(changedScope(doc, moved, policies, rows));
  await send(moved, items[0]);
  assert.deepEqual(seen.pop(), ["/?q=a%26b", undefined, undefined]);
  policies[inner.id].auth = {
    type: "apiKey",
    name: "X-Dummy",
    value: "{{dummyToken}}",
    location: "header",
  };
  policies[inner.id].variables[0].disabled = true;
  await send(moved, items[0]);
  assert.deepEqual(seen.pop(), ["/?q=public", undefined, "dummy"]);
  const saved = loadWorkspace(
    JSON.stringify({
      ...moved,
      version: 2,
      policies: savedPolicies(moved.layout, policies),
    }),
    null,
    [],
  );
  const file = toPostman(saved.items, saved.layout, saved.policies);
  const copy = importCollection(JSON.parse(JSON.stringify(file)));
  assert.deepEqual(toPostman(copy.items, copy.layout), file);
  assert.equal(file.item[0].item[1].item[0].auth.type, "apikey");
});
test("scope export omits credentials and missing overrides fail closed", () => {
  const source = {
    info: { name: "Protected" },
    auth: {
      type: "basic",
      basic: [
        { key: "username", value: "{{login}}" },
        { key: "password", value: "dummy-literal" },
      ],
    },
    item: [
      {
        name: "A",
        variable: [
          { key: "login", value: "{{indirect}}" },
          { key: "indirect", value: "dummy-hidden" },
          { key: "plain", type: "secret", value: "dummy-hidden" },
        ],
        item: [
          { name: "B", request: { method: "GET", url: "http://localhost/" } },
        ],
      },
    ],
  };
  const doc = importCollection(source);
  const file = toPostman(doc.items, doc.layout);
  assert.doesNotMatch(
    JSON.stringify([doc, file]),
    /dummy-literal|dummy-hidden/,
  );
  const copy = importCollection(file);
  const auth = resolvePolicy(
    entries(copy.layout).at(-1).parents,
    copy.policies,
  ).auth;
  assert.throws(
    () => build(copy.items[0], { login: "demo" }, auth),
    /session credentials/,
  );
  assert.throws(
    () => importCollection({ ...source, auth: { type: "oauth2" } }),
    /Unsupported Postman/,
  );
});
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { make, build, toPostman, fromPostman, parse } from "../src/lib/core.js";
import { pathParamsFor } from "../src/lib/path-params.js";
import {
  editHeaders,
  editHeaderText,
  headerRows,
  requestSettings,
} from "../src/lib/request-fields.js";
import { readResponse } from "../src/lib/response-data.js";
import { codeSample } from "../src/lib/code-samples.js";
import { importCollection } from "../src/lib/core.js";
import { attachExamples } from "../src/lib/core.js";
test("collection metadata, examples and inherited scripts export at their original scopes", () => {
  const event = (s) => [{ listen: "test", script: { exec: [s] } }];
  const source = {
    info: {
      name: "API",
      _postman_id: "fixture",
      description: { content: "Workspace details" },
    },
    event: event("root()"),
    item: [
      {
        name: "Folder",
        description: "subtree",
        event: event("folder()"),
        item: [
          {
            name: "GET",
            event: event("item()"),
            request: { method: "GET", url: "https://example.org/echo" },
            response: [
              {
                name: "success",
                status: "OK",
                code: 200,
                body: '{"ok":true}',
                header: [
                  { key: "Set-Cookie", value: "private" },
                  { key: "Content-Type", value: "application/json" },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  const { items, layout, policies, examples } = importCollection(source);
  const exported = attachExamples(
    exportCollection(items, layout[0], policies),
    examples,
  );
  assert.equal(exported.info._postman_id, "fixture");
  assert.equal(exported.info.description, "Workspace details");
  assert.equal(exported.item[0].description, "subtree");
  assert.deepEqual(exported.event[0].script.exec, ["root()"]);
  assert.deepEqual(exported.item[0].event[0].script.exec, ["folder()"]);
  assert.deepEqual(exported.item[0].item[0].event[0].script.exec, ["item()"]);
  assert.equal(exported.item[0].item[0].response[0].name, "success");
  assert.equal(JSON.stringify(exported).includes("private"), false);
  assert.equal(
    importCollection(exported).items[0].postScript,
    items[0].postScript,
  );
  items[0].postScript = "changed()";
  const edited = exportCollection(items, layout[0], policies);
  assert.equal(edited.event, undefined);
  assert.equal(importCollection(edited).items[0].postScript, "changed()");
});
test("Newman parity for duplicate enabled headers and form byte encoding survives export", () => {
  const source = {
    info: { name: "Echo" },
    item: [
      {
        name: "Post",
        request: {
          method: "POST",
          url: "https://example.org/echo",
          header: [
            { key: "X-Demo", value: "first" },
            { key: "X-Demo", value: "skip", disabled: true },
            { key: "X-Demo", value: "second" },
          ],
          body: {
            mode: "urlencoded",
            urlencoded: [
              { key: "name", value: "a b" },
              { key: "name", value: "a+b" },
            ],
          },
        },
      },
    ],
  };
  const original = importCollection(source);
  for (const doc of [
    original,
    importCollection(
      exportCollection(original.items, original.layout[0], original.policies),
    ),
  ]) {
    const [, opts] = build(doc.items[0], {});
    assert.equal(opts.headers.get("x-demo"), "first, second");
    assert.equal(opts.body, "name=a%20b&name=a%2Bb");
  }
  assert.throws(
    () =>
      build(
        { ...original.items[0], headers: "X: {{x}}" },
        { x: "a\nX-Test: b" },
      ),
    /header/i,
  );
});
test("tree changes retain saved values and omit unrelated request and auth drafts", () => {
  const a = make("A"), b = make("B"), draft = make("Unsaved import");
  const base = { ...treeFixture.organize([a, b]), policies: {} };
  const edited = { ...a, name: "Draft", url: "private value" };
  const before = treeFixture.organize([edited, b, draft], base.layout);
  const added = make("Created", "Another collection");
  const next = treeFixture.organize([edited, draft, added], before.layout);
  const saved = treeFixture.treeSnapshot(base, before, {
    ...next, policies: { [a.id]: { auth: { type: "basic" } } },
  });
  assert.deepEqual(saved.items, [a, added]);
  assert.deepEqual(saved.layout[0].children, [a.id]);
  assert.deepEqual(saved.policies, {});
  const renamed = treeFixture.renameEntry(next, a.id, "Renamed");
  const result = treeFixture.treeSnapshot(base, before, { ...renamed, policies: {} });
  assert.deepEqual(result.items[0], { ...a, name: "Renamed" });
});
test("tab saves isolate drafts, preserve unsaved siblings and create only the necessary folder chain", () => {
  const a = make("first"),
    b = make("second"),
    c = make("third");
  const base = treeFixture.organize([a, b]);
  const current = treeFixture.organize(
    [{ ...a, name: "edited" }, { ...b, url: "draft" }, c],
    base.layout,
  );
  const one = treeFixture.tabSnapshot(base, current, current.items[0]);
  assert.deepEqual(one.items, [current.items[0], b]);
  const firstSave = treeFixture.tabSnapshot(
    treeFixture.organize([]),
    current,
    c,
  );
  assert.deepEqual(firstSave.items, [c]);
  assert.deepEqual(firstSave.layout[0].children, [c.id]);
  assert.equal(firstSave.layout[0].id, base.layout[0].id);
});
test("Send and Download permits larger bodies while Vault keeps the preview cap", async () => {
  const bytes = new Uint8Array(2000001);
  const result = await readResponse(new Response(bytes), false, (s) => s, true);
  assert.equal(result.downloadOnly, true);
  assert.equal(result.file.size, bytes.length);
  await assert.rejects(
    readResponse(new Response(bytes), true, (s) => s, true),
    /2 MB/,
  );
});
import {
  organize,
  entries,
  addFolder,
  moveNode,
  dropPosition,
  loadWorkspace,
} from "../src/lib/collections.js";

test("legacy groups migrate without splitting names or changing request data", () => {
  const list = [make("One", "A / B"), make("Two", "A"), make("Three", "A / B")];
  list[0].custom = "keep";
  const raw = JSON.stringify(list);
  const doc = loadWorkspace(null, raw, []);
  assert.deepEqual(
    doc.layout.map((n) => n.name),
    ["A / B", "A"],
  );
  assert.deepEqual(doc.items, [list[0], list[2], list[1]]);
  const saved = JSON.stringify({ version: 2, ...doc });
  assert.deepEqual(loadWorkspace(saved, raw, []), doc);
  assert.equal(JSON.stringify(list), raw);
  assert.throws(() => loadWorkspace('{"version":3}', raw, []), /Unsupported/);
});

test("moving nested subtrees preserves IDs, empty folders, order and collection scope", () => {
  const a = make("A", "Users"),
    b = make("B", "Users"),
    c = make("C", "Projects");
  const initial = organize([a, b, c]);
  const [users, projects] = initial.layout;
  let doc = addFolder(initial, users.id, "API");
  const api = doc.layout[0].children.at(-1);
  doc = addFolder(doc, api.id, "Read");
  const read = entries(doc.layout).find((e) => e.node.name === "Read").id;
  doc = moveNode(doc, a.id, read);
  doc = moveNode(doc, b.id, api.id, 0);
  const baseline = structuredClone(doc);
  assert.throws(() => moveNode(doc, api.id, read), /itself/);
  assert.throws(() => moveNode(doc, api.id, api.id), /itself/);
  assert.throws(() => moveNode(doc, users.id, projects.id), /destination/);
  assert.throws(() => moveNode(doc, b.id, null), /destination/);
  assert.throws(() => moveNode(doc, b.id, api.id, 99), /position/);
  const moved = moveNode(doc, api.id, projects.id, 0);
  assert.deepEqual(doc, baseline);
  assert.deepEqual(moved.layout[0].children, []);
  assert.deepEqual(
    moved.items.map((r) => r.id),
    [b.id, a.id, c.id],
  );
  assert.ok(moved.items.every((r) => r.group === "Projects"));
  assert.deepEqual(
    loadWorkspace(JSON.stringify({ version: 2, ...moved }), null, []),
    moved,
  );
  assert.deepEqual(initial.layout[0].children, [a.id, b.id]);
});
test("drag before and after, cross-folder drops and root order match the runner", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((n) =>
    make(n, n === "d" ? "Other" : "Main"),
  );
  let doc = organize([a, b, c, d]);
  const [main, other] = doc.layout;
  function drop(id, target, edge) {
    doc = moveNode(doc, id, ...dropPosition(doc.layout, id, target, edge));
    return doc.items.map((i) => i.name).join("");
  }
  assert.equal(drop(a.id, c.id, "after"), "bcad");
  assert.equal(drop(a.id, b.id, "before"), "abcd");
  assert.equal(drop(c.id, other.id, "inside"), "abdc");
  assert.equal(drop(other.id, main.id, "before"), "dcab");
  assert.deepEqual(
    doc.layout.map((root) => root.name),
    ["Other", "Main"],
  );
  assert.deepEqual(organize(doc.items, doc.layout), doc);
});
test("Postman folders preserve mixed siblings, empty folders, duplicate names, scripts and nested IDs", () => {
  const request = (name) => ({
    name,
    id: name,
    request: { method: "GET", url: "https://example.org/" + name },
  });
  const source = {
    info: { name: "Example" },
    item: [
      request("first"),
      {
        id: "postman-folder",
        name: "A / B",
        event: [{ listen: "test", script: { exec: ["check()"] } }],
        item: [
          { name: "Empty", item: [] },
          request("second"),
          { name: "Nested", item: [request("third")] },
        ],
      },
      request("last"),
      { name: "A / B", item: [] },
    ],
  };
  const imported = importCollection(source);
  const original = fromPostman(source);
  const exported = toPostman(original);
  const root = exported.item[0];
  assert.deepEqual(
    root.item.map((x) => x.name),
    ["first", "A / B", "last", "A / B"],
  );
  assert.equal(root.item[1].id, "postman-folder");
  assert.deepEqual(root.item[1].item[0].item, []);
  assert.equal(root.item[1].item[2].item[0].id, "third");
  const copy = importCollection(JSON.parse(JSON.stringify(exported)));
  assert.deepEqual(
    copy.items.map((r) => [r.group, r.id, r.postScript]),
    imported.items.map((r) => [r.group, r.id, r.postScript]),
  );
  assert.deepEqual(toPostman(copy.items, copy.layout), exported);
  assert.equal(
    importCollection(source, [make("other", "Example")]).layout[0].name,
    "Example (2)",
  );
  assert.throws(
    () => importCollection(source, original),
    /Duplicate request ID/,
  );
});
import { paramsFor, editQuery, editUrl } from "../src/lib/query-params.js";

test("header toggles persist through bulk edits and Postman round trips, and never expand disabled values", async (t) => {
  const server = createServer((req, res) =>
    res.end(JSON.stringify(req.headers)),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const [r] = fromPostman({
    info: { name: "Headers" },
    item: [
      {
        name: "Get",
        request: {
          method: "GET",
          url,
          header: [
            {
              key: "X-Filter",
              value: "{{missing}}",
              disabled: true,
              description: "Optional",
            },
            { key: "X-Test", value: "yes" },
            { key: "Authorization", value: "private", disabled: true },
          ],
        },
      },
    ],
  });
  assert.doesNotMatch(JSON.stringify(r), /private/);
  assert.doesNotMatch(codeSample(r), /X-Filter/);
  Object.assign(r, editHeaderText(r, "X-Test: edited\nX"));
  Object.assign(r, editHeaderText(r, "X-Test: edited\nX-More:test\n"));
  const [copy] = fromPostman(toPostman([r]));
  const rows = headerRows(copy);
  const filter = rows.find((h) => h.key === "X-Filter");
  assert.equal(filter.description, "Optional");
  assert.equal(filter.enabled, false);
  const received = await (await fetch(...build(copy, {}))).json();
  assert.equal(received["x-test"], "edited");
  assert.equal(received["x-filter"], undefined);
  filter.enabled = true;
  Object.assign(copy, editHeaders(rows));
  assert.equal(build(copy, { missing: "ok" })[1].headers.get("X-Filter"), "ok");
});
test("HTTP request overrides stay local to the request and invalid values fall back", () => {
  const defaults = { timeout: 30, redirect: true };
  const r = { httpOptions: { timeout: 5, redirect: false } };
  assert.deepEqual(
    requestSettings(JSON.parse(JSON.stringify(r)), defaults),
    r.httpOptions,
  );
  assert.deepEqual(requestSettings({}, defaults), defaults);
  assert.deepEqual(
    requestSettings(
      { httpOptions: { timeout: -1, redirect: "yes" } },
      defaults,
    ),
    defaults,
  );
});
test("binary downloads preserve bytes, previews are bounded and Vault downloads only contain redacted text", async () => {
  const bytes = Uint8Array.from({ length: 640 }, (_, i) => i % 256);
  const data = await readResponse(
    new Response(bytes, {
      headers: { "Content-Type": "application/octet-stream" },
    }),
    false,
    (s) => s,
  );
  assert.deepEqual(new Uint8Array(await data.file.arrayBuffer()), bytes);
  assert.equal(data.hex.split("\n").length, 32);
  assert.equal(data.size, 640);
  const safe = await readResponse(new Response("echo fixture"), true, (s) =>
    s.replace("fixture", "[REDACTED]"),
  );
  assert.equal(await safe.file.text(), "echo [REDACTED]");
  assert.equal(safe.hex, undefined);
  await assert.rejects(
    readResponse(new Response(new Uint8Array(2000001)), false, (s) => s),
    /2 MB/,
  );
});
test("structured query switches, descriptions, duplicates and flags survive editing and export", () => {
  const url = {
    host: "{{base}}",
    path: ["search"],
    query: [
      { key: "tag", value: "a%26b", description: "first" },
      {
        key: "tag",
        value: "{{term}}",
        disabled: true,
        description: { content: "second" },
      },
      { key: "private-token", value: "omitted", disabled: true },
      { key: "flag", value: null },
    ],
  };
  const [r] = fromPostman({
    info: { name: "Query" },
    item: [{ name: "Test", request: { method: "GET", url } }],
  });
  assert.equal(paramsFor(r).length, 3);
  const [copy] = fromPostman(JSON.parse(JSON.stringify(toPostman([r]))));
  const rows = paramsFor(copy);
  assert.equal(rows[1].description, "second");
  assert.equal(rows[1].enabled, false);
  const base = "https://example.org";
  assert.equal(build(copy, { base })[0], base + "/search?tag=a%26b&flag");
  Object.assign(
    copy,
    editQuery(
      copy,
      rows.map((row) => ({ ...row, enabled: true })),
    ),
  );
  assert.equal(
    build(copy, { base, term: "x&y" })[0],
    base + "/search?tag=a%26b&tag=x%26y&flag",
  );
});

test("only distinct path placeholders have rows, in URL order", () => {
  const r = make(
    "Read",
    "API",
    "GET",
    "https://[::1]:8080/:team-id/a:b/:id/:team-id/:partial;v?to=/:q#/:hash",
  );
  r.pathParams = [
    { key: "id", value: "7", description: "Account" },
    { key: "old", value: "removed" },
  ];
  assert.deepEqual(pathParamsFor(r), [
    { key: "team-id", value: "", description: "" },
    r.pathParams[0],
  ]);
  assert.deepEqual(pathParamsFor({ url: "{{host}}?id=/:id" }), []);
});

test("path parameters expand once per key and stay inside a single path segment", () => {
  const template = "{{host}}/users/:id/links/:id/:kind?q=/:id#/:id";
  const r = make("Read", "API", "GET", template);
  r.pathParams = [
    { key: "id", value: "{{user}}" },
    { key: "kind", value: "a/b ?#%+ü" },
  ];
  const [url] = build(r, {
    host: "http://[::1]:8080",
    user: "{{row}}",
    row: "42",
  });
  assert.equal(
    url,
    "http://[::1]:8080/users/42/links/42/a%2Fb%20%3F%23%25%2B%C3%BC?q=/:id#/:id",
  );
  assert.equal(r.url, template);
});
test("unset, unresolved and dot path parameters fail before sending", () => {
  const r = make("Read", "API", "GET", "https://example.org/users/:id");
  assert.throws(() => build(r, {}), /:id.*Params/);
  for (const value of ["", "{{empty}}", ".", "..", "{{dot}}"]) {
    r.pathParams = [{ key: "id", value }];
    assert.throws(() => build(r, { empty: "", dot: ".." }), /:id/);
  }
  r.pathParams = [{ key: "id", value: "{{missing}}" }];
  assert.throws(() => build(r, {}), /Missing variable missing/);
});
test("Postman path variables round-trip without disabled, secret or stale values", () => {
  const raw = "https://example.org:8080/v1/:org/:id?tag=a&tag=b#details";
  const [r] = fromPostman({
    info: { name: "Fixture" },
    item: [
      {
        name: "Get",
        request: {
          method: "GET",
          url: {
            raw,
            variable: [
              {
                key: "org",
                value: "{{team}}",
                description: { content: "Owner" },
              },
              { key: "id", value: 0 },
              { key: "id", value: "ignored", disabled: true },
              { key: "org", value: "ignored", type: "secret" },
              { key: "stale", value: "ignored" },
            ],
          },
        },
      },
    ],
  });
  assert.deepEqual(r.pathParams, [
    { key: "org", value: "{{team}}", description: "Owner" },
    { key: "id", value: "0", description: "" },
  ]);
  const data = toPostman([r]);
  const url = data.item[0].item[0].request.url;
  assert.equal(url.raw, raw);
  assert.equal(url.port, "8080");
  assert.deepEqual(url.path, ["v1", ":org", ":id"]);
  assert.deepEqual(
    url.query.map((x) => x.value),
    ["a", "b"],
  );
  assert.deepEqual(url.variable, r.pathParams);
  const [copy] = fromPostman(JSON.parse(JSON.stringify(data)));
  assert.equal(
    build(copy, { team: "a/b" })[0],
    raw.replace(":org/:id", "a%2Fb/0"),
  );
  r.url = "https://example.org/:token";
  r.pathParams = [{ key: "token", value: "hidden" }];
  assert.doesNotMatch(JSON.stringify(toPostman([r])), /hidden/);
});
test("structured Postman URLs can supply path variables without a raw URL", () => {
  const url = {
    protocol: "https",
    host: ["api", "example", "org"],
    port: "8443",
    path: ["users", ":user"],
    variable: [{ id: "user", value: "A/B" }],
    query: [
      { key: "tag", value: "a" },
      { key: "tag", value: "ignored", disabled: true },
      { key: "tag", value: "b" },
    ],
    hash: "info",
  };
  const [r] = fromPostman({
    info: { name: "Fixture" },
    item: [{ name: "Get", request: { method: "GET", url } }],
  });
  assert.equal(
    build(r, {})[0],
    "https://api.example.org:8443/users/A%2FB?tag=a&tag=b#info",
  );
});
test("structured Postman query entries survive import and a loopback send", async (t) => {
  const server = createServer((req, res) => res.end(req.url));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = {
    host: "{{base}}",
    path: ["search"],
    query: [
      { key: "tag", value: "a&b" },
      { key: "tag", value: "a%26b" },
      { key: "x=y&z", value: "C++ #1=ü 50%" },
      { key: "{{key}}", value: "pre%2F{{term}}&end" },
      { key: "skip", value: "disabled", disabled: true },
      { key: "flag", value: null },
      { key: "empty", value: "" },
    ],
    hash: "local",
  };
  const [r] = fromPostman({
    info: { name: "Fixture" },
    item: [{ name: "Search", request: { method: "GET", url } }],
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const response = await fetch(...build(r, { base, key: "q", term: "a&b" }));
  const sent = await response.text();
  assert.deepEqual(
    [...new URL(sent, base).searchParams],
    [
      ["tag", "a&b"],
      ["tag", "a&b"],
      ["x=y&z", "C++ #1=ü 50%"],
      ["q", "pre/a&b&end"],
      ["flag", ""],
      ["empty", ""],
    ],
  );
  assert.ok(r.url.includes("{{key}}=pre%2F{{term}}%26end"));
  assert.ok(sent.endsWith("&flag&empty="));
});
test("query templates keep their boundaries through edits and collection round trips", async (t) => {
  const server = createServer((req, res) => res.end(req.url));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const query = [
    { key: "q", value: "{{term}}" },
    { key: "page", value: "1" },
  ];
  function imported(url) {
    return fromPostman({
      info: { name: "Fixture" },
      item: [{ name: "Search", request: { method: "GET", url } }],
    })[0];
  }
  const roundTrip = (r) =>
    fromPostman(JSON.parse(JSON.stringify(toPostman([r]))))[0];
  async function sent(r) {
    const res = await fetch(...build(r, { base, term: "a&b" }));
    return res.text();
  }
  const r = imported({ host: "{{base}}", path: ["search"], query });
  const raw = "{{base}}/search?q={{term}}&page=1";
  await t.test("editing the URL query", async () => {
    const edited = { ...r, ...editUrl(r, raw.replace("page=1", "page=2")) };
    assert.equal(await sent(edited), "/search?q=a%26b&page=2");
    assert.equal(await sent(roundTrip(edited)), "/search?q=a%26b&page=2");
  });
  await t.test("editing query rows", async () => {
    const rows = paramsFor(r);
    rows[1].value = "two words";
    const edited = { ...r, ...editQuery(r, rows) };
    for (const item of [edited, roundTrip(edited)]) {
      const received = new URL(await sent(item), base);
      assert.deepEqual(
        [...received.searchParams],
        [
          ["q", "a&b"],
          ["page", "two words"],
        ],
      );
    }
  });
  await t.test("raw URLs retain literal interpolation", async () => {
    for (const url of [raw, { raw, query }])
      assert.equal(
        await sent(roundTrip(imported(url))),
        "/search?q=a&b&page=1",
      );
  });
  await t.test("structured URL without path variables", async () => {
    assert.equal(await sent(roundTrip(r)), "/search?q=a%26b&page=1");
  });
  await t.test("structured URL with path variables", async () => {
    const item = imported({
      host: "{{base}}",
      path: ["search", ":id"],
      query,
      variable: [{ key: "id", value: "A/B" }],
    });
    assert.equal(await sent(roundTrip(item)), "/search/A%2FB?q=a%26b&page=1");
  });
});
test("loopback receives one encoded segment per occurrence and the original query", async (t) => {
  const server = createServer((req, res) => res.end(req.url));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const r = make("Read", "API", "GET", "{{base}}/:id/:id?tag=a&tag=b#local");
  r.pathParams = [{ key: "id", value: "a/b?x=1 #ü" }];
  const base = "http://127.0.0.1:" + server.address().port;
  const response = await fetch(...build(r, { base }));
  const segment = "/a%2Fb%3Fx%3D1%20%23%C3%BC";
  assert.equal(await response.text(), segment + segment + "?tag=a&tag=b");
});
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
  assert.equal((await import("../src/lib/scripting.js")).isArmed(r, "pre"), false);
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
