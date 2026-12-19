import { prepareBody, importBody, exportBody } from "./body.js";
import { applyAuthorization } from "./authorization.js";
import { expand as interpolate } from "./variables.js";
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
export function build(r, vars, auth, collectionAuth, files) {
  const expand = (s) => interpolate(s, vars);
  const url = new URL(expand(r.url));
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Enter an HTTP(S) URL without embedded credentials.");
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
export function fromPostman(data, existing = []) {
  const items = [];
  const ids = new Set(existing.map((r) => r.id));
  function walk(list, group, parents = []) {
    for (const i of list) {
      const events = [...parents, ...(Array.isArray(i.event) ? i.event : [])];
      if (i.item) {
        walk(i.item, group + " / " + i.name, events);
        continue;
      }
      const q = i.request;
      if (!methods.includes(q?.method)) continue;
      const r = make(
        String(i.name),
        group,
        q.method,
        String(q.url?.raw ?? q.url ?? ""),
        String(q.body?.raw ?? ""),
      );
      Object.assign(r, importBody(q.body));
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
      r.headers = (q.header || [])
        .filter((h) => !h.disabled && !sensitive(h.key))
        .map((h) => h.key + ": " + h.value)
        .join("\n");
      items.push(r);
    }
  }
  walk(
    data.item,
    String(data.info.name),
    Array.isArray(data.event) ? data.event : [],
  );
  if (!items.length) throw Error("No supported requests");
  return items;
}
export const sensitive = (k) =>
  /authorization|cookie|api[-_]?key|secret|token/i.test(k);
export function toPostman(items) {
  return {
    info: {
      name: "Relay",
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: [...new Set(items.map((r) => r.group))].map((name) => ({
      name,
      item: items
        .filter((r) => r.group === name)
        .map((r) => ({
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
            url: r.url,
            header: Object.entries(parse(r.headers))
              .filter(([k]) => !sensitive(k))
              .map(([key, value]) => ({ key, value })),
            description: r.note,
            body: exportBody(r),
          },
        })),
    })),
  };
}
