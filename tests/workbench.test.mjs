import test from "node:test";
import assert from "node:assert/strict";
import { auth } from "./fake.test.mjs";
import { summarize, monitorURL, checkEndpoint } from "../src/lib/monitoring.js";
import { probe } from "../public/relay-monitor.mjs";
import { createServer } from "node:http";
const { default: mocks } = await import("../api/mocks.js");
const { default: mock } = await import("../api/mock.js");
const { default: assistant } = await import("../api/assistant.js");
function client() {
  let cookie = "";
  return async (fn, method, body, query = {}) => {
    const res = {
      code: 200,
      setHeader(k, v) {
        if (k === "Set-Cookie") cookie = v.split(";")[0];
      },
      status(n) {
        this.code = n;
        return this;
      },
      json(d) {
        this.data = d;
      },
      end(d) {
        this.data = d;
      },
    };
    await fn(
      {
        headers: { cookie, "content-type": "application/json" },
        method,
        body,
        query,
      },
      res,
    );
    return res;
  };
}
const login = async (c) =>
  c(auth, "POST", {
    action: "register",
    email: crypto.randomUUID() + "@example.org",
    password: crypto.randomUUID(),
  });
test("hosted mock publication, public JSON, wrong method, ownership, revocation", async () => {
  const a = client(),
    b = client();
  assert.equal((await a(mocks, "GET")).code, 401);
  await login(a);
  await login(b);
  const create = {
    action: "create",
    name: "Demo",
    method: "GET",
    status: 201,
    delay: 0,
    body: '{"ok":true}',
  };
  assert.equal(
    (await a(mocks, "POST", { ...create, body: "<html>" })).code,
    400,
  );
  const { id } = (await a(mocks, "POST", create)).data.records[0];
  const pub = await client()(mock, "GET", null, { id });
  assert.equal(pub.data, create.body);
  assert.equal(pub.code, 201);
  assert.equal((await a(mock, "DELETE", null, { id })).code, 405);
  assert.equal((await b(mocks, "POST", { action: "revoke", id })).code, 404);
  assert.equal((await a(mocks, "POST", { action: "revoke", id })).code, 200);
  assert.equal((await b(mock, "GET", null, { id })).code, 404);
});
test("monitor and standalone CLI probe a real loopback endpoint, report latency and failure", async () => {
  const server = createServer((req, res) => res.end("OK"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = "http://127.0.0.1:" + server.address().port;
    const good = await checkEndpoint(
      { url, status: 200, limit: 15000 },
      new AbortController().signal,
    );
    const bad = await probe(url, 404);
    assert.ok(good.pass);
    assert.equal(bad.pass, false);
    assert.equal(summarize([good, bad]).uptime, 50);
    assert.throws(() => monitorURL("http://user:password@example.org"));
  } finally {
    server.close();
  }
});
test("AI requires login, forwards only explicit fields and fails closed on price changes", async (t) => {
  const a = client(),
    body = {
      prompt: "Suggest tests",
      status: 200,
      method: "GET",
      time: 3,
      format: "json",
      headers: "test-secret",
    };
  const old = process.env.VERCEL_OIDC_TOKEN;
  process.env.VERCEL_OIDC_TOKEN = "fake";
  t.after(() => {
    if (old) process.env.VERCEL_OIDC_TOKEN = old;
    else delete process.env.VERCEL_OIDC_TOKEN;
  });
  assert.equal((await a(assistant, "POST", body)).code, 401);
  await login(a);
  let price = 0,
    calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/models"))
      return Response.json({
        data: [
          {
            id: "nvidia/nemotron-3.5-lightning-free",
            pricing: { input: price, output: 0 },
          },
        ],
      });
    assert.ok(!init.body.includes("test-secret"));
    calls++;
    return Response.json({
      choices: [{ message: { content: "Check status" } }],
    });
  });
  assert.equal((await a(assistant, "POST", body)).data.answer, "Check status");
  price = 1;
  assert.equal((await a(assistant, "POST", body)).code, 503);
  assert.equal(calls, 1);
});
import { intent, suggestions, explain } from "../src/lib/local-assistant.js";
test("offline assistant classifies questions and suggests JSON paths without copying values", () => {
  assert.equal(intent("bearer token"), "auth");
  assert.equal(intent("why is my request slow"), "latency");
  const rules = suggestions({
    status: "200",
    time: 32,
    headers: "content-type: application/json",
    raw: '{"data":[{"id":"hidden-value"}]}',
  });
  assert.ok(rules.some((r) => r.path === "data[0].id"));
  assert.ok(!JSON.stringify(rules).includes("hidden-value"));
  assert.match(explain("error", { status: 429 }, []), /Retry-After/);
});
