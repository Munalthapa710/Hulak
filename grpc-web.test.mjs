import test from "node:test";
import assert from "node:assert/strict";
import { decodeUnary, encode64, frame, sendUnary } from "./grpc-web.js";
const bytes = (value) => new TextEncoder().encode(value);
const join = (...parts) => new Uint8Array(Buffer.concat(parts));
const trailers = frame(bytes("grpc-status: 0\r\nx-custom: test\r\n"), 128);
const endpoint = "https://api.example.org/demo.Echo/Call";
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
