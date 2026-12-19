import test from "node:test";
import assert from "node:assert/strict";
import { auth } from "./fake.test.mjs";
const { default: cloud } = await import("./api/cloud.js");
const { default: cron } = await import("./api/cron.js");
const { default: mocks } = await import("./api/mocks.js");
function client() {
  let cookie = "";
  return async (fn, body, status = 200, authorization) => {
    const req = {
      method: body ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json", authorization },
      body,
    };
    const res = {
      code: 200,
      setHeader(k, v) {
        if (k === "Set-Cookie") cookie = v.split(";")[0];
      },
      status(c) {
        this.code = c;
        return this;
      },
      json(obj) {
        this.data = obj;
      },
    };
    await fn(req, res);
    assert.equal(res.code, status, JSON.stringify(res.data));
    return res.data;
  };
}
const settings = {
  target: "demo",
  profile: "steady",
  users: 2,
  iterations: 2,
  expected: 200,
  limit: 5000,
};
test("cloud requires login, isolates reports and bounds concurrency and frequency", async (t) => {
  const a = client(),
    b = client();
  await a(cloud, undefined, 401);
  await a(auth, {
    action: "register",
    email: "cloud@example.org",
    password: "synthetic-pass",
  });
  await b(auth, {
    action: "register",
    email: "other@example.org",
    password: "synthetic-pass",
  });
  const run = { ...settings, action: "run" };
  await a(cloud, { ...run, target: "https://example.com" }, 400);
  await a(cloud, { ...run, users: 5 }, 400);
  let calls = 0,
    live = 0,
    peak = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://relay-api-lab-7c26.vercel.app/api/demo");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    calls++;
    peak = Math.max(peak, ++live);
    await new Promise((r) => setTimeout(r, 12));
    live--;
    return new Response("private-response");
  });
  const report = await a(cloud, run);
  assert.equal(report.history[0].summary.pass, true);
  assert.equal(peak, 2);
  assert.equal(calls, 4);
  assert.ok(!JSON.stringify(report).includes("private-response"));
  await a(cloud, run, 429);
  assert.deepEqual((await b(cloud)).history, []);
});
test("scheduler requires a secret, rejects foreign mock, claims daily only once and supports removal", async (t) => {
  const a = client(),
    b = client();
  await a(auth, {
    action: "register",
    email: "cron@example.org",
    password: "synthetic-pass",
  });
  await b(auth, {
    action: "register",
    email: "another@example.org",
    password: "synthetic-pass",
  });
  const row = (
    await a(mocks, {
      action: "create",
      name: "Daily",
      method: "GET",
      status: 200,
      delay: 0,
      body: "{}",
    })
  ).records[0];
  const job = { ...settings, action: "schedule", target: row.id };
  delete process.env.CRON_SECRET;
  await a(cloud, job, 503);
  await a(cron, undefined, 401, "Bearer undefined");
  process.env.CRON_SECRET = "local-test-only";
  await a(cron, undefined, 401, "Bearer wrong");
  await b(cloud, job, 400);
  const saved = await a(cloud, job);
  assert.equal(saved.schedule.settings.target, row.id);
  let count = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      url,
      "https://relay-api-lab-7c26.vercel.app/api/mock?id=" + row.id,
    );
    count++;
    return new Response("error", { status: 503 });
  });
  const tick = () => a(cron, undefined, 200, "Bearer local-test-only");
  await Promise.all([tick(), tick()]);
  await tick();
  assert.equal(count, 4);
  const report = (await a(cloud)).history[0];
  assert.equal(report.scheduled, true);
  assert.equal(report.summary.pass, false);
  assert.equal(report.summary.failures, 4);
  assert.equal((await a(cloud, { action: "remove" })).schedule, null);
  delete process.env.CRON_SECRET;
});
