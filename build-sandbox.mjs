import { buildSync } from "esbuild";
import { writeFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function compileLibraries() {
  const lock = JSON.parse(
    readFileSync(new URL("./package-lock.json", import.meta.url)),
  );
  const versions = Object.fromEntries(
    Object.keys(lock.packages[""].dependencies).map((name) => [
      name,
      lock.packages["node_modules/" + name]?.version,
    ]),
  );
  return buildSync({
    entryPoints: ["src/lib/sandbox-libs.js"],
    bundle: true,
    write: false,
    platform: "browser",
    target: "es2022",
    format: "iife",
    globalName: "RelaySandbox",
    // Never expose a host process or a filesystem to browser-side path helpers.
    define: {
      RELAY_PACKAGE_VERSIONS: JSON.stringify(versions),
      "process.cwd": "sandboxCwd",
    },
    banner: { js: 'function sandboxCwd(){return "/"}' },
    minify: true,
    legalComments: "inline",
  }).outputFiles[0].text;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  writeFileSync(
    new URL("./sandbox-libs.generated.txt", import.meta.url),
    compileLibraries(),
  );
