import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as secureServer } from "node:https";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { startAgent } from "../public/relay-agent.mjs";
import { agentFetch, manageAgent } from "../src/lib/desktop.js";

const origin = "http://127.0.0.1:4167";
const production = "https://relay-api-lab-7c26.vercel.app";
test("paired HTTPS sessions enforce CA verification and present only the selected client certificate", async (t) => {
  const gitSSL = "C:/Program Files/Git/usr/bin/openssl.exe";
  const ssl = spawnSync(
    existsSync(gitSSL) ? gitSSL : "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "-",
      "-out",
      "-",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-days",
      "1",
    ],
    { encoding: "utf8", windowsHide: true },
  );
  if (ssl.error?.code === "ENOENT") return t.skip("OpenSSL is unavailable");
  assert.equal(ssl.status, 0);
  const [cert] = ssl.stdout.match(
    /-----BEGIN CERTIFICATE-----[^]*?-----END CERTIFICATE-----/,
  );
  const [key] = ssl.stdout.match(
    /-----BEGIN (?:RSA )?PRIVATE KEY-----[^]*?-----END (?:RSA )?PRIVATE KEY-----/,
  );
  const echo = secureServer(
    { key, cert, ca: cert, requestCert: true, rejectUnauthorized: true },
    (req, res) => res.end("mutual TLS"),
  );
  await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
  t.after(() => stop(echo));
  const target = "https://127.0.0.1:" + echo.address().port;
  const { server, code, port, targets } = await startAgent([target], 0);
  t.after(() => stop(server));
  const agent = { code, port, targets, session: crypto.randomUUID() };
  const native = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, init) =>
    native(url, { ...init, headers: { ...init.headers, Origin: origin } }),
  );
  await assert.rejects(agentFetch(agent, target), /TLS/);
  const info = await manageAgent(agent, target, "cert", {
    cert,
    key,
    ca: cert,
    passphrase: "",
  });
  assert.equal(info.client, true);
  assert.equal(JSON.stringify(info).includes("PRIVATE KEY"), false);
  const response = await agentFetch(agent, target);
  assert.equal(await response.text(), "mutual TLS");
  assert.ok(response.timings.TLS >= 0);
  await manageAgent(agent, target, "uncert");
  await assert.rejects(agentFetch(agent, target), /TLS/);
});
const stop = (s) => {
  s.closeAllConnections();
  s.close();
};
test("agent requires explicit target origins", async () => {
  for (const targets of [
    [],
    ["*"],
    ["https://user:pass@example.org"],
    ["http://localhost/path"],
    ["https://*.example.org"],
  ])
    await assert.rejects(startAgent(targets, 0));
});
test("loopback agent authorizes browser callers and streams local responses without following redirects", async (t) => {
  let hits = 0;
  const echo = createServer(async (req, res) => {
    hits++;
    if (req.url === "/wait") {
      return;
    }
    if (req.url === "/redirect") {
      res.writeHead(307, { Location: "/unexpected" });
      res.end();
      return;
    }
    if (req.url === "/empty") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.url === "/large") {
      res.end(Buffer.alloc(2000001));
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    res.writeHead(201, {
      "Content-Type": "application/json",
      "set-cookie": "hidden=secret; Path=/",
      "X-Trace": "sample",
    });
    res.end(
      JSON.stringify({
        method: req.method,
        url: req.url,
        body: Buffer.concat(chunks).toString(),
        headers: req.headers,
      }),
    );
  });
  await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
  t.after(() => stop(echo));
  const target = "http://127.0.0.1:" + echo.address().port;
  const { code, server, port, targets } = await startAgent([target], 0);
  t.after(() => stop(server));
  assert.equal(server.address().address, "127.0.0.1");
  const agent = { code, targets, port },
    local = "http://127.0.0.1:" + port;
  const native = globalThis.fetch;
  const call = (route, body, headers = {}, method = "POST") =>
    native(local + "/v1/" + route, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Authorization: "Bearer " + code,
        ...headers,
      },
      body: JSON.stringify(body),
    });
  for (const source of [
    origin,
    production,
    "https://hulak.munalthapa710.com.np",
  ]) {
    const pre = await call("pair", undefined, { Origin: source }, "OPTIONS");
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), source);
    assert.deepEqual(
      (await (await call("pair", {}, { Origin: source })).json()).targets,
      [target],
    );
  }
  assert.equal(
    (await call("pair", {}, { Origin: production + ".evil.test" })).status,
    403,
  );
  assert.equal(
    (await call("pair", {}, { Authorization: "Bearer bad" })).status,
    401,
  );
  assert.equal(
    (
      await call("fetch", {
        url: local,
        method: "GET",
        headers: [],
        body: null,
      })
    ).status,
    403,
  );
  for (const k of ["host", "cookie", "connection", "x-forwarded-host"]) {
    assert.equal(
      (
        await call("fetch", {
          url: target,
          method: "GET",
          headers: [[k, "x"]],
          body: null,
        })
      ).status,
      400,
    );
  }
  assert.equal(hits, 0);
  // Node's native fetch has no browser origin. Supply just that browser header for the loopback leg.
  t.mock.method(globalThis, "fetch", (url, init) =>
    String(url).startsWith(local + "/v1/")
      ? native(url, { ...init, headers: { ...init.headers, Origin: origin } })
      : native(url, init),
  );
  const response = await agentFetch(agent, target + "/echo?foo=1", {
    method: "POST",
    headers: { Authorization: "Bearer target-only" },
    body: "Hi नमस्ते",
  });
  assert.ok(response instanceof Response);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.headers.get("x-trace"), "sample");
  const echoed = await response.json();
  assert.equal(echoed.url, "/echo?foo=1");
  assert.equal(echoed.headers.authorization, "Bearer target-only");
  assert.equal(echoed.body, "Hi नमस्ते");
  assert.ok(!JSON.stringify(echoed).includes(code));
  const form = new FormData();
  form.append("f", new File(["hello"], "note.txt"));
  const upload = await (
    await agentFetch(agent, target, { method: "POST", body: form })
  ).json();
  assert.match(
    upload.headers["content-type"],
    /multipart\/form-data; boundary=/,
  );
  assert.match(upload.body, /note.txt/);
  assert.match(upload.body, /hello/);
  assert.equal((await agentFetch(agent, target + "/empty")).status, 204);
  const before = hits;
  assert.equal(
    (await agentFetch(agent, target + "/redirect", { redirect: "follow" }))
      .status,
    307,
  );
  assert.equal(hits, before + 1);
  await assert.rejects(agentFetch(agent, target + "/large"), /2 MB|size limit/);
  assert.equal(
    (
      await (
        await agentFetch(agent, target + "/large", { largeDownload: true })
      ).arrayBuffer()
    ).byteLength,
    2000001,
  );
  assert.ok(response.timings.TCP >= 0);
  const paired = { ...agent, session: crypto.randomUUID() };
  const read = async (path = "/echo", opts = {}, client = paired) =>
    (await (await agentFetch(client, target + path, opts)).json()).headers
      .cookie;
  await manageAgent(paired, target, "enable", { enabled: true });
  assert.equal(await read(), undefined);
  const jar = await manageAgent(paired, target, "list");
  assert.equal(jar.cookies[0].name, "hidden");
  assert.equal(JSON.stringify(jar).includes("secret"), false);
  assert.equal(await read(), "hidden=secret");
  assert.equal(await read("/echo", { disableCookies: true }), undefined);
  assert.equal(
    await read("/echo", {}, { ...paired, session: crypto.randomUUID() }),
    undefined,
  );
  await manageAgent(paired, target, "set", {
    line: "x=only; HttpOnly; Path=/nested",
  });
  assert.equal(await read("/nested/page"), "x=only; hidden=secret");
  assert.equal(await read("/nested2"), "hidden=secret");
  await manageAgent(paired, target, "set", {
    line: "x=expired; Path=/nested; Max-Age=0",
  });
  assert.equal(await read("/nested/page"), "hidden=secret");
  await assert.rejects(
    manageAgent(paired, target, "set", {
      line: "wrong=yes; Domain=example.org",
    }),
    /Invalid cookie/,
  );
  await assert.rejects(
    manageAgent(paired, target, "set", { line: "wrong=yes; Secure" }),
    /Invalid cookie/,
  );
  await assert.rejects(
    manageAgent(paired, target, "cert", {
      ca: "x",
      cert: "",
      key: "",
      passphrase: "",
    }),
    /HTTPS/,
  );
  await manageAgent(paired, target, "clear");
  assert.equal(await read(), undefined);
  await assert.rejects(
    agentFetch(agent, target + "/wait", { signal: AbortSignal.timeout(100) }),
    (e) => e.name === "TimeoutError",
  );
  await assert.rejects(agentFetch(agent, local), /not allowed/);
});
