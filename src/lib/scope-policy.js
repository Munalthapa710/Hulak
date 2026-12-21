import { protectedKey } from "./variables.js";
import { entries } from "./collections.js";

const reference = /^{{\s*(?:vault:)?[-\w.]+\s*}}$/;
const fields = {
  bearer: ["token"],
  basic: ["username", "password"],
  digest: ["username", "password"],
  ntlm: ["username", "password", "domain", "workstation"],
  awsv4: ["accessKey", "secretKey", "sessionToken"],
  oauth2: ["accessToken"],
  apiKey: ["value"],
  custom: ["value"],
};
export function portableAuth(auth) {
  if (!auth || auth.type === "inherit") return undefined;
  if (auth.type === "none") return { type: "none" };
  if (!Object.hasOwn(fields, auth.type))
    throw Error("Unsupported authorization type.");
  const out = { type: auth.type };
  if (auth.type === "awsv4") {
    out.service = auth.service || "";
    out.region = auth.region || "";
  }
  if (auth.type === "apiKey") {
    out.name = auth.name || "";
    out.location = auth.location === "query" ? "query" : "header";
  }
  for (const key of fields[auth.type]) {
    const value = auth[key] || "";
    if (reference.test(value)) out[key] = value;
    else if (value || auth.type === "oauth2" || auth.required?.includes(key))
      (out.required ??= []).push(key);
  }
  return out;
}
export function readAuth(auth) {
  if (auth == null) return;
  const value = (key) =>
    String(auth[auth.type]?.find?.((f) => f.key === key)?.value ?? "");
  switch (auth.type) {
    case "noauth":
      return { type: "none" };
    case "bearer":
      return portableAuth({ type: "bearer", token: value("token") });
    case "oauth2": {
      if (
        !Array.isArray(auth.oauth2) ||
        (value("addTokenTo") && value("addTokenTo") !== "header") ||
        (value("headerPrefix") && !/^Bearer$/i.test(value("headerPrefix")))
      )
        throw Error(
          "Unsupported Postman OAuth 2.0 settings. Choose a Bearer header.",
        );
      return portableAuth({
        type: "oauth2",
        accessToken: value("accessToken"),
      });
    }
    case "awsv4":
      if (value("addAuthDataToQuery") === "true")
        throw Error(
          "Unsupported Postman AWS query signing. Choose request headers.",
        );
      return portableAuth({
        type: "awsv4",
        accessKey: value("accessKey"),
        secretKey: value("secretKey"),
        sessionToken: value("sessionToken"),
        region: value("region"),
        service: value("service"),
      });
    case "ntlm":
      return portableAuth({
        type: "ntlm",
        username: value("username"),
        password: value("password"),
        domain: value("domain"),
        workstation: value("workstation"),
      });
    case "digest":
    case "basic":
      return portableAuth({
        type: auth.type,
        username: value("username"),
        password: value("password"),
      });
    case "apikey": {
      const location = value("in") || "header";
      if (!["header", "query"].includes(location))
        throw Error("Unsupported API key location.");
      return portableAuth({
        type: "apiKey",
        name: value("key"),
        value: value("value"),
        location,
      });
    }
    default:
      throw Error(
        "Unsupported Postman authorization. Import cancelled to prevent unintended inheritance.",
      );
  }
}
function writeAuth(auth) {
  const a = portableAuth(auth);
  if (!a) return;
  if (a.type === "none") return { type: "noauth" };
  if (a.type === "custom")
    throw Error(
      "Custom Authorization cannot be exported safely. Choose a supported type.",
    );
  const type = a.type === "apiKey" ? "apikey" : a.type;
  const values =
    type === "apikey"
      ? { key: a.name, value: a.value, in: a.location }
      : Object.fromEntries(fields[a.type].map((k) => [k, a[k]]));
  if (a.type === "awsv4") {
    values.region = a.region;
    values.service = a.service;
  }
  if (a.type === "oauth2") {
    values.addTokenTo = "header";
    values.headerPrefix = "Bearer";
  }
  return {
    type,
    [type]: Object.entries(values).map(([key, value]) => ({
      key,
      value: value || "",
      type: "string",
    })),
    ...(a.required?.length && { _relayRequired: a.required }),
  };
}
export function variableList(list = []) {
  if (!Array.isArray(list) || list.length > 500)
    throw Error("Invalid folder variable list.");
  const seen = new Set();
  return list.map((v) => {
    const key = v.key;
    if (
      typeof key !== "string" ||
      !/^[-\w.]{1,100}$/.test(key) ||
      seen.has(key) ||
      String(v.value ?? "").length > 8192
    )
      throw Error(
        "Use unique variable names with letters, numbers, dots, hyphens or underscores.",
      );
    seen.add(key);
    const secret =
      v.type === "secret" || v._relaySecret === true || protectedKey(key);
    return {
      key,
      value: String(v.value ?? ""),
      ...(secret && { type: "secret" }),
      ...(v.disabled && { disabled: true }),
      ...(typeof v.description === "string" && { description: v.description }),
    };
  });
}
export function readPolicy(source) {
  const auth = readAuth(source.auth);
  if (
    auth &&
    Array.isArray(source.auth._relayRequired) &&
    Object.hasOwn(fields, auth.type)
  ) {
    const missing = fields[auth.type].filter(
      (k) => source.auth._relayRequired.includes(k) && !auth[k],
    );
    if (missing.length) auth.required = missing;
  }
  const variables = variableList(source.variable).map((v) =>
    v.type === "secret" ? { ...v, value: "" } : v,
  );
  return { ...(auth && { auth }), ...(variables.length && { variables }) };
}
export function writePolicy(policy) {
  if (!policy) return {};
  const auth = writeAuth(policy.auth);
  const variable = policy.variables?.map((v) =>
    v.type === "secret" || protectedKey(v.key)
      ? {
          key: v.key,
          type: "string",
          _relaySecret: true,
          value: "",
          ...(v.disabled && { disabled: true }),
        }
      : v,
  );
  return { ...(auth && { auth }), ...(variable?.length && { variable }) };
}
// Follow template chains too. An innocent-looking variable can supply a credential.
export function credentialKeys(policies) {
  const keys = new Set(),
    dependencies = new Map();
  const references = (text) =>
    Array.from(
      String(text || "").matchAll(/{{\s*([-\w.]+)\s*}}/g),
      (m) => m[1],
    );
  for (const { auth, variables } of Object.values(policies)) {
    for (const field of fields[auth?.type] || [])
      for (const key of references(auth[field])) keys.add(key);
    for (const v of variables || []) {
      if (v.type === "secret" || protectedKey(v.key)) keys.add(v.key);
      if (!dependencies.has(v.key)) dependencies.set(v.key, []);
      dependencies.get(v.key).push(...references(v.value));
    }
  }
  for (const key of keys)
    for (const ref of dependencies.get(key) || []) keys.add(ref);
  return keys;
}
export function savedPolicies(layout, policies) {
  const keys = credentialKeys(policies);
  const result = [];
  for (const { id } of entries(layout)) {
    const p = Object.hasOwn(policies, id) && policies[id];
    if (!p) continue;
    const auth = portableAuth(p.auth);
    const variables = variableList(p.variables).map((v) =>
      keys.has(v.key) ? { ...v, type: "secret", value: "" } : v,
    );
    if (auth || variables.length)
      result.push([
        id,
        { ...(auth && { auth }), ...(variables.length && { variables }) },
      ]);
  }
  return Object.fromEntries(result);
}
export function resolvePolicy(path, policies, requestId) {
  let auth = { type: "none" },
    source = "No parent",
    folder = Object.create(null);
  for (const node of path) {
    const p = Object.hasOwn(policies, node.id) && policies[node.id];
    if (p?.auth && p.auth.type !== "inherit") {
      auth = p.auth;
      source = node.name;
    }
    for (const v of p?.variables || [])
      if (!v.disabled) folder[v.key] = v.value;
  }
  const own = Object.hasOwn(policies, requestId) && policies[requestId]?.auth;
  if (own && own.type !== "inherit") {
    auth = own;
    source = "Request";
  }
  return { auth, source, folder };
}
export function changedScope(before, after, policies, rows, copyOf) {
  const previous = new Map(entries(before.layout).map((e) => [e.id, e]));
  for (const e of entries(after.layout)) {
    if (typeof e.node !== "string") continue;
    const old = previous.get(e.id) ?? previous.get(copyOf);
    if (!old) continue;
    if (old.parent.id === e.parent.id) {
      if (
        old.parents.map((p) => p.id).join("/") ===
        e.parents.map((p) => p.id).join("/")
      )
        continue;
    }
    if (
      [old, e].some(
        (x) =>
          [...x.parents, x].some(
            (n) => policies[n.id]?.auth || policies[n.id]?.variables?.length,
          ) ||
          rows.some(
            (r) =>
              r.scope === "Collection" &&
              r.target === x.parents[0].name &&
              r.enabled,
          ),
      )
    )
      return true;
  }
  return false;
}
