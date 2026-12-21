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
// graphql-transport-ws, one explicit user-started subscription per connection.
export function subscribeGraph(
  url,
  query,
  variables,
  params,
  event,
  onStatus,
  Socket = WebSocket,
) {
  const target = new URL(url);
  if (
    !["wss:", "ws:"].includes(target.protocol) ||
    target.username ||
    target.password ||
    target.hash ||
    (target.protocol === "ws:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
  )
    throw Error("Enter a wss:// endpoint or use ws:// on localhost.");
  const defs = parse(query, { maxTokens: 8000 }).definitions.filter(
    (d) => d.kind === "OperationDefinition",
  );
  if (defs.length !== 1 || defs[0].operation !== "subscription")
    throw Error("Enter one subscription operation.");
  for (const input of [variables, params])
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw Error("Variables and connection parameters must be JSON objects.");
  const socket = new Socket(target.href, "graphql-transport-ws");
  const id = crypto.randomUUID();
  let ready = false,
    done = false;
  const send = (msg) => socket.send(JSON.stringify(msg));
  const timer = setTimeout(() => stop("Connection timed out"), 12000);
  function stop(status = "Disconnected") {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (socket.readyState === 1 && ready) send({ id, type: "complete" });
    socket.close();
    onStatus(status, false);
  }
  socket.onopen = () => {
    if (!done) send({ type: "connection_init", payload: params });
  };
  socket.onclose = () => stop("Disconnected");
  socket.onerror = () => stop("WebSocket connection failed");
  socket.onmessage = (e) => {
    if (done) return;
    try {
      if (typeof e.data !== "string" || e.data.length > 200000)
        return stop("Event exceeds 200 KB");
      const msg = JSON.parse(e.data);
      if (msg.type === "ping")
        return send({ type: "pong", payload: msg.payload });
      if (msg.type === "connection_ack" && !ready) {
        clearTimeout(timer);
        ready = true;
        send({ id, type: "subscribe", payload: { query, variables } });
        onStatus("Subscribed", true);
        return;
      }
      if (msg.id !== id || !ready) return;
      if (msg.type === "next" || msg.type === "error") event(msg.payload);
      if (msg.type === "error" || msg.type === "complete") {
        ready = false;
        stop(msg.type === "complete" ? "Complete" : "Subscription error");
      }
    } catch {
      stop("Invalid subscription message");
    }
  };
  return () => stop();
}
