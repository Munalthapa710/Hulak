import { make, methods } from "./core.js";
import { protectedKey } from "./variables.js";

const text = (value) => (typeof value === "string" ? value.trim() : "");
const variable = (key) =>
  "{{" + key.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 100) + "}}";
const placeholders = (value) =>
  value.replace(/\{([^{}]+)\}/g, (_, key) => variable(key));

// Only follow JSON pointers within the supplied file, never a network URL.
function resolve(doc, value) {
  for (let depth = 0; value?.$ref; depth++) {
    const ref = text(value.$ref);
    if (depth >= 16 || !ref.startsWith("#/")) return undefined;
    value = doc;
    for (const segment of ref.slice(2).split("/")) {
      const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
      if (!value || !Object.hasOwn(value, key)) return undefined;
      value = value[key];
    }
  }
  return value;
}

function base(server) {
  const url = text(server?.url).replace(/\/+$/, "");
  const fallback = "{{baseurl}}";
  if (!url || /[?#\\\s]/.test(url) || url.startsWith("//")) return fallback;
  if (url.startsWith("/")) return fallback + placeholders(url);
  if (!/^https?:\/\//i.test(url)) return fallback;
  try {
    const parsed = new URL(url.replace(/\{[^{}]+\}/g, "example"));
    if (parsed.username || parsed.password) return fallback;
    return placeholders(url);
  } catch {
    return fallback;
  }
}

function sample(doc, schema, example, budget, depth = 0) {
  if (depth > 8 || --budget.left < 0) return null;
  const spec = resolve(doc, schema) || {};
  const value =
    example ??
    spec.example ??
    spec.examples?.[0] ??
    spec.default ??
    spec.enum?.[0];
  if (spec.format === "password") return "";
  if (Array.isArray(value) || spec.type === "array") {
    const entries = Array.isArray(value) ? value.slice(0, 10) : [undefined];
    return entries.map((item) =>
      sample(doc, spec.items, item, budget, depth + 1),
    );
  }
  if (value !== undefined && typeof value !== "object") return value;
  if (spec.type === "object" || spec.properties || value) {
    const entries = [];
    for (const key of Object.keys(value ?? spec.properties ?? {}).slice(
      0,
      100,
    )) {
      if (budget.left <= 0) break;
      const prop = resolve(doc, spec.properties?.[key]);
      if (prop?.readOnly) continue;
      entries.push([
        key,
        protectedKey(key)
          ? variable(key)
          : sample(doc, prop, value?.[key], budget, depth + 1),
      ]);
    }
    return Object.fromEntries(entries);
  }
  if (spec.type === "number" || spec.type === "integer") return 0;
  if (spec.type === "boolean") return false;
  return spec.type === "string" ? "" : {};
}

export function fromOpenApi(data) {
  if (!/^3\.\d+\.\d+/.test(text(data?.openapi)) || !data.paths)
    throw Error("Choose an OpenAPI 3.x JSON file.");
  const result = [];
  for (const [path, entry] of Object.entries(data.paths)) {
    if (!path.startsWith("/") || /[?#\r\n]/.test(path)) continue;
    const item = resolve(data, entry);
    if (!item) continue;
    for (const method of methods) {
      const op = item[method.toLowerCase()];
      if (!op || typeof op !== "object") continue;
      const server = (op.servers ?? item.servers ?? data.servers)?.[0];
      const params = new Map();
      for (const source of [item.parameters, op.parameters]) {
        if (!Array.isArray(source)) continue;
        for (const entry of source) {
          const p = resolve(data, entry);
          if (text(p?.name)) params.set(p.in + "." + p.name, p);
        }
      }
      const query = [],
        headers = [];
      for (const p of params.values()) {
        if (p.in === "query")
          query.push(encodeURIComponent(p.name) + "=" + variable(p.name));
        if (
          p.in === "header" &&
          /^[\w-]+$/.test(p.name) &&
          !protectedKey(p.name) &&
          !/^(accept|content-type|host|content-length)$/i.test(p.name)
        )
          headers.push(p.name + ": " + variable(p.name));
      }
      const url =
        base(server) +
        placeholders(path) +
        (query.length ? "?" + query.join("&") : "");
      const title = text(data.info?.title) || "OpenAPI";
      const tag = text(op.tags?.[0]);
      const request = make(
        text(op.summary) || text(op.operationId) || method + " " + path,
        tag ? title + " / " + tag : title,
        method,
        url,
      );
      request.note =
        text(op.description) || text(item.description) || text(op.summary);
      request.expected =
        Object.keys(op.responses || {}).find((code) => /^2\d\d$/.test(code)) ||
        "";
      const content = resolve(data, op.requestBody)?.content || {};
      const type = Object.keys(content).find((k) =>
        /^application\/(?:[\w.-]+\+)?json$/i.test(k),
      );
      if (type && !["HEAD", "GET"].includes(method)) {
        const media = content[type];
        const example =
          media?.example ??
          resolve(data, Object.values(media?.examples || {})[0])?.value;
        request.body = JSON.stringify(
          sample(data, media?.schema, example, { left: 250 }),
          null,
          2,
        );
        request.bodyMode = "json";
        headers.push("Content-Type: " + type);
      }
      request.headers = headers.join("\n");
      result.push(request);
    }
  }
  if (!result.length)
    throw Error("No supported HTTP operations in this OpenAPI file.");
  return result;
}
