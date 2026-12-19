import { parseDocument, stringify } from "yaml";
import { methods } from "./core.js";

const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (v, k) => v != null && Object.hasOwn(v, k);
const text = (v) => typeof v === "string" && v.trim();
const verbs = methods.map((m) => m.toLowerCase());
const limit = 500000;
export function localRef(doc, v) {
  const seen = new Set();
  while (record(v) && own(v, "$ref")) {
    const ref = v.$ref;
    if (typeof ref !== "string" || !ref.startsWith("#/"))
      throw Error(
        "External references are not loaded. Use a local #/ pointer.",
      );
    if (seen.has(ref) || seen.size > 24)
      throw Error("Circular or deeply nested reference");
    seen.add(ref);
    v = doc;
    for (const key of ref
      .slice(2)
      .split("/")
      .map((s) => s.replaceAll("~1", "/").replaceAll("~0", "~"))) {
      if (!own(v, key)) throw Error("Unresolved reference " + ref);
      v = v[key];
    }
  }
  return v;
}

export function parseSpec(source) {
  if (!source.trim()) throw Error("Paste or open an OpenAPI specification.");
  if (source.length > limit)
    throw Error("Specification exceeds 500,000 characters.");
  const json = /^\s*[{[]/.test(source);
  if (json) JSON.parse(source);
  const doc = parseDocument(source, {
    version: "1.2",
    uniqueKeys: true,
    strict: true,
    prettyErrors: true,
  });
  if (doc.errors.length || doc.warnings.length)
    throw Error((doc.errors[0] || doc.warnings[0]).message);
  const spec = doc.toJS({ maxAliasCount: 0 });
  let budget = 30000;
  function walk(v, depth) {
    if (--budget < 0 || depth > 60)
      throw Error("Specification is too large or deeply nested.");
    if (typeof v === "number" && !Number.isFinite(v))
      throw Error("Non-finite numbers are unsupported.");
    if (v && typeof v === "object")
      for (const item of Object.values(v)) walk(item, depth + 1);
  }
  walk(spec, 0);
  return spec;
}
export function formatSpec(spec, format) {
  return format === "JSON"
    ? JSON.stringify(spec, null, 2)
    : stringify(spec, { lineWidth: 100 });
}

export function inspectSpec(spec) {
  const errors = [],
    warnings = [],
    operations = [],
    schemas = [],
    ids = new Set();
  if (!record(spec) || !/^3\.\d+\.\d+$/.test(spec.openapi))
    errors.push("Set openapi to a 3.x version such as 3.1.0.");
  if (!text(spec?.info?.title) || !text(spec?.info?.version))
    errors.push("info.title and info.version must be non-empty strings.");
  if (!record(spec?.paths))
    errors.push("A paths mapping is required to create requests.");
  function checkRefs(v) {
    if (!v || typeof v !== "object") return;
    if (own(v, "$ref")) {
      try {
        localRef(spec, v);
      } catch (e) {
        if (!errors.includes(e.message)) errors.push(e.message);
      }
    }
    for (const child of Object.values(v)) checkRefs(child);
  }
  checkRefs(spec);
  if (errors.length) return { errors, warnings, operations, schemas };
  for (const [path, definition] of Object.entries(spec.paths)) {
    if (path.startsWith("x-")) continue;
    if (!path.startsWith("/") || /[?#\s]/.test(path) || !record(definition)) {
      errors.push("Invalid path " + path);
      continue;
    }
    const pathItem = localRef(spec, definition);
    for (const method of verbs) {
      if (!own(pathItem, method)) continue;
      const op = pathItem[method],
        label = method.toUpperCase() + " " + path;
      if (!record(op)) {
        errors.push(label + " must be a mapping.");
        continue;
      }
      operations.push(label);
      if (!op.operationId) warnings.push(label + " is missing an operationId.");
      else if (ids.has(op.operationId))
        errors.push("Duplicate operationId " + op.operationId);
      else ids.add(op.operationId);
      const params = [];
      for (const list of [pathItem.parameters, op.parameters]) {
        if (list !== undefined && !Array.isArray(list))
          errors.push(label + " parameters must be an array.");
        if (Array.isArray(list))
          for (const p of list) params.push(localRef(spec, p));
      }
      for (const match of path.matchAll(/\{([^{}]+)\}/g))
        if (
          !params.some(
            (p) =>
              p?.in === "path" && p.name === match[1] && p.required === true,
          )
        )
          errors.push(
            label + " needs the required path parameter " + match[1] + ".",
          );
      if (!record(op.responses) || !Object.keys(op.responses).length) {
        errors.push(label + " has no responses.");
        continue;
      }
      for (const [status, definition] of Object.entries(op.responses)) {
        if (status.startsWith("x-")) continue;
        if (!/^(?:default|[1-5](?:\d\d|XX))$/.test(status))
          errors.push(label + " has invalid response code " + status);
        const response = localRef(spec, definition);
        if (!text(response?.description))
          warnings.push(label + " " + status + " has no response description.");
        for (const [type, media] of Object.entries(response?.content || {})) {
          if (/(?:\/|\+)json(?:;|$)/i.test(type) && own(media, "schema"))
            schemas.push({
              label: label + " · " + status + " · " + type,
              path,
              method,
              status,
              schema: media.schema,
            });
        }
      }
    }
  }
  if (!operations.length) warnings.push("No supported HTTP operations found.");
  return { errors, warnings, operations, schemas };
}

export function inferShape(value, depth = 0, budget = { left: 750 }) {
  if (depth > 15 || --budget.left < 0)
    throw Error("Sample is too large to generate a schema.");
  if (Array.isArray(value))
    return {
      type: "array",
      items: value.length ? inferShape(value[0], depth + 1, budget) : {},
    };
  if (record(value)) {
    const properties = Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        inferShape(v, depth + 1, budget),
      ]),
    );
    return {
      type: "object",
      properties,
      ...(Object.keys(properties).length
        ? { required: Object.keys(properties) }
        : {}),
    };
  }
  return {
    type:
      value === null
        ? "null"
        : Number.isInteger(value)
          ? "integer"
          : typeof value,
  };
}
function endpoint(raw) {
  const input = String(raw || "").trim();
  let path =
    input
      .replace(/^\{\{[^{}]+\}\}/, "")
      .replace(/^https?:\/\/[^/?#]+/i, "")
      .split(/[?#]/)[0] || "/";
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\s{}]/.test(path.replace(/\{\{[-\w.]+\}\}/g, ""))
  )
    throw Error("Use HTTP URLs or {{baseurl}} paths before generating a spec.");
  path = path
    .replace(/\{\{([-\w.]+)\}\}/g, "{$1}")
    .replace(/\/:([\w-]+)/g, "/{$1}");
  const params = [
    ...new Set(Array.from(path.matchAll(/\{([^{}]+)\}/g), (m) => m[1])),
  ].map((name) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  const query = new URLSearchParams(input.split("#")[0].split("?")[1] || "");
  for (const name of new Set(query.keys()))
    if (name) params.push({ in: "query", name, schema: { type: "string" } });
  return { path, params };
}
export function generateSpec(items, current, response) {
  const doc = {
    openapi: "3.1.0",
    info: { title: current.group || "Relay", version: "1.0.0" },
    paths: {},
  };
  let index = 0;
  for (const r of [
    current,
    ...items.filter((i) => i.group === current.group && i.id !== current.id),
  ]) {
    const { path, params } = endpoint(r.url);
    const method = r.method.toLowerCase();
    if (!verbs.includes(method)) continue;
    const entry = (doc.paths[path] ??= {});
    if (entry[method]) {
      const prior = entry[method];
      for (const p of params)
        if (!prior.parameters.some((v) => v.in === p.in && v.name === p.name))
          prior.parameters.push(p);
      prior["x-relay-variants"] = (prior["x-relay-variants"] || 1) + 1;
      continue;
    }
    const responseCode = String(
      response && current.id === r.id ? parseInt(response.status) : r.expected,
    );
    const status = /^[1-5]\d\d$/.test(responseCode) ? responseCode : "200";
    const success = { description: "Response" };
    if (response && current.id === r.id)
      success.content = {
        "application/json": { schema: inferShape(JSON.parse(response.raw)) },
      };
    const op = {
      operationId: method + "_" + ++index,
      summary: r.name,
      parameters: params,
      responses: { [status]: success },
    };
    if (
      r.body &&
      (!r.bodyMode || r.bodyMode === "json") &&
      !["GET", "HEAD"].includes(r.method)
    ) {
      let schema = {};
      try {
        schema = inferShape(JSON.parse(r.body));
      } catch {}
      op.requestBody = { content: { "application/json": { schema } } };
    }
    entry[method] = op;
  }
  return doc;
}

// No code generation, remote lookups or untrusted regular expressions.
export function validateResponse(spec, schema, raw) {
  const errors = [],
    unsupported = new Set();
  const known = new Set([
    "type",
    "properties",
    "items",
    "required",
    "enum",
    "const",
    "minimum",
    "maximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "additionalProperties",
    "nullable",
    "allOf",
    "title",
    "description",
    "example",
    "examples",
    "default",
    "deprecated",
    "readOnly",
    "writeOnly",
    "$ref",
    "$schema",
    "$id",
    "$defs",
    "definitions",
  ]);
  let budget = 10000;
  function visit(def, value, path, depth) {
    if (errors.length >= 40) return;
    if (--budget < 0 || depth > 40)
      throw Error("Validation exceeded the complexity limit.");
    if (
      def?.$ref &&
      Object.keys(def).some(
        (k) => !["$ref", "title", "description"].includes(k),
      )
    )
      unsupported.add("$ref siblings");
    const s = localRef(spec, def);
    if (s === true) return;
    if (s === false) {
      errors.push(path + " is forbidden.");
      return;
    }
    if (!record(s)) throw Error("Invalid schema at " + path);
    for (const key of Object.keys(s))
      if (!known.has(key) && !key.startsWith("x-")) unsupported.add(key);
    if (value === null && s.nullable) return;
    const type =
      value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const allowed = Array.isArray(s.type) ? s.type : [s.type];
    if (
      s.type !== undefined &&
      !allowed.includes(type) &&
      !(allowed.includes("integer") && Number.isInteger(value))
    ) {
      errors.push(
        path + " expected " + allowed.join(" or ") + ", received " + type + ".",
      );
      return;
    }
    if (Array.isArray(s.allOf))
      for (const sub of s.allOf) visit(sub, value, path, depth + 1);
    if (
      Array.isArray(s.enum) &&
      !s.enum.some((v) => JSON.stringify(v) === JSON.stringify(value))
    )
      errors.push(path + " is outside the allowed values.");
    if (own(s, "const") && JSON.stringify(value) !== JSON.stringify(s.const))
      errors.push(path + " differs from the required constant.");
    if (type === "object") {
      if (Array.isArray(s.required))
        for (const key of s.required) {
          if (errors.length >= 40) return;
          if (!own(value, key)) errors.push(path + "." + key + " is required.");
        }
      for (const [k, v] of Object.entries(value)) {
        if (own(s.properties, k))
          visit(s.properties[k], v, path + "." + k, depth + 1);
        else if (own(s, "additionalProperties"))
          visit(s.additionalProperties, v, path + "." + k, depth + 1);
      }
    }
    if (type === "array") {
      if (value.length < s.minItems || value.length > s.maxItems)
        errors.push(path + " array size is out of range.");
      if (own(s, "items"))
        for (let i = 0; i < value.length && errors.length < 40; i++)
          visit(s.items, value[i], path + "[" + i + "]", depth + 1);
    }
    if (
      type === "string" &&
      ([...value].length < s.minLength || [...value].length > s.maxLength)
    )
      errors.push(path + " string length is out of range.");
    if (type === "number" && (value < s.minimum || value > s.maximum))
      errors.push(path + " number is out of range.");
  }
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error("The selected response is not JSON.");
  }
  visit(schema, value, "$", 0);
  return {
    errors: errors.slice(0, 40),
    unsupported: [...unsupported],
    pass: !errors.length && !unsupported.size,
  };
}
