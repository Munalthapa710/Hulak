import { prepareBody, importBody, exportBody } from "./body.js";
import { composerMethod } from "./http-method.js";
import { readPolicy, writePolicy, savedPolicies } from "./scope-policy.js";
import { applyAuthorization } from "./authorization.js";
import { folder, organize, maxDepth } from "./collections.js";
import { headerRows, importHeaders } from "./request-fields.js";
import { importQuery, exportQuery } from "./query-params.js";
import { expand as interpolate, protectedKey } from "./variables.js";
import {
  applyPathParams,
  expandRequestUrl,
  pathParamsFor,
  postmanTemplate,
  postmanUrl,
} from "./path-params.js";
export const methods = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];
export function make(
  name = "New request",
  group = "My collection",
  method = "GET",
  url = "",
  body = "",
) {
  return {
    id: crypto.randomUUID(),
    name,
    group,
    method,
    url,
    body,
    headers: "",
    expected: "",
    note: "",
  };
}
export function parse(text) {
  return Object.fromEntries(
    text
      .split("\n")
      .filter((s) => s.trim())
      .map((s) => {
        const i = s.indexOf(":");
        if (i < 1) throw Error("Use one Key: value per line");
        return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
      }),
  );
}
export function build(r, vars, auth, collectionAuth, files, urlVars = vars) {
  const expand = (s) => interpolate(s, vars);
  const expandUrl = (s) => interpolate(s, urlVars);
  const url = new URL(expandRequestUrl(r, expandUrl));
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Enter an HTTP(S) URL without embedded credentials.");
  applyPathParams(url, r, expandUrl);
  const headers = new Headers(parse(expand(r.headers)));
  applyAuthorization(url, headers, auth, collectionAuth, expand);
  const body = prepareBody(r, headers, expand, files);
  return [
    url.href,
    {
      method: r.method,
      headers,
      body,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    },
  ];
}
export function importCollection(data, existing = [], roots = []) {
  const policies = Object.create(null);
  function remember(id, source) {
    const p = readPolicy(source);
    if (Object.keys(p).length) policies[id] = p;
  }
  const items = [];
  const names = new Set([
    ...roots.map((root) => root.name),
    ...existing.map((r) => r.group),
  ]);
  function rootName(value) {
    const base = String(value || "Imported").trim() || "Imported";
    let name = base;
    for (let i = 2; names.has(name); i++) name = base + " (" + i + ")";
    names.add(name);
    return name;
  }
  const ids = new Set(existing.map((r) => r.id));
  function walk(list, group, parent, parents, depth) {
    if (depth > maxDepth) throw Error("Folder depth limit exceeded.");
    for (const i of list) {
      const events = [...parents, ...(Array.isArray(i.event) ? i.event : [])];
      if (i.item) {
        const child = folder(String(i.name || "Folder").trim() || "Folder");
        if (typeof i.id === "string") child.postmanId = i.id;
        remember(child.id, i);
        parent.children.push(child);
        walk(i.item, group, child, events, depth + 1);
        continue;
      }
      const q = i.request;
      if (!composerMethod(q?.method)) continue;
      const r = make(
        String(i.name),
        group,
        q.method,
        postmanTemplate(q.url),
        String(q.body?.raw ?? ""),
      );
      Object.assign(r, importBody(q.body));
      if (typeof q.url?.raw !== "string" && Array.isArray(q.url?.query)) {
        r.structuredQuery = true;
        r.params = importQuery(q.url.query);
      }
      if (Array.isArray(q.url?.variable)) {
        const pathParams = q.url.variable
          .filter(
            (v) =>
              v &&
              !v.disabled &&
              v.type !== "secret" &&
              !protectedKey(v.key ?? v.id),
          )
          .map((v) => ({
            key: v.key ?? v.id,
            value: String(v.value ?? ""),
            description: v.description?.content ?? v.description,
          }));
        r.pathParams = pathParamsFor({ url: r.url, pathParams });
      }
      if (typeof i.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(i.id)) {
        if (ids.has(i.id))
          throw Error(
            "Duplicate request ID. Import into a different workspace to preserve script references.",
          );
        r.id = i.id;
      }
      ids.add(r.id);
      for (const [listen, key] of [
        ["prerequest", "preScript"],
        ["test", "postScript"],
      ]) {
        const source = events
          .filter(
            (e) => e?.listen === listen && !e.disabled && !e.script?.disabled,
          )
          .map((e) => e.script?.exec)
          .map((v) =>
            Array.isArray(v) ? v.join("\n") : typeof v === "string" ? v : "",
          )
          .filter(Boolean)
          .join("\n;\n");
        if (source.length > 20000)
          throw Error("Combined script exceeds 20,000 characters.");
        if (source) r[key] = source;
      }
      r.note = typeof q.description === "string" ? q.description : "";
      Object.assign(r, importHeaders(q.header || [], sensitive));
      remember(r.id, { auth: q.auth });
      items.push(r);
      parent.children.push(r.id);
    }
  }
  const events = Array.isArray(data.event) ? data.event : [];
  const layout = [];
  // Only unwrap an explicitly marked Relay workspace, never infer it from a name.
  const wrapped =
    data.info._relayLayout === 1 &&
    data.item.every((i) => Array.isArray(i.item));
  for (const source of wrapped ? data.item : [data]) {
    const root = folder(rootName(wrapped ? source.name : data.info.name));
    remember(
      root.id,
      wrapped && data.item.length === 1 && data.variable
        ? { ...source, variable: data.variable }
        : source,
    );
    layout.push(root);
    walk(
      source.item,
      root.name,
      root,
      wrapped ? [...events, ...(source.event || [])] : events,
      0,
    );
  }
  if (!items.length && !layout.some((root) => root.children.length))
    throw Error("No supported requests");
  Object.assign(policies, savedPolicies(layout, policies));
  Object.defineProperty(layout, "policies", { value: policies });
  return { items, layout, policies };
}
export function fromPostman(data, existing = []) {
  const { items, layout } = importCollection(data, existing);
  // Preserve the existing array API for consumers doing a direct round trip.
  Object.defineProperty(items, "layout", { value: layout });
  return items;
}
export const sensitive = (k) =>
  /authorization|cookie|api[-_]?key|secret|token/i.test(k);
export function toPostman(
  items,
  layout = items.layout,
  policies = layout?.policies || {},
) {
  for (const item of items) parse(item.headers);
  if (layout) policies = savedPolicies(layout, policies);
  const byId = new Map(items.map((r) => [r.id, r]));
  function serialize(node) {
    if (typeof node !== "string")
      return {
        name: node.name,
        ...writePolicy(policies[node.id]),
        ...(node.postmanId && { id: node.postmanId }),
        item: node.children.map(serialize),
      };
    const r = byId.get(node);
    const result = exportRequest(r);
    Object.assign(result.request, writePolicy(policies[node]));
    return result;
  }
  const item = organize(items, layout).layout.map(serialize);
  // Newman resolves variables at collection level, not on a folder. Never
  // merge values from unrelated roots, even if their variable names match.
  const variable = item.length === 1 ? item[0].variable : undefined;
  if (variable) delete item[0].variable;
  return {
    info: {
      name: "Relay",
      _relayLayout: 1,
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    ...(variable && { variable }),
    item,
  };
}
export function exportCollection(items, root, policies) {
  const doc = toPostman(
    items.filter((i) => i.group === root.name),
    [root],
    policies,
  );
  const { name, item, auth } = doc.item[0];
  return {
    info: { name, schema: doc.info.schema },
    ...(doc.variable && { variable: doc.variable }),
    ...(auth && { auth }),
    item,
  };
}
function exportRequest(r) {
  return {
    id: r.id,
    name: r.name,
    event: [
      ["prerequest", r.preScript],
      ["test", r.postScript],
    ]
      .filter(([, v]) => typeof v === "string" && v.trim())
      .map(([listen, v]) => ({
        listen,
        script: { type: "text/javascript", exec: v.split("\n") },
      })),
    request: {
      method: r.method,
      url: exportQuery(
        r,
        postmanUrl(
          r.url,
          pathParamsFor(r).filter((p) => !protectedKey(p.key)),
          r.structuredQuery,
        ),
      ),
      header: headerRows(r)
        .filter(({ key }) => !sensitive(key))
        .map(({ key, value, enabled, description }) => ({
          key,
          value,
          ...(!enabled && { disabled: true }),
          ...(description && { description }),
        })),
      description: r.note,
      body: exportBody(r),
    },
  };
}
