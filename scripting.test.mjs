import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { executeRun } from "./datasets.js";
import { compileLibraries } from "./build-sandbox.mjs";
import assert from "node:assert/strict";
import {
  armScript,
  executeFlow,
  isArmed,
  runArmedScript,
  runScript,
  scriptContext,
  applyScriptChanges,
} from "./scripting.js";

// Exercise the shipped worker code with fixed, local script fixtures.
const sandbox = readFileSync(
  new URL("./public/relay-sandbox.html", import.meta.url),
  "utf8",
);
const worker = sandbox.slice(
  sandbox.indexOf("function workerMain()"),
  sandbox.indexOf("try {", sandbox.indexOf("reply(await runtime.finish())")),
);
const libraries = compileLibraries();
async function fixture(source, context = {}) {
  let result;
  const self = {
    postMessage: (input) => {
      result = structuredClone(input);
    },
  };
  const code = worker.replace("SCRIPT_GOES_HERE", () => source);
  runInNewContext(
    libraries + "\n(" + code + ")()",
    {
      self,
      postMessage: self.postMessage,
      URL,
      TextEncoder,
      TextDecoder,
      Event,
      EventTarget,
      CustomEvent,
      setTimeout,
      clearTimeout,
    },
    { timeout: 1000 },
  );
  await self.onmessage({ data: context });
  return result;
}
test("sandbox assertion chains, metadata and response helpers check genuine outcomes", async () => {
  const result = await fixture(
    `
 pm.test("status",()=>{pm.response.to.be.success;pm.response.to.have.status(201);pm.response.to.have.header("X-Test","ok");pm.response.to.have.body();pm.response.to.have.jsonBody("data",[1,2])})
 pm.test("json",()=>{const body=pm.response.json();pm.expect(body).to.have.property("data").that.is.an("array").and.include(1);pm.expect(body.data).to.have.lengthOf(2);pm.expect(body).to.deep.equal({data:[1,2]});pm.expect(body.data).to.not.include(3)})
 pm.test("bounds",()=>{pm.expect(pm.response.responseTime).to.be.within(1,100);pm.expect(4).to.be.at.least(4).and.at.most(4);pm.expect(pm.request.method).to.be.oneOf(["GET","POST"]);pm.expect(pm.info.requestName).to.match(/^List/)})
 pm.test("negative",()=>pm.expect({x:false}).to.have.property("x").that.is.true)
 pm.test("code",()=>pm.response.to.be.ok)
 pm.test("deep",()=>pm.expect({x:[1]}).to.deep.equal({x:[2]}))
 pm.test("header",()=>pm.response.to.have.header("missing"))
 pm.test("isolation",()=>{pm.expect(typeof fetch).to.equal("undefined");pm.expect(typeof WebSocket).to.equal("undefined");pm.expect(pm.test.index()).to.equal(7)})
 `,
    {
      response: {
        status: 201,
        headers: { "x-test": "ok" },
        raw: '{"data":[1,2]}',
        time: 52,
      },
      request: { name: "List users", method: "POST" },
    },
  );
  assert.deepEqual(
    result.tests.map((t) => t.pass),
    [true, true, true, false, false, false, false, true],
  );
});
test("dataset metadata and variables are isolated per iteration", async () => {
  const seen = [];
  await executeRun({
    requests: [{ id: "one", method: "GET" }],
    rows: [{ id: "one" }, { id: "two" }],
    signal: new AbortController().signal,
    onResult: () => {},
    send: async (req, vars, context) => {
      const result = await fixture(
        `
   pm.variables.set("route",pm.variables.replaceIn("/{{id}}/{{unknown}}"));
   pm.variables.set("count",pm.info.iterationCount);
   pm.variables.set("index",pm.info.iteration);
   pm.iterationData.toObject().id="changed";
   pm.test("row",()=>{pm.expect(pm.iterationData.has("id")).to.be.true;pm.expect(pm.iterationData.get("id")).to.equal(pm.variables.get("id"));pm.expect(pm.variables.has("route")).to.be.true});
  `,
        { ...context, variables: vars },
      );
      seen.push(result);
      return { pass: true, status: 200 };
    },
  });
  assert.deepEqual(
    seen.map((r) => r.variables),
    [
      { route: "/one/{{unknown}}", count: "2", index: "0" },
      { route: "/two/{{unknown}}", count: "2", index: "1" },
    ],
  );
  assert.ok(seen.every((r) => r.tests[0].pass));
});

test("Script permissions are one-use, per request object and exact source", async () => {
  const r = { id: "1", preScript: 'pm.variables.set("x","1")' };
  assert.deepEqual((await runArmedScript(r, "pre", {})).variables, {});
  armScript(r, "pre", true);
  assert.equal(isArmed(r, "pre"), true);
  assert.equal(isArmed({ ...r }, "pre"), false);
  assert.equal(isArmed(r, "post"), false);
  await assert.rejects(runArmedScript(r, "pre", {}), /browser/);
  assert.equal(isArmed(r, "pre"), false);
  armScript(r, "pre", true);
  r.preScript = "changed";
  assert.equal(isArmed(r, "pre"), false);
  await assert.rejects(runScript("throw Error()"), /browser/);
});
test("Flow sends in order and passes temporary values", async () => {
  const items = [{ id: "1" }, { id: "2" }];
  const steps = [
    { id: "1", key: "userId", path: "data[0].id" },
    { id: "2", key: "", path: "" },
  ];
  const calls = [];
  const success = await executeFlow(
    steps,
    items,
    async (r, vars) => {
      calls.push([r.id, vars]);
      return { pass: true, summary: "200", raw: '{"data":[{"id":7}]}' };
    },
    () => {},
    () => false,
  );
  assert.equal(success, true);
  assert.deepEqual(calls, [
    ["1", {}],
    ["2", { userId: "7" }],
  ]);
});
test("Flow stops at a failed check, a missing path or cancellation", async () => {
  const steps = [
    { id: "1", key: "userId", path: "missing" },
    { id: "2", key: "", path: "" },
  ];
  for (const pass of [true, false]) {
    let calls = 0;
    assert.equal(
      await executeFlow(
        steps,
        steps,
        async () => {
          calls++;
          return { pass, summary: "test", raw: "{}" };
        },
        () => {},
        () => false,
      ),
      false,
    );
    assert.equal(calls, 1);
  }
  assert.equal(
    await executeFlow(
      steps,
      steps,
      () => assert.fail(),
      () => {},
      () => true,
    ),
    false,
  );
});
test("Chai, JSON Schema, async tests, skipped checks and offline packages", async () => {
  const result = await fixture(
    `
   pm.test("chai",()=>require("chai").assert.sameMembers([2,1],[1,2]))
   pm.test("schema",()=>pm.response.to.have.jsonSchema({type:"object",required:["id"],properties:{id:{type:"integer",minimum:1}}}))
   pm.test("failed schema",()=>pm.response.to.have.jsonSchema({type:"object",required:["absent"]}))
   pm.test("arrow",async()=>{await Promise.resolve();pm.expect([2,4]).to.have.ordered.members([2,4])})
   pm.test("callback",done=>setTimeout(done,1))
   pm.test.skip("ignored",()=>{throw Error("must never run")})
   pm.test("remote",()=>pm.require("npm:remote"))
   pm.test("blocked",()=>pm.expect(typeof fetch).to.equal("undefined"))
 `,
    { response: { status: 200, time: 1, raw: '{"id":7}' } },
  );
  assert.deepEqual(
    result.tests.map((t) => t.pass),
    [true, true, false, true, true, true, false, true],
  );
  assert.ok(result.tests[5].skipped);
});
test("private scope updates preserve precedence, dataset overrides and run isolation", async () => {
  const rows = ["Global", "Collection", "Environment"].map((scope, i) => ({
    scope,
    key: "key",
    target: ["", "A", "Dev"][i],
    value: String(i),
    enabled: true,
    shared: true,
  }));
  const runState = { changes: [], local: {} };
  const ctx = scriptContext(rows, "A", "Dev", { key: "row" }, { runState });
  const actual = await fixture(
    `
   pm.test("resolved",()=>pm.expect(pm.variables.get("key")).to.equal("row"))
   pm.test("global",()=>pm.expect(pm.globals.get("key")).to.equal("0"))
   pm.test("collection",()=>pm.expect(pm.collectionVariables.get("key")).to.equal("1"))
   pm.environment.set("key","private")
   pm.collectionVariables.set("localId",7)
   pm.variables.set("key","transient")
   pm.globals.unset("key")
 `,
    ctx,
  );
  assert.ok(actual.tests.every((t) => t.pass));
  assert.deepEqual(applyScriptChanges(ctx, actual), {
    key: "transient",
    localId: "7",
  });
  assert.deepEqual(
    ctx.save([]).map((x) => x.value),
    ["7", "private"],
  );
  assert.ok(ctx.save([]).every((x) => x.private && !x.shared));
  assert.equal(rows[2].value, "2");
  const next = scriptContext(rows, "A", "Dev", {}, { runState });
  assert.equal(applyScriptChanges(next, {}).key, "transient");
  assert.equal(
    applyScriptChanges(scriptContext(rows, "A", "Dev"), {}).key,
    "2",
  );
});
test("pre-request headers, next selection and early skip", async () => {
  const result = await fixture(
    `
   pm.request.headers.remove("old");
   pm.request.headers.add({key:"X-New",value:"added"})
   pm.request.headers.upsert({key:"x-new",value:"replaced"})
   pm.execution.setNextRequest("later")
   pm.execution.skipRequest()
   throw Error("should not run")
 `,
    { eventName: "prerequest", request: { headers: { Old: "yes" } } },
  );
  assert.equal(result.skip, true);
  assert.equal(result.next, "later");
  assert.deepEqual(result.headers, [{ key: "x-new", value: "replaced" }]);
  const post = await fixture("pm.execution.skipRequest()", {
    eventName: "test",
  });
  assert.match(post.error, /only before/);
});
