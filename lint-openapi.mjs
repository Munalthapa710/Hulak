import { readFileSync } from "node:fs";
import { checked, auditSpec } from "./src/lib/governance.js";
try {
  const [file, old] = process.argv.slice(2);
  if (!file)
    throw Error("Usage: npm run lint:api -- current.yaml [previous.yaml]");
  const load = (f) => checked(readFileSync(f, "utf8"));
  const report = auditSpec(load(file), old ? load(old) : null);
  console.log(JSON.stringify(report, null, 2));
  if (report.length) process.exitCode = 1;
} catch (e) {
  console.error(JSON.stringify({ error: e.message }));
  process.exitCode = 2;
}
