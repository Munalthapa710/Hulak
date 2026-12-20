import { fieldRows, graphFields } from "./body.js";
import { pathTemplate } from "./path-params.js";
export const scopes = ["Global", "Collection", "Environment"];
export const protectedKey = (k) =>
  /token|pass(word|wd)?|secret|auth|cookie|api[-_]?key|private[-_]?key|credential/i.test(
    k,
  );
export const dynamic = {
  $guid: () => crypto.randomUUID(),
  $randomUUID: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
};
export function checkRows(rows, publicOnly = false) {
  if (!Array.isArray(rows) || rows.length > 500)
    throw Error("Use up to 500 variables.");
  const seen = new Set();
  for (const row of rows) {
    if (
      !row ||
      !scopes.includes(row.scope) ||
      typeof row.key !== "string" ||
      !/^[-a-zA-Z0-9_.]{1,100}$/.test(row.key) ||
      typeof row.value !== "string" ||
      row.value.length > 8192 ||
      typeof row.target !== "string" ||
      typeof row.enabled !== "boolean"
    )
      throw Error(
        "Give every variable a valid name. Use letters, numbers, dots, underscores or hyphens.",
      );
    if ((row.scope === "Global") !== !row.target)
      throw Error("Choose a collection or environment.");
    if ((publicOnly || row.shared) && (protectedKey(row.key) || row.private))
      throw Error("Keep credentials private.");
    const id = JSON.stringify([
      row.scope,
      row.target,
      row.key,
      publicOnly || !!row.shared,
    ]);
    if (seen.has(id))
      throw Error("Duplicate variable " + row.key + " in " + row.scope);
    seen.add(id);
  }
}
export function selectRows(rows, group, environment) {
  const selected = Object.create(null);
  for (const scope of scopes)
    for (const shared of [true, false])
      for (const row of rows) {
        if (
          row.enabled &&
          !!row.shared === shared &&
          row.scope === scope &&
          row.target ===
            { Global: "", Collection: group, Environment: environment }[scope]
        )
          selected[row.key] = row;
      }
  return selected;
}
export function values(rows, group, env) {
  return Object.fromEntries(
    Object.entries(selectRows(rows, group, env)).map(([k, row]) => [
      k,
      row.value,
    ]),
  );
}
export function expand(text, vars, trail = [], budget = { left: 5000 }) {
  if (trail.length > 12) throw Error("Too many nested variables");
  let size = 0;
  return text.replace(/{{\s*([^{}]+?)\s*}}/g, (_, k) => {
    if (--budget.left < 0) throw Error("Too many variable references");
    if (trail.includes(k)) throw Error("Circular variable " + k);
    if (Object.hasOwn(dynamic, k)) return dynamic[k]();
    if (!Object.hasOwn(vars, k)) throw Error("Missing variable " + k);
    const v = expand(String(vars[k]), vars, [...trail, k], budget);
    size += v.length;
    if (size > 1000000) throw Error("Expanded value too large");
    return v;
  });
}
export function importedRows(data, requests) {
  const rows = [];
  for (const target of new Set(requests.map((r) => r.group))) {
    for (const v of data.variable || []) {
      if (
        v.type === "secret" ||
        protectedKey(v.key) ||
        !/^[-a-zA-Z0-9_.]{1,100}$/.test(v.key)
      )
        continue;
      rows.push({
        scope: "Collection",
        target,
        key: v.key,
        value: String(v.value ?? ""),
        enabled: !v.disabled,
        shared: false,
      });
    }
  }
  return rows;
}
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
export function curl(r) {
  const parts = [
    "curl",
    "--globoff",
    "--request",
    quote(r.method),
    "--url",
    quote(
      pathTemplate(r, (key, value) =>
        protectedKey(key) ? "[REDACTED]" : value,
      ),
    ),
  ];
  for (const line of r.headers.split("\n").filter((x) => x.trim())) {
    const k = line.split(":")[0];
    if (r.bodyMode === "formdata" && k.toLowerCase() === "content-type")
      continue;
    parts.push("--header", quote(protectedKey(k) ? k + ": [REDACTED]" : line));
  }
  if (!["HEAD", "GET"].includes(r.method) && r.bodyMode !== "none") {
    if (r.bodyMode === "binary")
      parts.push("--data-binary", quote("@/path/to/file"));
    else if (["formdata", "urlencoded"].includes(r.bodyMode)) {
      for (const row of fieldRows(r.body).filter((v) => v.enabled && v.key)) {
        const value = protectedKey(row.key) ? "[REDACTED]" : row.value;
        parts.push(
          r.bodyMode === "urlencoded"
            ? "--data-urlencode"
            : row.type === "file"
              ? "--form"
              : "--form-string",
          quote(
            row.key + "=" + (row.type === "file" ? "@/path/to/file" : value),
          ),
        );
      }
    } else if (r.body) {
      if (!/^content-type:/im.test(r.headers))
        parts.push(
          "--header",
          quote(
            "Content-Type: " +
              (r.bodyMode === "text" ? "text/plain" : "application/json"),
          ),
        );
      let body = r.body;
      if (r.bodyMode === "graphql") {
        const doc = graphFields(r.body);
        body =
          '{"query":' +
          JSON.stringify(doc.query) +
          ',"variables":' +
          (doc.variables.trim() || "{}") +
          (doc.operationName
            ? ',"operationName":' + JSON.stringify(doc.operationName)
            : "") +
          "}";
      }
      parts.push("--data-raw", quote(body));
    }
  }
  return parts.join(" ");
}
