import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { scriptBroker, prepareScriptRequest } from "./script-network.js";

const send = (input, variables) => ({ kind: "sendRequest", input, variables });
test("script broker reviews exact request before sending and blocks credentials", async () => {
  const seen = [];
  const call = scriptBroker({
    approve: ({ preview }) => {
      seen.push(preview);
      return true;
    },
    transport: async (url, opts) => {
      assert.equal(seen.length, 1);
      assert.equal(url, "https://example.org/7");
      assert.equal(opts.credentials, "omit");
      assert.equal(opts.redirect, "error");
      assert.equal(opts.referrerPolicy, "no-referrer");
      assert.equal(opts.headers.get("x-trace"), "a");
      assert.equal(opts.body, '{"name":"demo"}');
      return new Response("ok", {
        status: 201,
        headers: { "X-Trace": "id", "Set-Cookie": "demo", "X-Api-Key": "key" },
      });
    },
  });
  const result = await call(
    send(
      {
        method: "post",
        url: "{{base}}/{{id}}",
        header: [
          { key: "X-Trace", value: "a" },
          { disabled: true, key: "Cookie", value: "secret" },
        ],
        body: { mode: "raw", raw: '{"name":"demo"}' },
      },
      { base: "https://example.org", id: 7 },
    ),
  );
  assert.match(seen[0], /^POST https:\/\/example.org\/7/);
  assert.ok(seen[0].includes('{"name":"demo"}'));
  assert.equal(result.status, 201);
  assert.equal(result.headers["x-trace"], "id");
  assert.equal(result.headers["set-cookie"], undefined);
  assert.equal(result.headers["x-api-key"], undefined);
});
test("script broker refuses unsafe targets and invalid input before approval", () => {
  const url = "https://example.org/";
  for (const input of [
    "http://example.org",
    "http://localhost.example.org",
    "https://a:b@example.org",
    "file:///demo",
    url + "?token=abc",
    url + "#frag",
    { url, auth: {} },
    { url, method: "TRACE" },
    { url, header: { Authorization: "Bearer s" } },
    { url, header: { "X-Api-Key": "s" } },
    { url, header: { Cookie: "a" } },
    { url, header: { "X-Override": "abc\nsecret" } },
    { url, method: "POST", body: "x".repeat(34000) },
    { url, body: { mode: "file" } },
    { url: url + "{{vault:x}}" },
  ])
    assert.throws(() =>
      prepareScriptRequest(send(input, { "vault:x": "unsafe" })),
    );
  assert.throws(
    () => prepareScriptRequest({ kind: "runRequest", input: "unknown" }),
    /unavailable/,
  );
  assert.throws(
    () => prepareScriptRequest({ kind: "other", input: url }),
    /Unknown/,
  );
});
test("saved request executes without nested scripts or private context, declines and aborts never fetch", async () => {
  const items = [
    {
      id: "abc",
      url: "https://example.org/{{v}}",
      headers: "",
      method: "GET",
      body: "",
      auth: { token: "ignore" },
      preScript: "throw Error()",
    },
  ];
  const request = { kind: "runRequest", input: "abc", variables: { v: "ok" } };
  assert.equal(
    prepareScriptRequest(request, items).url,
    "https://example.org/ok",
  );
  let seen = 0;
  const stop = new AbortController();
  const call = scriptBroker({
    items,
    signal: stop.signal,
    approve: () => {
      seen++;
      return false;
    },
    transport: () => assert.fail(),
  });
  await assert.rejects(call(request), /declined/);
  stop.abort();
  await assert.rejects(call(request), /aborted/);
  await assert.rejects(call(request), /aborted/);
  await assert.rejects(call(request), /Limit three/);
  assert.equal(seen, 1);
});
test("loopback broker handles JSON, denies redirects and enforces response size", async (t) => {
  const urls = [];
  const server = createServer((req, res) => {
    urls.push(req.url);
    if (req.url === "/redirect")
      res.writeHead(302, { Location: "/unexpected" }).end();
    else if (req.url === "/large") res.end("x".repeat(262145));
    else res.end('{"ok":true}');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const call = scriptBroker({ approve: () => true });
  assert.deepEqual(JSON.parse((await call(send(base + "/demo"))).raw), {
    ok: true,
  });
  await assert.rejects(call(send(base + "/redirect")));
  await assert.rejects(call(send(base + "/large")), /256 KB/);
  assert.deepEqual(urls, ["/demo", "/redirect", "/large"]);
});
