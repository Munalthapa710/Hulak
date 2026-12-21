import { credentialKeys } from "./scope-policy.js";
import { protectedKey, selectRows } from "./variables.js";

// Never provide a private value or a lower-scope fallback for it to the validator.
export function schemaValues({ rows, r, env, path, policies }) {
  const picked = selectRows(rows, r.group, env);
  const secret = credentialKeys(policies);
  for (const node of path) {
    for (const row of policies[node.id]?.variables || []) {
      if (!row.disabled && picked[row.key]?.scope !== "Environment")
        picked[row.key] = row;
    }
  }
  return Object.fromEntries(
    Object.entries(picked)
      .filter(
        ([k, row]) =>
          !row.private &&
          row.type !== "secret" &&
          !protectedKey(k) &&
          !secret.has(k) &&
          !k.startsWith("vault:"),
      )
      .map(([k, row]) => [k, row.value]),
  );
}
