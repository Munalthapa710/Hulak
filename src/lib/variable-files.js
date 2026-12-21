import { checkRows, protectedKey } from "./variables.js";
import { credentialKeys } from "./scope-policy.js";
import { tokens } from "./url-preview.js";

// Keep credentials, including the inputs used to build them, off disk.
function sensitiveNames(rows, policies) {
  const sensitive = credentialKeys(policies);
  const refs = new Map();
  for (const row of rows) {
    if (
      row.private ||
      protectedKey(row.key) ||
      /:\/\/[^/\s]*@|[?&][^=&#]*(token|secret|password|key|auth|signature)=|^\s*(Basic|Bearer)\s/i.test(
        row.value,
      )
    )
      sensitive.add(row.key);
    if (!refs.has(row.key)) refs.set(row.key, new Set());
    for (const { key } of tokens(row.value)) {
      if (!key) continue;
      if (key.startsWith("vault:") || protectedKey(key)) sensitive.add(key);
      refs.get(row.key).add(key);
    }
  }
  for (const key of sensitive)
    for (const input of refs.get(key) || []) sensitive.add(input);
  // Also omit templates which embed a secret.
  const dependents = new Map();
  for (const [key, inputs] of refs)
    for (const input of inputs) {
      if (!dependents.has(input)) dependents.set(input, new Set());
      dependents.get(input).add(key);
    }
  for (const key of sensitive)
    for (const other of dependents.get(key) || []) sensitive.add(other);
  return sensitive;
}

export function importVariables(data, rows, policies = {}) {
  const kind = data?._postman_variable_scope;
  if (
    !["environment", "globals", "global"].includes(kind) ||
    !Array.isArray(data.values)
  )
    throw Error("Choose a Postman environment or globals JSON file.");
  const scope = kind === "environment" ? "Environment" : "Global";
  const name =
    (typeof data.name === "string" && data.name.trim()) ||
    "Imported environment";
  let target = "";
  if (scope === "Environment") {
    target = name;
    const existing = new Set(
      rows.filter((v) => v.scope === scope).map((v) => v.target),
    );
    for (let i = 2; existing.has(target); i++) target = name + " (" + i + ")";
  }
  const taken = new Set(
    rows
      .filter((v) => v.scope === scope && v.target === target)
      .map((v) => v.key),
  );
  const added = [];
  for (const item of data.values) {
    const key = typeof item?.key === "string" ? item.key.trim() : "";
    if (
      !/^[-\w.]{1,100}$/.test(key) ||
      taken.has(key) ||
      (item.value != null &&
        !["string", "number", "boolean"].includes(typeof item.value))
    )
      continue;
    taken.add(key);
    added.push({
      key,
      scope,
      target,
      value: String(item.value ?? ""),
      enabled: item.enabled !== false && !item.disabled,
      shared: false,
      private: item.type === "secret" || item.type === "sensitive",
    });
  }
  if (!added.length)
    throw Error(
      "No new variables. Existing names and unsupported entries were skipped.",
    );
  const list = [...rows, ...added];
  checkRows(list);
  const secrets = sensitiveNames(list, policies);
  for (const v of added) if (secrets.has(v.key)) v.private = true;
  const skipped = data.values.length - added.length;
  return {
    list,
    scope,
    target,
    notice:
      added.length +
      " imported into " +
      (target || "Globals") +
      ". " +
      skipped +
      " skipped. Review storage before saving. Session values disappear on reload.",
  };
}

export function exportVariables(rows, scope, target, policies = {}) {
  if (!["Global", "Environment"].includes(scope))
    throw Error("Choose Globals or an environment.");
  checkRows(rows);
  const secrets = sensitiveNames(rows, policies);
  const selected = rows.filter((v) => v.scope === scope && v.target === target);
  const byName = new Map();
  for (const v of selected) {
    if (secrets.has(v.key)) continue;
    const old = byName.get(v.key);
    if (!old || (v.enabled !== old.enabled ? v.enabled : !v.shared))
      byName.set(v.key, v);
  }
  const values = Array.from(byName.values(), ({ key, value, enabled }) => ({
    key,
    value,
    enabled,
    type: "default",
  }));
  return {
    data: {
      id: crypto.randomUUID(),
      name: target || "Globals",
      values,
      _postman_variable_scope: scope === "Global" ? "globals" : "environment",
      _postman_exported_at: new Date().toISOString(),
      _postman_exported_using: "Relay",
    },
    skipped: selected.length - values.length,
  };
}
