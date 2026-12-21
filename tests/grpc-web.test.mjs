import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeUnary,
  encode64,
  frame,
  sendUnary,
  sendGrpc,
} from "../src/lib/grpc-web.js";
import { parseSchema, parseSchemaFiles } from "../src/lib/grpc-schema.js";
const schema =
  'syntax="proto3"; package demo; message Text { string name=1; repeated int32 nums=2; uint64 size=3; bytes raw=4; enum Color { NONE=0; RED=1; } Color color=5; Text child=6; } service Echo{rpc Call(Text)returns(Text); rpc Watch(Text) returns(stream Text);}';
const bytes = (value) => new TextEncoder().encode(value);
const join = (...parts) => new Uint8Array(Buffer.concat(parts));
const trailers = frame(bytes("grpc-status: 0\r\nx-custom: test\r\n"), 128);
const endpoint = "https://api.example.org/demo.Echo/Call";
test("Local schema resolves unary and server streams, bytes, enums, nested and packed messages", () => {
  const [codec, watch] = parseSchema(schema);
  assert.equal(codec.path, "/demo.Echo/Call");
  assert.equal(watch.streaming, true);
  assert.deepEqual([...codec.encode('{"name":"ABC"}')], [10, 3, 65, 66, 67]);
  const val = {
    name: "नमस्ते",
    nums: [2, -1],
    size: "18446744073709551615",
    raw: "AQI=",
    color: "RED",
    child: { name: "Hi" },
  };
  assert.deepEqual(
    JSON.parse(codec.decode(codec.encode(JSON.stringify(val)))),
    val,
  );
  assert.deepEqual(
    JSON.parse(codec.decode(Uint8Array.from([18, 3, 2, 1, 3]))),
    { nums: [2, 1, 3] },
  );
  for (const data of [
    { nope: true },
    { size: -1 },
    { nums: "" },
    { nums: [2147483648] },
    { name: 4 },
  ])
    assert.throws(() => codec.encode(JSON.stringify(data)));
  assert.throws(
    () => parseSchema('syntax="proto3"; import "evil.proto";'),
    /Imports/,
  );
  assert.throws(() => parseSchema("x".repeat(65537)), /64 KB/);
});
test("proto file imports resolve locally, preserve maps and reject missing or remote dependencies", () => {
  const service = {
    name: "echo.proto",
    source: `
    syntax="proto3"; package demo;
    import "shared/entry.proto";
    import "google/protobuf/timestamp.proto";
    message Card {
      map<string, demo.Entry> by_name = 1;
      map<int32,string> names = 2;
      map<bool,uint64> with_flags = 3;
      google.protobuf.Timestamp created = 4;
    }
    service Echo { rpc Call(Card) returns(Card); }
  `,
  };
  const entry = {
    name: "entry.proto",
    source: 'syntax="proto3"; package demo; message Entry { string label=1; }',
  };
  const [method] = parseSchemaFiles([service, entry]);
  const value = {
    by_name: { ["__proto__"]: { label: "kept" }, alex: { label: "Blue" } },
    names: { "-1": "before", 1: "after" },
    with_flags: { true: "18446744073709551615", false: "0" },
    created: { seconds: "12" },
  };
  assert.deepEqual(
    JSON.parse(method.decode(method.encode(JSON.stringify(value)))),
    value,
  );
  assert.deepEqual(
    [...method.encode('{"names":{"1":"A"}}')],
    [18, 5, 8, 1, 18, 1, 65],
  );
  assert.deepEqual(JSON.parse(method.decode(new Uint8Array([18, 0]))), {
    names: { 0: "" },
  });
  assert.throws(() => method.encode('{"with_flags":{"no":"1"}}'), /map key/);
  assert.throws(() => method.encode('{"names":[]}'), /map object/);
  assert.throws(() => method.encode('{"names":{"2147483648":"bad"}}'), /int32/);
  assert.throws(() => parseSchemaFiles([service]), /entry.proto/);
  assert.throws(() => parseSchemaFiles([service, entry, entry]), /distinct/);
  assert.throws(
    () =>
      parseSchema('syntax="proto3"; import "https://example.org/evil.proto";'),
    /relative/,
  );
});
test("Streaming Base64 yields complete messages incrementally across arbitrary network boundaries", async (t) => {
  const codec = parseSchema(schema)[1],
    got = [];
  let push;
  const stream = new ReadableStream({
    start(c) {
      push = c;
    },
  });
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(stream, {
        headers: { "Content-Type": "application/grpc-web-text+proto" },
      }),
  );
  const first = Promise.withResolvers();
  const response = sendGrpc({
    endpoint,
    payload: "{}",
    codec,
    streaming: true,
    onMessage: (v) => {
      got.push(JSON.parse(v));
      first.resolve();
    },
  });
  for (const ch of encode64(frame(codec.encode('{"name":"first"}'))))
    push.enqueue(bytes(ch));
  await first.promise;
  assert.deepEqual(got, [{ name: "first" }]);
  push.enqueue(
    bytes(
      encode64(frame(codec.encode('{"name":"second"}'))) + encode64(trailers),
    ),
  );
  push.close();
  const result = await response;
  assert.equal(result.count, 2);
  assert.equal(result.code, 0);
  assert.equal(got[1].name, "second");
});
test("Server streaming accepts empty successful streams and enforces message limits", async (t) => {
  let data = trailers;
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(data, {
        headers: { "Content-Type": "application/grpc-web+proto" },
      }),
  );
  const invoke = () => sendGrpc({ endpoint, payload: "", streaming: true });
  assert.equal((await invoke()).count, 0);
  data = join(new Uint8Array(251 * 5), trailers);
  await assert.rejects(invoke(), /250 messages/);
});
test("Protobuf binary request and response use big-endian frame lengths and trailer status", async (t) => {
  const payload = new Uint8Array([10, 3, 65, 66, 67]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(
      options.headers.get("Content-Type"),
      "application/grpc-web+proto",
    );
    assert.equal(options.headers.get("x-id"), "demo");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.deepEqual([...options.body], [0, 0, 0, 0, 5, ...payload]);
    return new Response(join(frame(payload), trailers), {
      headers: { "Content-Type": "application/grpc-web" },
    });
  });
  const r = await sendUnary({
    endpoint,
    payload: encode64(payload),
    metadata: "x-id: demo",
  });
  assert.equal(r.code, 0);
  assert.equal(r.body, "CgNBQkM=");
  assert.equal(r.trailers["x-custom"], "test");
});
test("Text mode supports separate padded segments and Unicode JSON", async (t) => {
  const payload = JSON.stringify({ message: "नमस्ते" });
  const data = frame(bytes(payload));
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.body, encode64(data));
    return new Response(
      encode64(data.slice(0, 2)) +
        "\r\n" +
        encode64(data.slice(2)) +
        encode64(trailers),
      {
        headers: {
          "content-type": "application/grpc-web-text+json; charset=utf-8",
        },
      },
    );
  });
  const result = await sendUnary({
    endpoint,
    payload,
    format: "json",
    textMode: true,
  });
  assert.equal(JSON.parse(result.body).message, "नमस्ते");
});
test("Nonzero trailer and headers-only statuses remain distinct from HTTP status", () => {
  const result = decodeUnary(
    frame(bytes("grpc-status: 7\r\ngrpc-message: Access%20denied"), 128),
    "proto",
  );
  assert.equal(result.label, "PERMISSION_DENIED");
  assert.equal(result.message, "Access denied");
  assert.equal(
    decodeUnary(new Uint8Array(), "proto", new Headers({ "grpc-status": "16" }))
      .label,
    "UNAUTHENTICATED",
  );
});
test("Reject malformed framing, compression, streaming and oversized data", () => {
  const empty = frame(new Uint8Array());
  for (const value of [
    empty,
    empty.slice(0, 3),
    join(empty, empty, trailers),
    join(trailers, empty),
    frame(bytes("a"), 1),
    new Uint8Array([0, 255, 255, 255, 255]),
    new Uint8Array(2097153),
  ])
    assert.throws(() => decodeUnary(value, "proto"));
  assert.equal(decodeUnary(join(empty, trailers), "proto").body, "");
});
test("Invalid input, unsafe metadata and response limits fail closed", async (t) => {
  const fake = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(new Uint8Array(2097153), {
        headers: { "Content-Type": "application/grpc-web+proto" },
      }),
  );
  for (const extra of [
    { endpoint: "http://example.org/svc" },
    { payload: "!!" },
    { format: "json", payload: "{" },
    { metadata: "Grpc-status: 0" },
  ])
    await assert.rejects(sendUnary({ endpoint, payload: "", ...extra }));
  assert.equal(fake.mock.callCount(), 0);
  await assert.rejects(sendUnary({ endpoint, payload: "" }), /2 MB/);
});
