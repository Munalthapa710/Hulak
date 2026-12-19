import pb from "protobufjs";
import { encode64 } from "./grpc-web.js";

// Only use protobufjs reflection and wire primitives. Type.setup generates
// functions from strings, which would violate the production script policy.
export function parseSchema(source) {
  if (!source || source.length > 65536)
    throw Error("Choose a self-contained proto3 file up to 64 KB.");
  const parsed = pb.parse(source, { keepCase: true });
  if (parsed.imports?.length || parsed.weakImports?.length)
    throw Error("Imports are unavailable. Use a self-contained file.");
  const root = parsed.root.resolveAll(),
    methods = [];
  function visit(node) {
    if (node instanceof pb.Type) {
      if (
        node.fieldsArray.some((f) => f.map || f.required || f.extensionField) ||
        node.group
      )
        throw Error(
          "Use ordinary proto3 fields without maps, groups or extensions.",
        );
    }
    if (node instanceof pb.Service)
      for (const method of node.methodsArray) {
        if (method.requestStream) continue;
        const input = method.resolvedRequestType,
          output = method.resolvedResponseType;
        if (!(input instanceof pb.Type && output instanceof pb.Type))
          throw Error("RPC types must be messages.");
        methods.push({
          path: "/" + node.fullName.slice(1) + "/" + method.name,
          streaming: !!method.responseStream,
          fields: input.fieldsArray
            .map((f) => f.name + " · " + f.type + (f.repeated ? "[]" : ""))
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
    throw Error("Define a service with unary or server-streaming methods.");
  return methods;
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
      if (f.resolvedType instanceof pb.Enum)
        v = f.resolvedType.valuesById[v] ?? v;
      if (f.repeated) (out[f.name] ??= []).push(v);
      else out[f.name] = v;
      if (!packed) break;
    }
  }
  return out;
}
