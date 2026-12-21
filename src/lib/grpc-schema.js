import pb from "protobufjs";
import { encode64 } from "./grpc-web.js";

// Only use protobufjs reflection and wire primitives. Type.setup generates
// functions from strings, which would violate the production script policy.
export function parseSchema(source) {
  return parseSchemaFiles([{ name: "input.proto", source }]);
}
export function parseSchemaFiles(files) {
  if (!files.length || files.length > 32)
    throw Error("Select between 1 and 32 proto files.");
  const root = new pb.Root();
  const selected = new Set(),
    dependencies = new Set();
  let bytes = 0;
  for (const { name, source } of files) {
    if (!name || !name.endsWith(".proto") || selected.has(name))
      throw Error("Choose .proto files with distinct names.");
    const size = new TextEncoder().encode(source).length;
    if (!size || size > 65536 || (bytes += size) > 524288)
      throw Error("Choose files up to 64 KB each and 512 KB combined.");
    selected.add(name);
    const parsed = pb.parse(source, root, { keepCase: true });
    for (const dep of [
      ...(parsed.imports || []),
      ...(parsed.weakImports || []),
    ])
      dependencies.add(dep);
  }
  // Imports may only reference the file picker selection or bundled well-known
  // types. Do not let untrusted proto paths trigger network or disk access.
  for (const dep of dependencies) {
    if (
      !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.proto$/.test(dep) ||
      dep.split("/").some((part) => part === ".." || part === ".")
    )
      throw Error("Imports must use relative proto paths.");
    if (selected.has(dep) || selected.has(dep.split("/").at(-1))) continue;
    if (!Object.hasOwn(pb.common, dep))
      throw Error(
        "Imports require selecting " +
          dep.slice(0, 180) +
          " with the service file.",
      );
    root.addJSON(pb.common[dep].nested);
  }
  return serviceMethods(root);
}
export function serviceMethods(root) {
  root.resolveAll();
  const methods = [];
  function visit(node) {
    if (node instanceof pb.Type) {
      if (
        node.fieldsArray.some((f) => f.required || f.extensionField) ||
        node.group
      )
        throw Error(
          "Use proto3 fields without required fields, groups or extensions.",
        );
    }
    if (node instanceof pb.Service)
      for (const method of node.methodsArray) {
        const input = method.resolvedRequestType,
          output = method.resolvedResponseType;
        if (!(input instanceof pb.Type && output instanceof pb.Type))
          throw Error("RPC types must be messages.");
        methods.push({
          path: "/" + node.fullName.slice(1) + "/" + method.name,
          streaming: !!method.responseStream,
          clientStreaming: !!method.requestStream,
          fields: input.fieldsArray
            .map(
              (f) =>
                f.name +
                " · " +
                (f.map
                  ? "map<" + f.keyType + ", " + f.type + ">"
                  : f.type + (f.repeated ? "[]" : "")),
            )
            .join(", "),
          encode(raw) {
            const writer = pb.Writer.create();
            write(input, JSON.parse(raw), writer, { left: 50000 }, 0);
            return writer.finish();
          },
          decode(data) {
            const out = read(
              output,
              pb.Reader.create(data),
              { left: 50000 },
              0,
            );
            return JSON.stringify(out, null, 2);
          },
        });
      }
    for (const child of node.nestedArray || []) visit(child);
  }
  visit(root);
  if (!methods.length)
    throw Error("Define a service with at least one RPC method.");
  return methods;
}
// Descriptor decoding reuses the bounded wire reader. Type.setup would turn
// remote schema content into generated JS, which is forbidden by our CSP.
export function readDescriptor(type, bytes, budget) {
  return read(type, pb.Reader.create(bytes), budget, 0);
}
function entryType(field) {
  const key = { id: 1, type: field.keyType, name: "key" };
  const value = {
    id: 2,
    type: field.type,
    name: "value",
    resolvedType: field.resolvedType,
  };
  return { fields: { key, value }, fieldsById: { 1: key, 2: value } };
}
function mapKey(type, text) {
  if (type === "string") return text;
  if (type === "bool" && (text === "true" || text === "false"))
    return text === "true";
  if (/^(?:0|-?[1-9]\d*)$/.test(text) && type !== "bool")
    return type.endsWith("64") ? text : Number(text);
  throw Error("Invalid map key for " + type);
}
function mapDefault(field) {
  if (field.resolvedType instanceof pb.Enum)
    return field.resolvedType.valuesById[0] ?? 0;
  if (field.resolvedType instanceof pb.Type) return {};
  if (field.type === "string" || field.type === "bytes") return "";
  if (field.type === "bool") return false;
  return field.type.endsWith("64") ? "0" : 0;
}
function kind(f) {
  if (f.resolvedType instanceof pb.Type) return "message";
  if (f.resolvedType instanceof pb.Enum) return "int32";
  if (!Object.hasOwn(pb.types.basic, f.type))
    throw Error("Unsupported field " + f.name);
  return f.type;
}
function scalar(f, k, v) {
  if (f.resolvedType instanceof pb.Enum && typeof v === "string")
    v = f.resolvedType.values[v];
  if (k === "bytes" && typeof v === "string")
    return Uint8Array.from(atob(v), (ch) => ch.charCodeAt(0));
  if (
    (k === "string" && typeof v === "string") ||
    (k === "bool" && typeof v === "boolean")
  )
    return v;
  if ((k === "float" || k === "double") && Number.isFinite(v)) return v;
  if (/(32|64)$/.test(k)) {
    const unsigned = /^(uint|fixed)/.test(k),
      long = k.endsWith("64");
    if (
      Number.isSafeInteger(v) ||
      (long && typeof v === "string" && /^-?\d{1,20}$/.test(v))
    ) {
      const n = BigInt(v),
        width = long ? 64 : 32;
      if ((unsigned ? BigInt.asUintN(width, n) : BigInt.asIntN(width, n)) === n)
        return long ? pb.util.Long.fromString(String(n), unsigned) : v;
    }
  }
  throw Error("Invalid " + f.type + " field " + f.name);
}
function write(type, value, w, budget, depth) {
  if (depth > 32 || !value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected a message object up to 32 levels deep.");
  const groups = new Set();
  for (const [name, data] of Object.entries(value)) {
    if (!Object.hasOwn(type.fields, name))
      throw Error("Unknown field " + name.slice(0, 120));
    const field = type.fields[name],
      k = kind(field);
    if (field.partOf) {
      if (groups.has(field.partOf))
        throw Error("Choose one field for " + field.partOf.name);
      groups.add(field.partOf);
    }
    if (field.map) {
      if (!data || typeof data !== "object" || Array.isArray(data))
        throw Error("Expected a map object for " + name);
      const entry = entryType(field);
      for (const [key, value] of Object.entries(data)) {
        w.uint32(field.id * 8 + 2);
        write(
          entry,
          { key: mapKey(field.keyType, key), value },
          w.fork(),
          budget,
          depth + 1,
        );
        w.ldelim();
      }
      continue;
    }
    if (field.repeated && !Array.isArray(data))
      throw Error("Expected an array for " + name);
    for (const v of field.repeated ? data : [data]) {
      if (--budget.left < 0) throw Error("Message exceeds 50,000 fields.");
      w.uint32(field.id * 8 + (k === "message" ? 2 : pb.types.basic[k]));
      if (k === "message") {
        write(field.resolvedType, v, w.fork(), budget, depth + 1);
        w.ldelim();
      } else w[k](scalar(field, k, v));
    }
  }
}
function read(type, r, budget, depth) {
  if (depth > 32) throw Error("Message exceeds 32 levels.");
  const out = Object.create(null);
  while (r.pos < r.len) {
    const tag = r.uint32(),
      wire = tag & 7,
      id = tag >>> 3,
      f = type.fieldsById[id];
    if (!id) throw Error("Invalid tag.");
    if (!f) {
      r.skipType(wire, 0, id);
      continue;
    }
    if (f.map) {
      if (wire !== 2) throw Error("Unexpected map wire type for " + f.name);
      if (--budget.left < 0) throw Error("Message exceeds 50,000 fields.");
      const entry = entryType(f);
      const pair = read(entry, pb.Reader.create(r.bytes()), budget, depth + 1);
      const map = (out[f.name] ??= Object.create(null));
      map[pair.key ?? mapDefault(entry.fields.key)] =
        pair.value ?? mapDefault(entry.fields.value);
      continue;
    }
    const k = kind(f),
      expected = k === "message" ? 2 : pb.types.basic[k];
    const packed = f.repeated && wire === 2 && expected !== 2;
    if (!packed && wire !== expected)
      throw Error("Unexpected wire type for " + f.name);
    const src = packed ? pb.Reader.create(r.bytes()) : r;
    if (f.partOf) for (const other of f.partOf.oneof) delete out[other];
    while (!packed || src.pos < src.len) {
      if (--budget.left < 0) throw Error("Message exceeds 50,000 fields.");
      let v =
        k === "message"
          ? read(
              f.resolvedType,
              pb.Reader.create(src.bytes()),
              budget,
              depth + 1,
            )
          : src[k]();
      if (k === "bytes") v = encode64(v);
      if (k.endsWith("64")) v = String(v);
      if (!budget.descriptor && f.resolvedType instanceof pb.Enum)
        v = f.resolvedType.valuesById[v] ?? v;
      if (f.repeated) (out[f.name] ??= []).push(v);
      else out[f.name] = v;
      if (!packed) break;
    }
  }
  return budget.descriptor ? { ...out } : out;
}
