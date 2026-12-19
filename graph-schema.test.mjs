import { test } from "node:test";
import assert from "node:assert/strict";
import { introspectionFromSchema } from "graphql";
import {
  readGraph,
  selectable,
  operation,
  verifyGraph,
} from "./graph-schema.js";
const schema = readGraph(
  "type Query { user(id: ID!, limit: Int): User, size: Int } type User { id: ID!, age: Int, nested: User, bonus(x: Int!): Float }",
);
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
