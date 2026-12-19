import { localRef, inspectSpec, parseSpec } from "./spec-studio.js";
export const rules = {
  ids: "Operation IDs",
  docs: "Summaries",
  errors: "Error responses",
  security: "Explicit security policy",
  tls: "HTTPS server URLs",
  tags: "Tags",
};
const verbs = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "options",
  "head",
  "trace",
];
function routes(doc) {
  const map = new Map();
  for (const [path, raw] of Object.entries(doc.paths)) {
    if (!path.startsWith("/")) continue;
    const entry = localRef(doc, raw);
    for (const verb of verbs) {
      const op = entry[verb];
      if (!op) continue;
      const params = [
        ...(entry.parameters || []),
        ...(op.parameters || []),
      ].map((p) => localRef(doc, p));
      map.set(verb.toUpperCase() + " " + path, {
        op,
        params: new Map(params.map((p) => [p.in + " " + p.name, p])),
      });
    }
  }
  return map;
}
export function auditSpec(doc, baseline, enabled = Object.keys(rules)) {
  const findings = [];
  const warn = (rule, at, message) => {
    if (enabled.includes(rule) || rule === "breaking")
      findings.push({ rule, at, message });
  };
  function servers(item, at) {
    if (!Array.isArray(item.servers)) return;
    for (const s of item.servers)
      if (!/^https:\/\//i.test(s?.url || "") && !/^\/(?!\/)/.test(s?.url || ""))
        warn("tls", at, "Use HTTPS or a relative server path.");
  }
  servers(doc, "API");
  for (const [path, raw] of Object.entries(doc.paths))
    if (path.startsWith("/")) servers(localRef(doc, raw), path);
  const current = routes(doc);
  for (const [at, { op }] of current) {
    if (!String(op.operationId || "").trim())
      warn("ids", at, "Add a unique operationId.");
    if (!String(op.summary || "").trim())
      warn("docs", at, "Summarize the operation.");
    if (!Array.isArray(op.tags) || !op.tags.length)
      warn("tags", at, "Add a resource tag.");
    if (
      !Object.keys(op.responses || {}).some((k) =>
        /^(default|[45](?:XX|\d\d))$/.test(k),
      )
    )
      warn("errors", at, "Document an error response.");
    if (!Array.isArray(op.security ?? doc.security))
      warn(
        "security",
        at,
        "Declare security requirements or [] for public access.",
      );
    servers(op, at);
  }
  if (baseline)
    for (const [at, old] of routes(baseline)) {
      const next = current.get(at);
      if (!next) {
        warn("breaking", at, "Operation removed.");
        continue;
      }
      for (const [name, p] of next.params)
        if (p.required && !old.params.get(name)?.required)
          warn("breaking", at, "New required parameter · " + name);
      if (
        localRef(doc, next.op.requestBody)?.required &&
        !localRef(baseline, old.op.requestBody)?.required
      )
        warn("breaking", at, "Request body is now required.");
      for (const status of Object.keys(old.op.responses || {}))
        if (
          /^2/.test(status) &&
          !Object.hasOwn(next.op.responses || {}, status)
        )
          warn("breaking", at, "Removed success response · " + status);
    }
  return findings;
}
export function checked(source) {
  const doc = parseSpec(source),
    { errors } = inspectSpec(doc);
  if (errors.length) throw Error(errors[0]);
  return doc;
}
