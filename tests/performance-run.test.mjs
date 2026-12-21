import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { performanceURL, metrics, runPerformance } from "../src/lib/performance-run.js";

const origin = "https://relay.example";
const settings = {
  users: 2,
  iterations: 1,
  profile: "steady",
  expected: 200,
  limit: 5000,
  maxErrors: 0,
  url: origin + "/api/demo",
};
const run = (data, controller = new AbortController(), update = () => {}) =>
  runPerformance({ ...settings, ...data }, controller.signal, update, origin);
test("Targets stay on demo or explicit loopback fixtures without credentials, query strings or redirects", () => {
  assert.equal(performanceURL(settings.url, origin), settings.url);
  assert.equal(
    performanceURL("http://127.0.0.1:4000/health", origin),
    "http://127.0.0.1:4000/health",
  );
  for (const url of [
    "https://fake.example/api/demo",
    origin + "/api/auth",
    "http://localhost.evil.org/demo",
    "https://user@localhost/demo",
    "ftp://localhost/demo",
    "http://localhost/demo?token=abc",
    "http://localhost/health#x",
    "http://127.0.0.1/admin",
  ])
    assert.throws(() => performanceURL(url, origin));
});
test("Validation cannot be bypassed by custom counts, thresholds or profiles", async () => {
  for (const data of [
    { users: 5 },
    { users: 1.5 },
    { iterations: 11 },
    { iterations: 0 },
    { profile: "burst" },
    { maxErrors: -1 },
    { limit: Infinity },
    { expected: 0 },
  ]) {
    await assert.rejects(run(data), /Invalid|Unknown/);
  }
});
test("Nearest rank percentiles include HTTP failures and exclude missing responses", () => {
  const samples = Array.from({ length: 100 }, (_, i) => ({
    ms: 100 - i,
    status: i === 0 ? 503 : 200,
  }));
  samples.push({ status: 0, ms: 5000 });
  const result = metrics(samples, settings, 1000, "Complete");
  assert.deepEqual(
    [
      result.p50,
      result.p95,
      result.p99,
      result.failures,
      result.requestsPerSecond,
      result.pass,
    ],
    [50, 95, 99, 2, 101, false],
  );
  assert.equal(
    metrics(samples, { ...settings, maxErrors: 2, limit: 95 }, 1000, "Complete")
      .pass,
    true,
  );
  assert.equal(
    metrics(samples, { ...settings, maxErrors: 2, limit: 94 }, 1000, "Complete")
      .pass,
    false,
  );
  assert.equal(
    metrics([{ status: 0 }], { ...settings, maxErrors: 100 }, 1000, "Complete")
      .pass,
    false,
  );
  assert.equal(metrics([], settings, 1, "Cancelled").pass, null);
});
test(
  "Loopback fixture observes concurrent requests and no redirect follow-up or credentials",
  { timeout: 10000 },
  async (t) => {
    const requests = [];
    const server = createServer((req, res) => {
      requests.push(req);
      if (req.url === "/health") {
        res.writeHead(302, { Location: "/blocked" });
        res.end();
        return;
      }
      if (req.url === "/healthz") {
        res.end("x".repeat(262145));
        return;
      }
      if (req.url === "/demo") {
        if (requests.length === 1) return;
        requests[0].res.end("private reply");
      }
      res.end("ok");
    });
    server.on("request", (req, res) => {
      req.res = res;
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    const base = "http://127.0.0.1:" + server.address().port;
    const result = await run({ url: base + "/demo" });
    assert.equal(result.summary.pass, true);
    assert.equal(result.samples.length, 2);
    assert.doesNotMatch(JSON.stringify(result), /127\.0\.0\.1|private reply/);
    const redirect = await run({ url: base + "/health", users: 1 });
    assert.equal(redirect.summary.pass, false);
    const large = await run({ url: base + "/healthz", users: 1 });
    assert.equal(large.samples[0].error, "Response over 256 KB");
    assert.equal(requests.length, 4);
    for (const req of requests) {
      assert.equal(req.method, "GET");
      assert.equal(req.headers.authorization, undefined);
      assert.equal(req.headers.cookie, undefined);
    }
  },
);
test("Ramp delays later users and cancellation stops pending work", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("ok"),
  );
  const first = await run({ profile: "ramp" });
  assert.ok(first.samples[1].offsetMs - first.samples[0].offsetMs >= 450);
  const c = new AbortController();
  const partial = await run({ profile: "ramp", iterations: 3 }, c, (r) => {
    if (r.samples.length) c.abort();
  });
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(partial.state, "Cancelled");
  assert.equal(partial.summary.pass, null);
  assert.equal(partial.samples.length, 1);
  const options = mock.mock.calls[0].arguments[1];
  assert.equal(options.redirect, "error");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
});
