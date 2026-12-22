import { checkRows } from "./variables.js";

const prefix = "hulak:tab-tokens:";

export function restoreTokens(workspace, rows, policies) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(prefix + workspace));
    if (!saved) return { rows, policies };
    const tokens = saved.rows.filter((v) => v.private && !v.shared && v.tabToken);
    const merged = [...rows, ...tokens];
    checkRows(merged);
    const restored = { ...policies };
    for (const { target, key, value } of saved.folders) {
      const policy = restored[target];
      if (!policy?.variables || typeof value !== "string" || value.length > 8192) continue;
      restored[target] = {
        ...policy,
        variables: policy.variables.map((v) =>
          v.key === key && v.type === "secret" && !v.value
            ? { ...v, value, tabToken: true }
            : v,
        ),
      };
    }
    return { rows: merged, policies: restored };
  } catch {
    return { rows, policies };
  }
}

export function storeTokens(workspace, list, policies) {
  const rows = list.filter((v) => v.tabToken && v.private && !v.shared);
  const folders = [];
  for (const [target, policy] of Object.entries(policies)) {
    for (const v of policy.variables || []) {
      if (v.tabToken && v.type === "secret")
        folders.push({ target, key: v.key, value: v.value });
    }
  }
  if (rows.length || folders.length)
    sessionStorage.setItem(prefix + workspace, JSON.stringify({ rows, folders }));
  else sessionStorage.removeItem(prefix + workspace);
}

export function clearTabTokens() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  } catch {
    // Storage may be blocked. Do not prevent sign-out.
  }
}
