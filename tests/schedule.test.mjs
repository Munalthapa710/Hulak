import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { monitorWorkflow } from "../src/lib/schedule.js";
import { spawnSync } from "node:child_process";

const config = { frequency: "daily", expected: 204, limit: 2300 };
test("Monitor exports fixed UTC schedules with manual dispatch and minimal permissions", () => {
  for (const [frequency, cron] of [
    ["hourly", "17 * * * *"],
    ["daily", "17 9 * * *"],
    ["weekly", "17 9 * * 1"],
  ]) {
    const yaml = monitorWorkflow({
      ...config,
      frequency,
      url: "https://private.example",
      headers: "TOP_SECRET",
    });
    assert.doesNotMatch(yaml, /private.example|TOP_SECRET/);
    const workflow = parse(yaml);
    assert.deepEqual(workflow.on, {
      workflow_dispatch: {},
      schedule: [{ cron }],
    });
    assert.deepEqual(workflow.permissions, { contents: "read" });
    const steps = workflow.jobs.health.steps;
    assert.equal(steps[0].with["persist-credentials"], false);
    assert.equal(steps[1].with["node-version"], 24);
    assert.equal(
      steps[2].env.RELAY_HEALTH_URL,
      "${{ secrets.RELAY_HEALTH_URL }}",
    );
    assert.ok(
      steps[2].run.endsWith(
        'node ./relay-monitor.mjs "$RELAY_HEALTH_URL" 60 204 2300 --once\n',
      ),
    );
  }
});
test("Template refuses unknown profiles, injected text and invalid thresholds", () => {
  for (const v of [
    { frequency: "constructor" },
    { frequency: "daily\nmalicious" },
    { limit: "3000; echo 1" },
    { expected: "200" },
    { limit: 1.5 },
    { expected: 600 },
    { expected: 199 },
    { limit: 15001 },
    { limit: 0 },
  ]) {
    assert.throws(() => monitorWorkflow({ ...config, ...v }));
  }
});
test("Generated secret validation uses the downloadable script without printing secrets or probing", () => {
  const step = parse(monitorWorkflow(config)).jobs.health.steps.at(-1);
  const js = step.run.split("<<'JS'\n")[1].split("\nJS\n")[0];
  for (const [value, status] of [
    ["https://example.org/health", 0],
    ["", 1],
    ["http://example.org/health", 1],
    ["https://private@example.org", 1],
    ["https://example.org/?key=private", 1],
  ]) {
    const result = spawnSync(process.execPath, ["--input-type=module"], {
      input: js,
      encoding: "utf8",
      cwd: new URL("../public", import.meta.url),
      env: { ...process.env, RELAY_HEALTH_URL: value },
    });
    assert.equal(result.status, status, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /private|example\.org/);
  }
});
