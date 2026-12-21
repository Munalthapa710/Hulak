import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { executeRun } from "../src/lib/datasets.js";
import { compileLibraries } from "../build-sandbox.mjs";
import assert from "node:assert/strict";
import {
  armScript,
  executeFlow,
  isArmed,
  runArmedScript,
  runScript,
  scriptContext,
  applyScriptChanges,
} from "../src/lib/scripting.js";

// Exercise the shipped worker code with fixed, local script fixtures.
const sandbox = readFileSync(
  new URL("../public/relay-sandbox.html", import.meta.url),
  "utf8",
);
const worker = sandbox.slice(
  sandbox.indexOf("function workerMain()"),
  sandbox.indexOf("try {", sandbox.indexOf("reply(await runtime.finish())")),
);
const libraries = compileLibraries();
async function fixture(source, context = {}, broker) {
  let result;
  const self = {
    postMessage: (input) => {
      if (input?.type === "request") {
        const reply = broker?.(structuredClone(input)) ?? {
          error: "No fixture response",
        };
        queueMicrotask(() =>
          self.onmessage({ data: { id: input.id, ...reply } }),
        );
        return;
      }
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
      URLSearchParams,
      structuredClone,
      crypto: globalThis.crypto,
      TextEncoder,
      TextDecoder,
      Event,
      EventTarget,
      CustomEvent,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    },
    { timeout: 1000 },
  );
  await self.onmessage({ data: context });
  return result;
}

test("worker visualizations iterate safely, escape values, clear and reject malformed blocks", async () => {
  const source =
    'pm.visualizer.set("{{#each rows}}<p>{{@index}}:{{#if show}}{{name}}{{else}}hidden{{/if}}</p>{{/each}}", {rows:[{show:true,name:"<tag>"},{show:false}]});';
  assert.equal(
    (await fixture(source)).visualization,
    "<p>0:&lt;tag&gt;</p><p>1:hidden</p>",
  );
  assert.equal(
    (await fixture(source + "pm.visualizer.clear();")).visualization,
    null,
  );
  assert.match(
    (await fixture('pm.visualizer.set("{{#each rows}}");')).error,
    /Unclosed/,
  );
});
test("legacy variables, assertions and Postman-style request and response inspection", async () => {
  const result = await fixture(
    `
   postman.setEnvironmentVariable("legacyId","42")
   postman.setGlobalVariable("sharedValue", "value")
   tests["status"]=responseCode.code===201 && responseCode.name==="Created"
   tests["body"]=JSON.parse(responseBody).id===5 && responseTime===30
   tests["header"]=postman.getResponseHeader("X-Id")==="five"
   tests["failed example"]=false
   pm.test("legacy",()=>{
    pm.expect(postman.getEnvironmentVariable("legacyId")).to.equal("42")
    pm.expect(postman.getGlobalVariable("sharedValue")).to.equal("value")
    pm.expect(_.get(data,"test")).to.equal("row")
    pm.expect(iteration).to.equal(2)
   })
   pm.test("request",()=>{
    pm.expect(pm.request.url.getHost()).to.equal("example.org")
    pm.expect(pm.request.url.port).to.equal("8080")
    pm.expect(pm.request.url.query.get("name")).to.equal("a b")
    pm.expect(pm.request.url.getPathWithQuery()).to.equal("/v1/items?name=a+b")
    pm.expect(String(pm.request.url)).to.eql(request.url)
    pm.expect(pm.request.getHeader("accept")).to.eql("application/json")
   })
   pm.test("response",()=>{
    pm.expect(pm.response.size().body).to.equal(8)
    pm.expect(pm.response.headers.one("X-ID").value).to.eql("five")
    pm.expect(pm.response.headers.map(h=>h.key)).to.eql(["x-id"])
    pm.response.to.have.header("x-id",/^fi/)
    pm.response.to.have.body(/id/)
   })
 `,
    {
      request: {
        url: "https://example.org:8080/v1/items?name=a+b",
        headers: { Accept: "application/json" },
      },
      iteration: 2,
      iterationData: { test: "row" },
      response: {
        status: 201,
        statusText: "Created",
        raw: '{"id":5}',
        headers: { "x-id": "five" },
        time: 30,
      },
    },
  );
  assert.deepEqual(
    result.tests?.map((t) => t.pass),
    [true, true, true, true, true, true, false],
    JSON.stringify(result),
  );
  assert.equal(result.changes.Environment.legacyId, "42");
});
test("sandbox loads only bundled packages and parses common CSV and XML results", async () => {
  const result = await fixture(`
   pm.test("bundled packages",()=>{
     pm.expect(pm.require("npm:lodash").sum([2,3])).to.eql(5)
     pm.expect(require("moment").utc("2025-01-01").format("YYYY")).to.eql("2025")
     pm.expect(require("uuid").validate(pm.variables.replaceIn("{{$guid}}"))).to.be.true
     pm.expect(pm.variables.replaceIn("{{$randomExampleEmail}}")).to.include("@example.")
     pm.expect(pm.variables.replaceIn("{{$randomBoolean}}")).to.be.oneOf(["true","false"])
     pm.expect(pm.variables.replaceIn("{{$randomHexColor}}")).to.match(/^#[0-9a-f]{6}$/)
     pm.expect(require("csv-parse/lib/sync")("id,name\\n1,Test",{columns:true})).to.deep.equal([{id:"1",name:"Test"}])
     pm.expect(()=>pm.require("npm:unlisted-package")).to.throw()
   })
   pm.test("xml",async()=>{
     const parser=pm.require("xml2js")
     const doc=await parser.parseStringPromise("<root><id>42</id></root>")
     pm.expect(doc.root.id).to.deep.equal(["42"])
     parser.parseString("<root><id>42</id></root>",{explicitArray:false},(e,x)=>pm.expect(x.root.id).to.equal("42"))
     parser.parseString("<!DOCTYPE root><root/>",e=>pm.expect(e).to.exist)
   })
 `);
  assert.deepEqual(
    result.tests?.map((t) => t.pass),
    [true, true],
    JSON.stringify(result),
  );
});
test("versioned bundled packages and offline Node helpers work without remote resolution", async () => {
  const result = await fixture(`
    pm.test("npm", () => {
      pm.expect(pm.require("npm:lodash@^4.17.0").sum([2,3])).to.equal(5)
      pm.expect(pm.require("npm:yaml@2").parse("ok: true")).to.deep.equal({ok:true})
      pm.expect(()=>pm.require("npm:lodash@^1")).to.throw(/version/)
      pm.expect(()=>pm.require("npm:unavailable@1")).to.throw(/unavailable/)
      pm.expect(()=>pm.require("node:fs")).to.throw(/unavailable/)
    }).test("offline", () => {
      pm.expect(require("node:path").resolve("demo","x")).to.equal("/demo/x")
      pm.expect(require("querystring").parse("a=1&a=2").a).to.deep.equal(["1","2"])
      pm.expect(require("node:buffer").Buffer.from("hello").toString("base64")).to.equal("aGVsbG8=")
      pm.expect(require("atob")("aGVsbG8=")).to.equal("hello")
      pm.expect(new (require("events").EventEmitter)().eventNames()).to.deep.equal([])
    })
  `);
  assert.deepEqual(
    result.tests?.map((t) => t.pass),
    [true, true],
    JSON.stringify(result),
  );
});
test("script paths, nested substitutions, repeated fields, response stream and scheduled callbacks", async () => {
  const result = await fixture(
    `
    pm.test("request", () => {
      pm.expect(pm.execution.location.join("/")).to.equal("Demo/Users/Add")
      pm.expect(pm.execution.location.current).to.equal("Add")
      pm.expect(pm.variables.replaceIn("{{alias}}")).to.equal("Ada")
      pm.expect(pm.variables.replaceIn("{{$randomBankAccount}}")).to.match(/^[0-9]{8}$/)
      pm.expect(pm.variables.replaceIn("{{loop}}")).to.equal("{{loop}}")
      pm.expect(pm.request.getHeaders({multiValue:true,ignoreCase:true})["x-demo"]).to.deep.equal(["1","2"])
      pm.expect(pm.request.url.query.map(x=>x.value)).to.deep.equal(["a","b"])
      pm.expect(pm.request.body.urlencoded.get("field")).to.equal("x")
      pm.expect(pm.request.body.toJSON().mode).to.equal("urlencoded")
      pm.expect(pm.response.stream.toString()).to.equal("हेलो")
      pm.expect(pm.response.responseSize).to.equal(pm.response.stream.length)
      pm.response.to.be.methodNotAllowed
    })
    const timer=setTimeout(()=>{throw Error("cancelled")},3)
    clearTimeout(timer)
    setTimeout(()=>pm.test("later",()=>pm.expect(pm.response.code).to.equal(405)),1)
  `,
    {
      location: ["Demo", "Users", "Add"],
      variables: { alias: "{{name}}", name: "Ada", loop: "{{loop}}" },
      request: {
        name: "Add",
        url: "https://example.org/?x=a&x=b",
        headers: [
          { key: "x-demo", value: "1" },
          { key: "X-Demo", value: "2" },
        ],
        body: {
          mode: "urlencoded",
          urlencoded: [{ key: "field", value: "x" }],
        },
      },
      response: { status: 405, raw: "हेलो" },
    },
  );
  assert.deepEqual(
    result.tests?.map((t) => t.pass),
    [true, true],
    JSON.stringify(result),
  );
});
test("ten approved broker calls in order and no eleventh call", async () => {
  let count = 0;
  const result = await fixture(
    `
    for(let i=0;i<10;i++) {
      const r = await pm.execution.runRequest("demo")
      pm.test("call",()=>pm.expect(r.json()).to.equal(i))
    }
    try { await pm.execution.runRequest("demo"); throw Error("missing limit") }
    catch(e){pm.expect(e.message).to.match(/Limit 10/)}
  `,
    {},
    () => ({ response: { status: 200, raw: String(count++) } }),
  );
  assert.equal(count, 10);
  assert.equal(result.error, undefined);
  assert.ok(result.tests.every((t) => t.pass));
});
test("broker-backed requests support callbacks, async operations, scoped overrides and denial", async () => {
  const calls = [];
  const result = await fixture(
    `
   pm.environment.set("id","original")
   pm.sendRequest("https://example.org",(err,res)=>{
     pm.test("callback",()=>{pm.expect(err).to.equal(null);pm.expect(res.json().value).to.equal(12)})
   })
   const next=await pm.execution.runRequest("known",{variables:{id:"override"}})
   pm.test("referenced",()=>next.to.have.status(200))
   pm.sendRequest("https://declined.example.org",(err,res)=>{
     pm.test("denied",()=>{pm.expect(err.message).to.match(/declined/);pm.expect(res).to.equal(undefined)})
   })
 `,
    {},
    (message) => {
      calls.push(message);
      return calls.length === 3
        ? { error: "declined" }
        : {
            response: {
              status: 200,
              statusText: "OK",
              time: 14,
              raw: '{"value":12}',
              headers: {},
            },
          };
    },
  );
  assert.deepEqual(
    result.tests?.map((t) => t.pass),
    [true, true, true],
    JSON.stringify(result),
  );
  assert.deepEqual(
    calls.map((x) => [x.kind, x.variables.id]),
    [
      ["sendRequest", "original"],
      ["runRequest", "override"],
      ["sendRequest", "original"],
    ],
  );
  assert.equal(calls[1].input, "known");
});
test("negative JSON assertions distinguish plain text from valid JSON", async () => {
  for (const raw of ["text", "{}"]) {
    const result = await fixture(
      'pm.test("format",()=>pm.response.to.not.be.json);pm.test("body",()=>pm.response.not.to.have.jsonBody())',
      { response: { status: 200, raw } },
    );
    assert.deepEqual(
      result.tests.map((t) => t.pass),
      [raw === "text", raw === "text"],
    );
  }
});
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
