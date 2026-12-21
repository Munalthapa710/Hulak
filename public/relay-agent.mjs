#!/usr/bin/env node
// Relay Desktop Agent. Requires Node.js 24+. Only NTLM needs an optional package.
import { createServer } from "node:http";
import { request as plainRequest } from "node:http";
import { request as secureRequest } from "node:https";
import { createSecureContext } from "node:tls";
import { X509Certificate } from "node:crypto";
import { createGunzip, createInflate, createBrotliDecompress } from "node:zlib";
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
// Session keys are fresh per pairing and per workspace. Keep secrets here,
// never in the browser's cookie store, team documents or request history.
function profileFor(profiles, origin, target, key) {
  requireThat(
    typeof key === "string" && /^[a-f0-9-]{36}$/.test(key),
    400,
    "Invalid session.",
  );
  const id = JSON.stringify([origin, target, key]);
  const now = Date.now();
  for (const [k, p] of profiles)
    if (now - p.touched > 3600000) profiles.delete(k);
  const profile = profiles.get(id) || { cookies: [], active: false };
  profile.touched = now;
  profile.cookies = profile.cookies.filter(
    (c) => !c.expires || c.expires > now,
  );
  requireThat(
    profiles.has(id) || profiles.size < 100,
    429,
    "Too many agent sessions.",
  );
  profiles.set(id, profile);
  return profile;
}
function setCookie(jar, url, text) {
  if (
    typeof text !== "string" ||
    text.length > 4096 ||
    /[\x00-\x1f\x7f-\uffff]/.test(text)
  )
    return false;
  const [pair, ...attributes] = text.split(";").map((x) => x.trim());
  const at = pair.indexOf("=");
  const name = pair.slice(0, at),
    value = pair.slice(at + 1);
  if (at <= 0 || !/^[\w!#$%&'*+.^`|~-]+$/.test(name) || /[,\s\\]/.test(value))
    return false;
  const attrs = new Map(
    attributes.map((a) => {
      const i = a.indexOf("=");
      return [
        (i < 0 ? a : a.slice(0, i)).trim().toLowerCase(),
        i < 0 ? "" : a.slice(i + 1).trim(),
      ];
    }),
  );
  const domain = attrs.get("domain")?.toLowerCase().replace(/^\./, "");
  // Restrict even domain cookies to the exact paired origin.
  if (domain && url.hostname !== domain && !url.hostname.endsWith("." + domain))
    return false;
  const secure = attrs.has("secure"),
    httpOnly = attrs.has("httponly");
  const path = attrs.get("path")?.startsWith("/")
    ? attrs.get("path")
    : url.pathname.slice(0, url.pathname.lastIndexOf("/")) || "/";
  if (
    (secure && url.protocol !== "https:") ||
    (/^__(Secure|Host)-/.test(name) && !secure) ||
    (name.startsWith("__Host-") &&
      (attrs.has("domain") || attrs.get("path") !== "/")) ||
    (attrs.get("samesite")?.toLowerCase() === "none" && !secure)
  )
    return false;
  const max = attrs.get("max-age");
  const expires = /^-?\d+$/.test(max)
    ? Date.now() + Math.min(34560000, Number(max)) * 1000
    : Date.parse(attrs.get("expires"));
  const existing = jar.cookies.find((c) => c.name === name && c.path === path);
  if (expires <= Date.now()) {
    jar.cookies = jar.cookies.filter((c) => c !== existing);
    return true;
  }
  const item = {
    name,
    path,
    value,
    secure,
    httpOnly,
    expires: Number.isFinite(expires) ? expires : null,
  };
  if (existing) Object.assign(existing, item);
  else {
    if (jar.cookies.length >= 100) jar.cookies.shift();
    jar.cookies.push(item);
  }
  return true;
}
function manageSession(data, profile, target) {
  switch (data.action) {
    case "list":
      break;
    case "enable":
      profile.active = data.enabled === true;
      break;
    case "remove":
      profile.cookies = profile.cookies.filter(
        (c) => c.name !== data.name || c.path !== data.path,
      );
      break;
    case "clear":
      profile.cookies = [];
      break;
    case "set":
      requireThat(
        setCookie(profile, new URL(target), data.line),
        400,
        "Invalid cookie or domain, path or Secure attribute.",
      );
      break;
    case "cert": {
      const { cert, key, ca, passphrase } = data;
      requireThat(
        target.startsWith("https://") &&
          !!cert === !!key &&
          (cert || ca) &&
          [cert, key, ca, passphrase].every(
            (x) => typeof x === "string" && x.length < 128000,
          ),
        400,
        "Select a certificate and key or a CA for an HTTPS target.",
      );
      const credentials = {
        ...(cert && { cert, key, passphrase }),
        ...(ca && { ca }),
      };
      try {
        if (cert) new X509Certificate(cert);
        if (ca) new X509Certificate(ca);
        createSecureContext(credentials);
      } catch {
        requireThat(false, 400, "Invalid PEM certificate, key or passphrase.");
      }
      profile.tls = credentials;
      break;
    }
    case "uncert":
      delete profile.tls;
      break;
    default:
      requireThat(false, 400, "Unknown session action.");
  }
  return {
    active: profile.active,
    client: !!profile.tls?.cert,
    ca: !!profile.tls?.ca,
    cookies: profile.cookies.map(
      ({ name, path, secure, httpOnly, expires }) => ({
        name,
        path,
        secure,
        httpOnly,
        expires,
      }),
    ),
  };
}
async function timedRequest(url, headers, method, body, signal, tls, timings) {
  const start = performance.now();
  let last = start;
  function mark(stage) {
    const now = performance.now();
    timings[stage] = Math.round((now - last) * 10) / 10;
    last = now;
  }
  const incoming = await new Promise((resolve, reject) => {
    const request = url.protocol === "https:" ? secureRequest : plainRequest;
    headers.set("accept-encoding", "identity");
    const req = request(
      url,
      {
        ...tls,
        method,
        signal,
        agent: false,
        headers: Object.fromEntries(headers),
      },
      resolve,
    );
    req.once("socket", (s) => {
      s.once("lookup", () => mark("DNS"));
      s.once("connect", () => mark("TCP"));
      s.once("secureConnect", () => mark("TLS"));
    });
    req.once("error", reject);
    req.end(body);
  });
  timings.headers = Math.round(performance.now() - start);
  const responseHeaders = new Headers();
  for (let i = 0; i < incoming.rawHeaders.length; i += 2)
    responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
  const noBody =
    method === "HEAD" || [204, 205, 304].includes(incoming.statusCode);
  if (noBody) incoming.resume();
  const decode = {
    gzip: createGunzip,
    deflate: createInflate,
    br: createBrotliDecompress,
  }[incoming.headers["content-encoding"]];
  let stream = noBody ? null : incoming;
  if (
    stream &&
    typeof decode === "function" &&
    ["gzip", "br", "deflate"].includes(incoming.headers["content-encoding"])
  ) {
    const decoder = decode();
    incoming.on("error", (error) => decoder.destroy(error));
    decoder.on("close", () => incoming.destroy());
    stream = incoming.pipe(decoder);
  }
  return {
    status: incoming.statusCode,
    statusText: incoming.statusMessage,
    headers: responseHeaders,
    body: stream,
  };
}
async function runTarget(data, targets, signal, profile) {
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
  const useJar = profile?.active && !data.disableCookies;
  if (useJar) {
    const cookie = profile.cookies
      .filter(
        (c) =>
          url.pathname === c.path ||
          url.pathname.startsWith(c.path.endsWith("/") ? c.path : c.path + "/"),
      )
      .sort((a, b) => b.path.length - a.path.length)
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    requireThat(
      cookie.length < 16384,
      400,
      "Cookies too large. Clear unused cookies.",
    );
    if (cookie) headers.set("cookie", cookie);
  }
  const timings = {};
  requireThat(
    !data.ntlm || !profile?.tls,
    400,
    "NTLM and custom certificates cannot be combined.",
  );
  const response = data.ntlm
    ? await runNtlm(url, headers, body, data.method, data.ntlm, signal)
    : await timedRequest(
        url,
        headers,
        data.method,
        body,
        signal,
        profile?.tls,
        timings,
      );
  const cap = data.largeDownload === true ? 25000000 : limit;
  const bytes = response.body ? await readBytes(response.body, cap) : null;
  if (useJar)
    for (const line of response.headers.getSetCookie())
      setCookie(profile, url, line);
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
    timings,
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
  const profiles = new Map();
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
          [
            "/v1/pair",
            "/v1/session",
            "/v1/fetch",
            "/v1/grpc",
            "/v1/grpc-write",
          ].includes(req.url),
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
          send(200, { targets: [...targets], sessions: true, ntlm: true });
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
        const target = parseUrl(data.url).origin;
        requireThat(targets.has(target), 403, "Target origin is not allowed.");
        const profile =
          data.session && profileFor(profiles, origin, target, data.session);
        if (req.url === "/v1/session") {
          requireThat(profile, 400, "No agent session.");
          send(200, manageSession(data, profile, target));
          return;
        }
        send(200, await runTarget(data, targets, signal, profile));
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

// Connection-oriented NTLMv2 uses a private, single-use HTTP/1.1 pool.
// Never share an authenticated socket across requests, tabs or workspaces.
async function runNtlm(url, headers, body, method, ntlm, signal) {
  requireThat(
    url.protocol === "https:" ||
      ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname),
    400,
    "NTLM needs HTTPS or loopback.",
  );
  const { username, password, domain = "", workstation = "" } = ntlm;
  requireThat(
    username &&
      password &&
      [username, password, domain, workstation].every(
        (v) => typeof v === "string" && v.length <= 1024 && !/[\0\r\n]/.test(v),
      ) &&
      username.length + domain.length + workstation.length <= 192 &&
      !headers.has("authorization"),
    400,
    "Check the NTLM credentials and remove any manual Authorization header.",
  );
  const { default: client } = await import("@ewsjs/ntlm-client").catch(() => {
    throw Object.assign(
      Error(
        "Install @ewsjs/ntlm-client@3.0.1 in the Desktop Agent directory for NTLM.",
      ),
      { status: 400 },
    );
  });
  const transport = await import(
    url.protocol === "https:" ? "node:https" : "node:http"
  );
  const agent = new transport.Agent({ keepAlive: true, maxSockets: 1 });
  let firstSocket;
  function send(authorization, probe) {
    return new Promise((resolve, reject) => {
      const outgoing = probe ? {} : Object.fromEntries(headers);
      outgoing.authorization = authorization;
      outgoing["accept-encoding"] = "identity";
      const req = transport.request(
        url,
        {
          method: probe ? "HEAD" : method,
          agent,
          signal,
          headers: outgoing,
        },
        resolve,
      );
      req.on("error", reject);
      req.once("socket", (socket) => {
        if (probe) firstSocket = socket;
        if (socket !== firstSocket) {
          req.destroy(
            Object.assign(
              Error("NTLM needs a persistent HTTP/1.1 connection."),
              { status: 400 },
            ),
          );
          return;
        }
        req.end(probe ? undefined : body);
      });
    });
  }
  try {
    // Use HEAD for the challenge. Never submit a mutation or body twice.
    const probe = await send(
      client.createType1Message(workstation, domain),
      true,
    );
    const challenge = probe.headers["www-authenticate"]?.match(
      /(?:^|,\s*)NTLM\s+([a-zA-Z0-9+/]+=*)(?=,|$)/i,
    );
    await readBytes(probe, limit);
    requireThat(
      probe.statusCode === 401 && challenge,
      400,
      "The endpoint must issue an NTLM challenge on HEAD.",
    );
    const info = client.decodeType2Message(challenge[1]);
    requireThat(
      info.version === 2 &&
        info.challenge?.length === 8 &&
        info.targetInfo?.buffer?.length,
      400,
      "The server must support NTLMv2 with target information.",
    );
    const answer = client.createType3Message(
      info,
      username,
      password,
      workstation,
      domain || info.targetName,
    );
    const response = await send(answer, false);
    const bytes = await readBytes(response, limit);
    const empty =
      method === "HEAD" || [204, 205, 304].includes(response.statusCode);
    const result = new Headers();
    for (let i = 0; i < response.rawHeaders.length; i += 2)
      result.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
    return new Response(empty ? null : bytes, {
      status: response.statusCode,
      statusText: response.statusMessage,
      headers: result,
    });
  } finally {
    agent.destroy();
  }
}
