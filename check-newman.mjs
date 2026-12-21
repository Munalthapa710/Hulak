// Optional local interoperability check. Only uses the fixed synthetic fixture.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import assert from "node:assert/strict";
import {
  build,
  importCollection,
  toPostman,
  exportCollection,
} from "./src/lib/core.js";
import { isolatedApi } from "./fixtures/isolated-api.mjs";
const newman = createRequire(import.meta.url)("newman");
const fixture = JSON.parse(
  await readFile(
    new URL(
      "./fixtures/relay-isolated.postman_collection.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const server = createServer(isolatedApi);
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const origin = "http://127.0.0.1:" + server.address().port;
  fixture.variable[0].value = origin;
  const vars = Object.fromEntries(
    fixture.variable.map(({ key, value }) => [key, value]),
  );
  const { items, layout, policies } = importCollection(fixture);
  async function run(collection) {
    const report = await new Promise((resolve, reject) =>
      newman.run(
        {
          collection: structuredClone(collection),
          insecureFileRead: false,
          timeout: 25000,
          timeoutRequest: 5000,
          timeoutScript: 4000,
          ignoreRedirects: true,
        },
        (err, summary) => (err ? reject(err) : resolve(summary.run)),
      ),
    );
    assert.deepEqual(
      report.failures.map((f) => f.error.message),
      [],
    );
    assert.equal(report.stats.assertions.total, 6);
    console.log(
      "Newman:",
      report.executions.length,
      "requests,",
      report.stats.assertions.total,
      "assertions passed",
    );
    return report.executions.map(({ response }) => [
      response.code,
      JSON.parse(response.stream.toString()),
    ]);
  }
  const reference = await run(fixture);
  const actual = [];
  for (const item of items) {
    const [url, opts] = build(item, vars);
    assert.equal(new URL(url).origin, origin);
    const response = await fetch(url, { ...opts, redirect: "error" });
    actual.push([response.status, await response.json()]);
  }
  assert.deepEqual(actual, reference);
  console.log("Relay matched all responses");
  assert.deepEqual(await run(toPostman(items, layout, policies)), reference);
  assert.deepEqual(
    await run(exportCollection(items, layout[0], policies)),
    reference,
  );
  console.log("Relay export passed in Newman");
} finally {
  server.close();
}
