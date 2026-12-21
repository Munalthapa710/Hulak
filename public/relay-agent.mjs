#!/usr/bin/env node
// Relay Desktop Agent. Requires Node.js 24+. No dependencies or configuration files.
import { createServer } from "node:http";
import { connect } from "node:http2";
import { randomBytes, timingSafeEqual } from "node:crypto";

const host = "127.0.0.1";
const trusted = new Set([
  "https://relay-api-lab-7c26.vercel.app",
  "https://hulak.munalthapa710.com.np",
  "http://127.0.0.1:4167",
]);
const limit = 2_000_000;
const methods = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);
const forbidden =
  /^(?:connection|content-length|cookie2?|expect|forwarded|host|keep-alive|origin|proxy-.*|referer|sec-.*|te|trailer|transfer-encoding|upgrade|via|x-forwarded-.*|x-http-method-override)$/i;

function requireThat(ok, status, message) {
  if (!ok) throw Object.assign(Error(message), { status });
}
function parseUrl(value) {
  requireThat(
    typeof value === "string" && value.length <= 16384,
    400,
    "Invalid URL.",
  );
  let u;
  try {
    u = new URL(value);
  } catch {
    throw Object.assign(Error("Invalid URL."), { status: 400 });
  }
  requireThat(
    ["http:", "https:"].includes(u.protocol) && !u.username && !u.password,
    400,
    "Use HTTP(S) without embedded credentials.",
  );
  return u;
}
function allowOrigin(raw) {
  const u = parseUrl(raw);
  requireThat(
    u.pathname === "/" && !u.search && !u.hash && !raw.includes("*"),
    400,
    "Specify an exact origin without a path, query, wildcard or fragment.",
  );
  return u.origin;
}
async function readBytes(stream, cap) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    requireThat(bytes <= cap, 413, "Agent payload exceeds the size limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function runTarget(data, targets, signal) {
  const url = parseUrl(data.url);
  requireThat(
    targets.has(url.origin),
    403,
    "Target origin is not allowed. Restart the agent with that exact origin.",
  );
  requireThat(methods.has(data.method), 400, "Unsupported method.");
  requireThat(
    Array.isArray(data.headers) && data.headers.length <= 100,
    400,
    "Invalid headers.",
  );
  const headers = new Headers();
  for (const entry of data.headers) {
    requireThat(
      Array.isArray(entry) &&
        entry.length === 2 &&
        entry.every((x) => typeof x === "string") &&
        entry[0].length <= 256 &&
        entry[1].length <= 16384,
      400,
      "Invalid header.",
    );
    const [key, value] = entry;
    requireThat(!forbidden.test(key), 400, "This header cannot be forwarded.");
    try {
      headers.append(key, value);
    } catch {
      throw Object.assign(Error("Invalid header."), { status: 400 });
    }
  }
  let body;
  if (data.body !== null) {
    requireThat(
      typeof data.body === "string" && !["GET", "HEAD"].includes(data.method),
      400,
      "Invalid request body.",
    );
    body = Buffer.from(data.body, "base64");
    requireThat(body.length <= limit, 413, "Agent upload exceeds 2 MB.");
  }
  const response = await fetch(url, {
    headers,
    body,
    method: data.method,
    redirect: "manual",
    credentials: "omit",
    signal,
  });
  const bytes = response.body ? await readBytes(response.body, limit) : null;
  // Node fetch transparently decodes compressed bodies. Never relay a cookie to the application.
  const safeHeaders = [...response.headers].filter(
    ([k]) =>
      ![
        "set-cookie",
        "set-cookie2",
        "transfer-encoding",
        "content-encoding",
        "content-length",
      ].includes(k),
  );
  return {
    status: response.status,
    statusText: response.statusText,
    headers: safeHeaders,
    body: bytes === null ? null : bytes.toString("base64"),
  };
}

// One authenticated browser response per HTTP/2 stream. Separate writes let
// the browser continue sending while a streaming response is being read.
function sendFrame(call, message, end) {
  requireThat(
    !call.rpc.closed && !call.rpc.writableEnded,
    409,
    "Stream closed.",
  );
  if (message !== null) {
    requireThat(
      typeof message === "string" && message.length <= 1400000,
      400,
      "Invalid gRPC message.",
    );
    const payload = Buffer.from(message, "base64");
    requireThat(payload.toString("base64") === message, 400, "Invalid Base64.");
    requireThat(
      call.count < 250 && call.size + payload.length <= 1048576,
      413,
      "Upload exceeds 250 messages or 1 MB.",
    );
    call.count++;
    call.size += payload.length;
    const prefix = Buffer.alloc(5);
    prefix.writeUInt32BE(payload.length, 1);
    call.rpc.write(Buffer.concat([prefix, payload]));
  }
  if (end) call.rpc.end();
}
function nativeRpc(data, targets, signal, res, calls, origin) {
  const url = parseUrl(data.url);
  requireThat(targets.has(url.origin), 403, "Target origin is not allowed.");
  requireThat(
    url.protocol === "https:" ||
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname),
    400,
    "Plaintext gRPC is limited to loopback.",
  );
  requireThat(
    !url.search &&
      !url.hash &&
      /^\/[A-Za-z_][\w.]*\/[A-Za-z_]\w*$/.test(url.pathname),
    400,
    "Use /package.Service/Method.",
  );
  requireThat(
    typeof data.id === "string" &&
      /^[a-f0-9-]{36}$/.test(data.id) &&
      !calls.has(data.id),
    400,
    "Invalid call ID.",
  );
  requireThat(calls.size < 8, 429, "Too many active calls.");
  requireThat(
    ["json", "proto"].includes(data.format) && typeof data.body === "string",
    400,
    "Invalid gRPC request.",
  );
  requireThat(
    Array.isArray(data.headers) &&
      data.headers.length <= 100 &&
      JSON.stringify(data.headers).length <= 32768,
    400,
    "Invalid metadata.",
  );
  const headers = Object.create(null);
  for (const entry of data.headers) {
    requireThat(
      Array.isArray(entry) && entry.length === 2,
      400,
      "Invalid metadata.",
    );
    const [name, value] = entry;
    requireThat(
      typeof name === "string" &&
        /^[-a-z0-9_.]+$/.test(name) &&
        !forbidden.test(name) &&
        !/^(?:grpc-|content-|set-cookie|http2-settings)/.test(name) &&
        typeof value === "string" &&
        /^[\x20-\x7e]*$/.test(value),
      400,
      "Invalid metadata.",
    );
    headers[name] = value;
  }
  const session = connect(url.origin, {
    rejectUnauthorized: true,
    settings: { enablePush: false },
  });
  session.on("error", () => {
    if (!res.writableEnded) res.destroy();
  });
  try {
    const rpc = session.request({
      ...headers,
      ":method": "POST",
      ":path": url.pathname,
      te: "trailers",
      "grpc-timeout": "30S",
      "content-type": "application/grpc+" + data.format,
    });
    const call = { rpc, origin, count: 0, size: 0 };
    let total = 0,
      trailers,
      valid = false,
      closed = false;
    const stop = () => {
      if (closed) return;
      closed = true;
      calls.delete(data.id);
      session.destroy();
      if (!res.writableEnded) res.destroy();
    };
    rpc.on("error", stop);
    rpc.on("close", stop);
    signal.addEventListener("abort", stop, { once: true });
    rpc.on("response", (h) => {
      valid =
        h[":status"] === 200 &&
        /^application\/grpc(?:\+(?:proto|json))?(?:;|$)/i.test(
          h["content-type"] || "",
        );
      if (h["grpc-status"] !== undefined) trailers = h;
    });
    rpc.on("trailers", (h) => {
      trailers = h;
    });
    rpc.on("data", (chunk) => {
      total += chunk.length;
      if (!valid || total > limit) return stop();
      if (!res.write(chunk)) {
        rpc.pause();
        res.once("drain", () => rpc.resume());
      }
    });
    rpc.on("end", () => {
      if (closed) return;
      const ok = valid && /^\d+$/.test(trailers?.["grpc-status"]);
      const lines = ok
        ? Object.entries(trailers)
            .filter(
              ([key, value]) =>
                /^[-a-z0-9_.]+$/.test(key) &&
                !/^set-cookie/.test(key) &&
                typeof value === "string" &&
                !/[\r\n]/.test(value),
            )
            .map(([k, v]) => k + ": " + v)
            .join("\r\n")
        : "grpc-status: 14\r\ngrpc-message: Expected a native gRPC response with trailers";
      const tail = Buffer.from(lines + "\r\n");
      if (tail.length > 65536) return stop();
      const prefix = Buffer.alloc(5);
      prefix[0] = 128;
      prefix.writeUInt32BE(tail.length, 1);
      res.end(Buffer.concat([prefix, tail]));
      stop();
    });
    sendFrame(call, data.body, !data.clientStream);
    calls.set(data.id, call);
    res.writeHead(200, {
      "Content-Type": "application/grpc-web+" + data.format,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.flushHeaders();
  } catch (e) {
    session.destroy();
    throw e;
  }
}
export async function startAgent(origins, port = 47831) {
  const calls = new Map();
  const targets = new Set(origins.map(allowOrigin));
  requireThat(
    targets.size > 0,
    400,
    "Usage: node relay-agent.mjs http://localhost:5000 [https://api.example.com]",
  );
  const code = randomBytes(32).toString("base64url");
  const expected = Buffer.from("Bearer " + code);
  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      const send = (status, data) => {
        if (!res.destroyed) {
          res.writeHead(status, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          res.end(JSON.stringify(data));
        }
      };
      try {
        const origin = req.headers.origin;
        requireThat(
          req.headers.host === host + ":" + server.address().port &&
            trusted.has(origin),
          403,
          "Untrusted origin or host.",
        );
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        requireThat(
          ["/v1/pair", "/v1/fetch", "/v1/grpc", "/v1/grpc-write"].includes(
            req.url,
          ),
          404,
          "Unknown endpoint.",
        );
        if (req.method === "OPTIONS") {
          res.setHeader("Access-Control-Allow-Methods", "POST");
          res.setHeader(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type",
          );
          res.setHeader("Access-Control-Allow-Private-Network", "true");
          res.writeHead(204);
          res.end();
          return;
        }
        requireThat(req.method === "POST", 405, "POST required.");
        const provided = Buffer.from(req.headers.authorization || "");
        requireThat(
          provided.length === expected.length &&
            timingSafeEqual(provided, expected),
          401,
          "Pairing code rejected. Pair again with the current code.",
        );
        requireThat(
          req.headers["content-type"] === "application/json",
          415,
          "Expected JSON.",
        );
        if (req.url === "/v1/pair") {
          send(200, { targets: [...targets] });
          return;
        }
        requireThat(
          !req.headers["content-length"] ||
            Number(req.headers["content-length"]) <= 3000000,
          413,
          "Agent payload exceeds 3 MB.",
        );
        const raw = await readBytes(req, 3000000);
        let data;
        try {
          data = JSON.parse(raw.toString());
        } catch {
          requireThat(false, 400, "Invalid payload.");
        }
        requireThat(data && typeof data === "object", 400, "Invalid request.");
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(60000),
        ]);
        if (req.url === "/v1/grpc") {
          nativeRpc(
            data,
            targets,
            AbortSignal.any([signal, AbortSignal.timeout(30000)]),
            res,
            calls,
            origin,
          );
          return;
        }
        if (req.url === "/v1/grpc-write") {
          const call = calls.get(data.id);
          requireThat(call && call.origin === origin, 404, "Unknown call.");
          sendFrame(call, data.body, data.end === true);
          send(200, { ok: true });
          return;
        }
        send(200, await runTarget(data, targets, signal));
      } catch (e) {
        send(e.status || 502, {
          error: e.status
            ? e.message
            : "Target unreachable, timed out or TLS validation failed.",
        });
      }
    },
  );
  server.maxConnections = 32;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return { server, code, port: server.address().port, targets: [...targets] };
}
if (import.meta.main) {
  try {
    const { port, code, targets } = await startAgent(process.argv.slice(2));
    console.log("Relay Desktop Agent on http://" + host + ":" + port);
    console.log("Allowed targets:", targets.join(", "));
    console.log("Pairing code:", code);
    console.log(
      "Keep the code private. Press Ctrl+C to stop and invalidate it.",
    );
  } catch (e) {
    console.error(
      e.code === "EADDRINUSE"
        ? "Port 47831 is in use. Stop the existing agent before restarting."
        : e.status
          ? e.message
          : "Could not start agent.",
    );
    process.exitCode = 1;
  }
}
