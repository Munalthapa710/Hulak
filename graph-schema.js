import {
  buildSchema,
  buildClientSchema,
  assertValidSchema,
  getNamedType,
  isLeafType,
  isRequiredArgument,
  parse,
  validate,
  print,
} from "graphql";
export function readGraph(text) {
  if (text.length > 300000) throw Error("Use a schema under 300 KB.");
  let schema;
  if (text.trimStart().startsWith("{")) {
    const data = JSON.parse(text);
    schema = buildClientSchema(data.data ?? data);
  } else schema = buildSchema(text, { maxTokens: 25000 });
  assertValidSchema(schema);
  return schema;
}
export function selectable(field) {
  const type = getNamedType(field.type);
  if (isLeafType(type)) return [];
  return Object.values(type.getFields?.() || {})
    .filter(
      (f) =>
        isLeafType(getNamedType(f.type)) && !f.args.some(isRequiredArgument),
    )
    .map((f) => f.name);
}
export function operation(kind, field, selected) {
  const args = field.args.filter(isRequiredArgument);
  const list = (parts) => (parts.length ? "(" + parts.join(", ") + ")" : "");
  const variables = Object.fromEntries(args.map((a) => [a.name, null]));
  const names = selectable(field);
  const children = names.filter((n) => selected.includes(n));
  const set = isLeafType(getNamedType(field.type))
    ? ""
    : " { " + (children.join(" ") || "__typename") + " }";
  const query =
    kind +
    " RelayOperation" +
    list(args.map((a) => "$" + a.name + ": " + a.type)) +
    " { " +
    field.name +
    list(args.map((a) => a.name + ": $" + a.name)) +
    set +
    " }";
  return { query: print(parse(query)), variables };
}
export function verifyGraph(schema, text) {
  const doc = parse(text, { maxTokens: 8000 });
  const errors = validate(schema, doc, undefined, { maxErrors: 10 });
  if (errors.length) throw Error(errors.map((e) => e.message).join("\n"));
  if (!doc.definitions.some((d) => d.kind === "OperationDefinition"))
    throw Error("Include an operation.");
  return print(doc);
}
