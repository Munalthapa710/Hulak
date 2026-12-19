import { buildSync } from "esbuild";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function compileLibraries() {
  return buildSync({
    entryPoints: ["sandbox-libs.js"],
    bundle: true,
    write: false,
    platform: "browser",
    target: "es2022",
    format: "iife",
    globalName: "RelaySandbox",
    minify: true,
    legalComments: "inline",
  }).outputFiles[0].text;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  writeFileSync(
    new URL("./sandbox-libs.generated.txt", import.meta.url),
    compileLibraries(),
  );
