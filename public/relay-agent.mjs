#!/usr/bin/env node
// Relay Desktop Agent. Requires Node.js 24+. No dependencies or configuration files.
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";

const host = "127.0.0.1";
const trusted = new Set([
  "https://relay-api-lab-7c26.vercel.app",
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

export async function startAgent(origins, port = 47831) {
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
          ["/v1/pair", "/v1/fetch"].includes(req.url),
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
