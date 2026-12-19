import test from "node:test";
import assert from "node:assert/strict";
import {
  armScript,
  executeFlow,
  isArmed,
  runArmedScript,
  runScript,
} from "./scripting.js";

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
