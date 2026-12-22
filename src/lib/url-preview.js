import { selectRows, protectedKey, dynamic, expand } from "./variables.js";
import { credentialKeys } from "./scope-policy.js";

export function previewValues(rows, group, env, path, policies) {
  const picked = selectRows(rows, group, env);
  const secret = credentialKeys(policies);
  for (const node of path) {
    for (const row of policies[node.id]?.variables || []) {
      if (row.disabled || picked[row.key]?.scope === "Environment") continue;
      picked[row.key] = {
        ...row,
        scope: "Folder",
        target: node.id,
        private: row.type === "secret",
      };
    }
  }
  // Expand only when the entire dependency chain is safe to display.
  const values = Object.fromEntries(
    Object.entries(picked).map(([key, row]) => [key, row.value]),
  );
  return (key) => {
    const row = picked[key];
    const meta = { scope: row?.scope || "Unresolved", target: row?.target };
    if (Object.hasOwn(dynamic, key))
      return { scope: "Dynamic", value: "Generated when sent" };
    if (key.startsWith("vault:"))
      return { scope: "Vault", value: "Hidden", masked: true };
    if (!row)
      return {
        ...meta,
        value: "",
        missing: true,
        editable:
          !protectedKey(key) &&
          !secret.has(key) &&
          /^[-a-zA-Z0-9_.]{1,100}$/.test(key),
      };
    const seen = new Set();
    function inspect(name) {
      if (seen.has(name)) return;
      seen.add(name);
      const v = picked[name];
      if (
        protectedKey(name) ||
        secret.has(name) ||
        name.startsWith("vault:") ||
        v?.private ||
        v?.type === "secret"
      )
        throw Error("private");
      if (Object.hasOwn(dynamic, name)) throw Error("dynamic");
      if (!v) return;
      if (
        /:\/\/[^/\s]*@|(?:[?&](?:[^=&#]*(?:token|secret|password|key|auth|signature))=)|^\s*(?:Basic|Bearer)\s/i.test(
          v.value,
        )
      )
        throw Error("private");
      for (const m of v.value.matchAll(/{{\s*([^{}]+?)\s*}}/g)) inspect(m[1]);
    }
    try {
      inspect(key);
      return {
        ...meta,
        value: expand("{{" + key + "}}", values),
        editable: true,
        raw: row.value,
        shared: !!row.shared,
      };
    } catch (e) {
      if (e.message === "private")
        return { ...meta, value: "Hidden", masked: true, ...(row.tabToken && { tabToken: true }) };
      if (e.message === "dynamic")
        return { ...meta, value: "Generated when sent" };
      return { ...meta, value: "Unresolved reference", missing: true };
    }
  };
}
export function tokens(text) {
  const parts = [];
  let offset = 0;
  for (const m of text.matchAll(/{{\s*([^{}]+?)\s*}}/g)) {
    if (m.index > offset) parts.push({ text: text.slice(offset, m.index) });
    offset = m.index + m[0].length;
    parts.push({ text: m[0], start: m.index, end: offset, key: m[1] });
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}
