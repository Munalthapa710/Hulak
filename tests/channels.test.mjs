import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server } from "socket.io";
import { WebSocketServer } from "ws";
import mqttPacket from "mqtt-packet";
import { channel, channelURL, mqttTopic, sse } from "../src/lib/channels.js";

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { server, host: "127.0.0.1:" + server.address().port };
}

async function openChannel(t, kind, url, options) {
  const controller = new AbortController();
  const ready = Promise.withResolvers(),
    message = Promise.withResolvers(),
    closed = Promise.withResolvers();
  const failure = Promise.withResolvers();
  const fail = (reason) => {
    if (controller.signal.aborted) closed.resolve();
    else failure.reject(new Error(reason));
  };
  t.after(() => controller.abort());
  const send = await channel(
    kind,
    url,
    options,
    controller.signal,
    (...args) => message.resolve(args),
    ready.resolve,
    fail,
  );
  await Promise.race([ready.promise, failure.promise]);
  return {
    send,
    receive: () => Promise.race([message.promise, failure.promise]),
    disconnect: () => {
      controller.abort();
      return closed.promise;
    },
  };
}

test(
  "SSE joins multi-line events across chunks, handles UTF-8 and carries event IDs",
  { timeout: 8000 },
  async (t) => {
    const { host } = await listen(t, (req, res) => {
      assert.equal(req.headers.accept, "text/event-stream");
      if (req.url === "/wrong") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("not a stream");
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
      });
      res.write(": comment\r\nid: 42\r\nevent: news\r\ndata: first\r");
      const bytes = Buffer.from("\ndata: नमस्ते\r\n\r\ndata: next\n\n");
      res.write(bytes.subarray(0, 9));
      setImmediate(() => res.end(bytes.subarray(9)));
    });
    const events = [];
    const controller = new AbortController();
    await sse(
      "http://" + host + "/events",
      controller.signal,
      (...args) => events.push(args),
      () => events.push("ready"),
    );
    assert.deepEqual(events, [
      "ready",
      ["news", "first\nनमस्ते", "42"],
      ["message", "next", "42"],
    ]);
    await assert.rejects(
      sse(
        "http://" + host + "/wrong",
        controller.signal,
        () => {},
        () => {},
      ),
      /text\/event-stream/,
    );
  },
);

test(
  "SSE disconnect aborts the live HTTP stream",
  { timeout: 8000 },
  async (t) => {
    const ended = Promise.withResolvers();
    const { host } = await listen(t, (_, res) => {
      res.on("close", ended.resolve);
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: hello\n\n");
    });
    const client = await openChannel(t, "SSE", "http://" + host, {});
    assert.equal(client.send, null);
    assert.deepEqual(await client.receive(), ["message", "hello", ""]);
    await client.disconnect();
    await ended.promise;
  },
);

test(
  "Socket.IO echoes named JSON events over a custom WebSocket path and disconnects",
  { timeout: 10000 },
  async (t) => {
    const { server, host } = await listen(t);
    const io = new Server(server, {
      path: "/relay",
      transports: ["websocket"],
    });
    const gone = Promise.withResolvers();
    io.on("connection", (socket) => {
      socket.on("echo", (payload) => socket.emit("reply", payload, 42));
      socket.on("disconnect", gone.resolve);
    });
    t.after(() => io.close());
    const client = await openChannel(t, "Socket.IO", "http://" + host, {
      path: "/relay",
    });
    assert.throws(() => client.send(" ", "bad"), /event name/);
    client.send("echo", JSON.stringify({ value: "sample" }));
    const [event, raw] = await client.receive();
    assert.equal(event, "reply");
    assert.deepEqual(JSON.parse(raw), [{ value: "sample" }, 42]);
    await client.disconnect();
    await gone.promise;
  },
);

test(
  "MQTT loopback broker completes CONNECT, SUBSCRIBE and QoS 1 PUBLISH over WS",
  { timeout: 12000 },
  async (t) => {
    const { server, host } = await listen(t);
    const broker = new WebSocketServer({ server, path: "/mqtt" });
    t.after(() => {
      for (const ws of broker.clients) ws.terminate();
      broker.close();
    });
    const seen = [],
      gone = Promise.withResolvers();
    broker.on("connection", (ws) => {
      const parser = mqttPacket.parser({ protocolVersion: 4 });
      const write = (packet) => ws.send(mqttPacket.generate(packet));
      ws.on("message", (chunk) => parser.parse(chunk));
      ws.on("close", gone.resolve);
      parser.on("packet", (packet) => {
        seen.push(packet.cmd);
        if (packet.cmd === "connect") {
          assert.equal(packet.protocolVersion, 4);
          assert.equal(packet.clean, true);
          write({ cmd: "connack", sessionPresent: false, returnCode: 0 });
        } else if (packet.cmd === "subscribe") {
          assert.equal(packet.subscriptions[0].topic, "relay/+");
          assert.equal(packet.subscriptions[0].qos, 1);
          write({ cmd: "suback", messageId: packet.messageId, granted: [1] });
        } else if (packet.cmd === "publish") {
          assert.equal(packet.qos, 1);
          assert.equal(packet.retain, false);
          write({ cmd: "puback", messageId: packet.messageId });
          write({
            cmd: "publish",
            topic: packet.topic,
            payload: packet.payload,
            qos: 0,
            retain: false,
            dup: false,
          });
        }
      });
    });
    const client = await openChannel(t, "MQTT", "ws://" + host + "/mqtt", {
      filter: "relay/+",
      qos: 1,
    });
    assert.throws(() => client.send("relay/#", "not sent"), /wildcards/);
    client.send("relay/demo", "सन्देश");
    assert.deepEqual(await client.receive(), ["relay/demo", "सन्देश"]);
    assert.deepEqual(seen.slice(0, 3), ["connect", "subscribe", "publish"]);
    await client.disconnect();
    await gone.promise;
  },
);

test("Channels reject plaintext public endpoints, embedded credentials and invalid topics", () => {
  for (const [kind, url] of [
    ["SSE", "http://example.org"],
    ["Socket.IO", "https://user:pass@example.org"],
    ["MQTT", "ws://example.org"],
    ["MQTT", "wss://example.org/#fragment"],
  ])
    assert.throws(() => channelURL(url, kind));
  assert.equal(mqttTopic("a/+/b"), "a/+/b");
  for (const topic of ["", "a\0b", "a".repeat(1025)])
    assert.throws(() => mqttTopic(topic));
});
