import { test } from "node:test";
import assert from "node:assert/strict";
import { introspectionFromSchema } from "graphql";
import {
  readGraph,
  selectable,
  operation,
  verifyGraph,
  subscribeGraph,
} from "../src/lib/graph-schema.js";
const schema = readGraph(
  "type Query { user(id: ID!, limit: Int): User, size: Int } type User { id: ID!, age: Int, nested: User, bonus(x: Int!): Float }",
);
test("GraphQL subscription waits for ack, handles ping, streams data and stops cleanly", async (t) => {
  const { WebSocketServer } = await import("ws");
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  t.after(() => {
    for (const c of server.clients) c.terminate();
    server.close();
  });
  await new Promise((resolve) => server.once("listening", resolve));
  const target = "ws://127.0.0.1:" + server.address().port;
  const messages = [];
  const done = Promise.withResolvers();
  server.on("connection", (socket) => {
    socket.on("message", (raw) => {
      const message = JSON.parse(raw);
      messages.push(message.type);
      if (message.type === "connection_init") {
        socket.send(JSON.stringify({ type: "ping" }));
        socket.send(JSON.stringify({ type: "connection_ack" }));
      }
      if (message.type === "subscribe")
        socket.send(
          JSON.stringify({
            id: message.id,
            type: "next",
            payload: { data: { tick: 1 } },
          }),
        );
      if (message.type === "complete") done.resolve();
    });
  });
  const sub = readGraph(
    "type Query { info: String } type Subscription {tick: Int}",
  );
  const doc = operation(
    "subscription",
    sub.getSubscriptionType().getFields().tick,
    [],
  );
  const received = [];
  const stop = subscribeGraph(
    target,
    verifyGraph(sub, doc.query),
    {},
    {},
    (data) => {
      received.push(data);
      stop();
    },
    () => {},
  );
  t.after(stop);
  const timer = setTimeout(() => done.reject(Error("Timed out")), 5000);
  t.after(() => clearTimeout(timer));
  await done.promise;
  assert.deepEqual(messages, [
    "connection_init",
    "pong",
    "subscribe",
    "complete",
  ]);
  assert.equal(received[0].data.tick, 1);
  assert.throws(
    () => subscribeGraph("ws://example.org", doc.query, {}, {}),
    /wss/,
  );
});
test("GraphQL infers required arguments and scalar selections", () => {
  const f = schema.getQueryType().getFields().user;
  assert.deepEqual(selectable(f), ["id", "age"]);
  const doc = operation("query", f, ["age", "nested"]);
  assert.deepEqual(doc.variables, { id: null });
  assert.match(verifyGraph(schema, doc.query), /age/);
  assert.doesNotMatch(doc.query, /nested|limit/);
});
test("GraphQL validates imported introspection, scalar and empty selections", () => {
  const client = readGraph(
    JSON.stringify({ data: introspectionFromSchema(schema) }),
  );
  for (const f of Object.values(client.getQueryType().getFields()))
    verifyGraph(client, operation("query", f, []).query);
  assert.throws(() => verifyGraph(client, "{ missing }"), /Cannot query/);
  assert.throws(() => readGraph("a".repeat(300001)), /300 KB/);
});
