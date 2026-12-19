import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDataset,
  aggregate,
  serializeReport,
  executeRun,
  MAX_FILE,
} from "./datasets.js";
const requests = [
  { id: "two", method: "GET", name: "Read" },
  { id: "one", method: "POST", name: "Write" },
];
const runOpts = () => ({
  requests,
  rows: [{ id: "x" }, { id: "y" }],
  signal: new AbortController().signal,
  onResult: () => {},
  send: async () => ({ status: 200, pass: true }),
});
test("CSV supports BOM, CRLF, commas, escaped quotes, embedded newlines and empty values", () => {
  assert.deepEqual(
    parseDataset(
      '\ufeffid,name,notes\r\n001,"Maya, S.","a ""quote""\nline"\r\n2,सूर्य,\r\n',
      "ROWS.CSV",
    ),
    [
      { id: "001", name: "Maya, S.", notes: 'a "quote"\nline' },
      { id: "2", name: "सूर्य", notes: "" },
    ],
  );
});
test("JSON preserves scalar text and normalizes numbers, null and boolean for interpolation", () => {
  assert.deepEqual(
    parseDataset(
      '[{"id":"001","size":3,"active":false,"age":null}]',
      "rows.json",
    ),
    [{ id: "001", size: "3", active: "false", age: "null" }],
  );
});
test("malformed, ambiguous and oversized inputs are rejected", () => {
  for (const bad of [
    "",
    "name",
    "name,name\n1,2",
    "a,b\n1",
    'a\n"broken',
    'a\n"ok"x',
    'a\nb"c',
    "__proto__\nvalue",
    "x\n" + "x\n".repeat(101),
  ])
    assert.throws(() => parseDataset(bad, "a.csv"));
  for (const bad of [
    "[]",
    "{}",
    "[1]",
    "[{}]",
    '[{"id":{}}]',
    '[{"constructor":4}]',
    '[{"key":[]}]',
    "[{",
    '[{"number":1e999}]',
  ])
    assert.throws(() => parseDataset(bad, "a.json"));
  assert.throws(() => parseDataset("x".repeat(MAX_FILE + 1), "a.csv"));
  assert.throws(() => parseDataset("id\n1", "a.txt"));
});
test("ordered runs never overlap and do not leak mutated variables to later requests", async () => {
  const calls = [],
    results = [];
  let active = 0;
  const opts = runOpts();
  const state = await executeRun({
    ...opts,
    delay: 1,
    onResult: (r) => results.push(r),
    send: async (i, vars) => {
      assert.equal(++active, 1);
      calls.push([i.id, vars.id]);
      vars.id = "mutated";
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      return {
        pass: i.method === "GET",
        status: i.method === "GET" ? 200 : 409,
        time: i.method === "GET" ? 10 : 30,
        failedTests: 2,
        raw: "sensitive",
        summary: "sensitive",
      };
    },
  });
  assert.equal(state, "Complete");
  assert.deepEqual(calls, [
    ["two", "x"],
    ["one", "x"],
    ["two", "y"],
    ["one", "y"],
  ]);
  assert.equal(opts.rows[0].id, "x");
  assert.deepEqual(aggregate(results), {
    completed: 4,
    passed: 2,
    failed: 2,
    failedTests: 4,
    cancelled: 0,
    averageMs: 20,
    maximumMs: 30,
  });
  assert.ok(!JSON.stringify(results).includes("sensitive"));
});
test("stop on failure, cancellation, delay abort and maximum limits", async () => {
  const opts = runOpts(),
    controller = new AbortController();
  let count = 0;
  const onResult = () => count++;
  assert.equal(
    await executeRun({
      ...opts,
      onResult,
      stopOnFailure: true,
      send: async () => ({ pass: false, status: 400 }),
    }),
    "Stopped",
  );
  assert.equal(count, 1);
  assert.equal(
    await executeRun({ ...opts, onResult, send: async () => undefined }),
    "Stopped",
  );
  assert.equal(count, 2);
  const running = executeRun({
    ...opts,
    onResult,
    signal: controller.signal,
    delay: 30000,
  });
  setTimeout(() => controller.abort(), 10);
  assert.equal(await running, "Stopped");
  assert.equal(count, 3);
  await assert.rejects(executeRun({ ...opts, rows: Array(51).fill({}) }));
  await assert.rejects(executeRun({ ...opts, delay: -1 }));
  await assert.rejects(executeRun({ ...opts, delay: 30001 }));
});
test("safe reports contain only non-sensitive metadata and prevent spreadsheet formulas", () => {
  const results = [
    {
      method: '=HYPERLINK("SECRET")',
      request: 1,
      iteration: 2,
      status: 200,
      durationMs: 31,
      failedTests: 0,
      outcome: "PASS",
      name: "SECRET",
      summary: "SECRET",
      raw: "SECRET",
      variables: { secret: "SECRET" },
    },
  ];
  for (const format of ["json", "csv"])
    assert.doesNotMatch(
      serializeReport(results, format),
      /SECRET|HYPERLINK|variables|summary":"SECRET/,
    );
  assert.match(serializeReport(results, "csv"), /2,1,OTHER,200,PASS,31,0/);
  assert.equal(
    JSON.parse(serializeReport(results, "json")).summary.averageMs,
    31,
  );
});
test("runner handles forward jumps, skipped requests and stopping one iteration without replay", async () => {
  const opts = runOpts(),
    calls = [],
    reports = [];
  const settings = {
    ...opts,
    requests: ["a", "b", "c"].map((id) => ({
      id,
      name: "step " + id,
      method: "GET",
    })),
    onResult: (r) => reports.push(r),
    send: async (req, vars, ctx) => {
      calls.push(req.id);
      return ctx.iteration === 1
        ? { pass: true, next: null }
        : {
            pass: true,
            skipped: req.id === "a",
            next: req.id === "a" ? "step c" : undefined,
          };
    },
  };
  assert.equal(await executeRun(settings), "Complete");
  assert.deepEqual(calls, ["a", "c", "a"]);
  assert.equal(reports[0].outcome, "SKIPPED");
  await assert.rejects(
    executeRun({ ...settings, send: async () => ({ pass: true, next: "a" }) }),
    /later request/,
  );
});
