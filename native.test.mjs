import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http2";
import { startAgent } from "./public/relay-agent.mjs";
import { sendGrpc } from "./grpc-web.js";
import { parseSchema } from "./grpc-schema.js";

const schema =
  'syntax="proto3"; package demo; message Msg{string name=1;} service Echo{rpc Unary(Msg) returns(Msg);rpc Watch(Msg) returns(stream Msg);rpc Upload(stream Msg) returns(Msg);rpc Chat(stream Msg) returns(stream Msg);}';
async function fixture(t) {
  const server = createServer();
  const requests = [];
  server.on("stream", (rpc, h) => {
    rpc.on("error", () => {});
    requests.push(h);
    if (h[":path"].endsWith("/Wait")) return;
    if (h[":path"].endsWith("/Error")) {
      rpc.respond({
        ":status": 200,
        "content-type": "application/grpc",
        "grpc-status": "7",
        "grpc-message": "No%20access",
      });
      rpc.end();
      return;
    }
    rpc.respond(
      { ":status": 200, "content-type": "application/grpc+proto" },
      { waitForTrailers: true },
    );
    rpc.on("wantTrailers", () =>
      rpc.sendTrailers({
        "grpc-status": "0",
        "x-report": "done",
        "set-cookie": "private=true",
      }),
    );
    let last;
    rpc.on("data", (chunk) => {
      if (h[":path"].endsWith("/Upload")) last = chunk;
      else {
        rpc.write(chunk);
        if (h[":path"].endsWith("/Watch")) rpc.write(chunk);
      }
    });
    rpc.on("end", () => rpc.end(last));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const agent = await startAgent([base], 0);
  t.after(() => {
    agent.server.closeAllConnections();
    agent.server.close();
    server.close();
  });
  const fetcher = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, opts) =>
    fetcher(url, {
      ...opts,
      headers: { ...opts.headers, origin: "http://127.0.0.1:4167" },
    }),
  );
  return { base, agent, requests };
}
test(
  "Native HTTP/2 agent sends unary, server streaming, metadata and gRPC errors",
  { timeout: 12000 },
  async (t) => {
    const { base, agent, requests } = await fixture(t);
    for (const codec of parseSchema(schema).slice(0, 2)) {
      const result = await sendGrpc({
        endpoint: base + codec.path,
        payload: '{"name":"नमस्ते"}',
        codec,
        streaming: codec.streaming,
        native: true,
        agent,
        metadata: "x-example: test",
      });
      assert.deepEqual(JSON.parse(result.body), { name: "नमस्ते" });
      assert.equal(result.count, codec.streaming ? 2 : 1);
      assert.equal(result.trailers["x-report"], "done");
      assert.equal(result.trailers["set-cookie"], undefined);
      assert.equal(requests.at(-1)["content-type"], "application/grpc+proto");
      assert.equal(requests.at(-1)["x-example"], "test");
      assert.equal(requests.at(-1).te, "trailers");
    }
    const failed = await sendGrpc({
      endpoint: base + "/demo.Echo/Error",
      payload: "",
      native: true,
      agent,
    });
    assert.equal(failed.code, 7);
    assert.equal(failed.message, "No access");
  },
);
test(
  "Native interactive client and bidirectional streams can half-close after edits",
  { timeout: 12000 },
  async (t) => {
    const { base, agent } = await fixture(t);
    for (const codec of parseSchema(schema).slice(2)) {
      assert.ok(codec.clientStreaming);
      const ready = Promise.withResolvers(),
        echoed = Promise.withResolvers();
      const run = sendGrpc({
        endpoint: base + codec.path,
        payload: '{"name":"first"}',
        codec,
        streaming: codec.streaming,
        native: true,
        agent,
        onReady: ready.resolve,
        onMessage: echoed.resolve,
      });
      const write = await ready.promise;
      if (codec.streaming)
        assert.equal(JSON.parse(await echoed.promise).name, "first");
      await write('{"name":"second"}');
      await write(null);
      const result = await run;
      assert.equal(JSON.parse(result.body).name, "second");
      assert.equal(result.count, codec.streaming ? 2 : 1);
      await assert.rejects(write(null), /Unknown call|Stream closed/);
    }
  },
);
test(
  "Native transport enforces pairing, allowlist, strict RPC path and cancellation",
  { timeout: 12000 },
  async (t) => {
    const { base, agent, requests } = await fixture(t);
    const opts = {
      endpoint: base + "/demo.Echo/Wait",
      payload: "",
      native: true,
      agent,
    };
    await assert.rejects(
      sendGrpc({ ...opts, agent: { ...agent, code: "bad" } }),
      /Pairing code/,
    );
    await assert.rejects(
      sendGrpc({
        ...opts,
        agent: { ...agent, targets: ["http://127.0.0.1:1"] },
        endpoint: "http://127.0.0.1:1/demo.Echo/Wait",
      }),
      /not allowed/,
    );
    await assert.rejects(
      sendGrpc({ ...opts, endpoint: base + "/health" }),
      /Service/,
    );
    await assert.rejects(
      sendGrpc({ ...opts, metadata: "connection: close" }),
      /Invalid metadata/,
    );
    assert.equal(requests.length, 0);
    const c = new AbortController();
    await assert.rejects(
      sendGrpc({ ...opts, onReady: () => c.abort() }, c.signal),
      /abort/i,
    );
  },
);
