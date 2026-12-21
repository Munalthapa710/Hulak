import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAuthorization,
  hasAuthorization,
  authorizedFetch,
} from "../src/lib/authorization.js";
import { portableAuth, readPolicy, writePolicy } from "../src/lib/scope-policy.js";
import { createServer } from "node:http";
import { agentFetch } from "../src/lib/desktop.js";
import { startAgent } from "../public/relay-agent.mjs";
import { expand } from "../src/lib/variables.js";

const bearer = { type: "bearer", token: "{{token}}" };
const vars = {
  token: "example",
  name: "X-Client-Key",
  key: "demo +?&",
  username: "Māyā",
  password: "admin:test",
};
function prepare(auth, collectionAuth) {
  const url = new URL("https://api.example.org/users?limit=3&client=old");
  const headers = new Headers({ Accept: "application/json" });
  applyAuthorization(url, headers, auth, collectionAuth, (s) =>
    expand(s, vars),
  );
  return { url, headers };
}
test("Request auth inherits collection by default and No Auth opts out", () => {
  assert.equal(
    prepare(undefined, bearer).headers.get("authorization"),
    "Bearer example",
  );
  assert.equal(
    prepare({ type: "inherit" }, bearer).headers.get("authorization"),
    "Bearer example",
  );
  assert.equal(hasAuthorization(undefined, bearer), true);
  const none = { type: "none" };
  assert.equal(hasAuthorization(none, bearer), false);
  assert.equal(prepare(none, bearer).headers.has("Authorization"), false);
  assert.equal(prepare().headers.get("Accept"), "application/json");
});
test("Basic uses UTF-8, preserves password colons and rejects ambiguous usernames", () => {
  const basic = {
    type: "basic",
    username: "{{username}}",
    password: "{{password}}",
  };
  assert.equal(
    prepare(basic, bearer).headers.get("authorization"),
    "Basic " + Buffer.from("Māyā:admin:test").toString("base64"),
  );
  assert.throws(() => prepare({ ...basic, username: "a:b" }), /colon/);
});
test("API keys resolve name and value and replace duplicate query keys", () => {
  const auth = { type: "apiKey", name: "{{name}}", value: "{{key}}" };
  assert.equal(prepare(auth).headers.get("x-client-key"), vars.key);
  const { url, headers } = prepare({
    ...auth,
    location: "query",
    name: "client",
  });
  assert.deepEqual(url.searchParams.getAll("client"), [vars.key]);
  assert.equal(url.searchParams.get("limit"), "3");
  assert.equal(headers.has("x-client-key"), false);
  assert.throws(() => prepare({ ...auth, name: "Cookie" }), /browser/);
});
test("Custom and legacy authorization work without disclosing invalid values in errors", () => {
  const custom = { type: "custom", value: "Token {{token}}" };
  for (const auth of [custom, custom.value])
    assert.equal(prepare(auth).headers.get("authorization"), "Token example");
  assert.throws(
    () => prepare({ ...custom, value: "private\r\ninvalid" }),
    (e) => !e.message.includes("private"),
  );
  assert.throws(() => prepare({ type: "bearer" }), /bearer token/);
  assert.throws(
    () => prepare({ type: "bearer", token: "{{missing}}" }),
    /Missing variable/,
  );
});

test("Digest retries a challenge once, preserves query and uses only supported schemes", async () => {
  const auth = { type: "digest", username: "local", password: "{{password}}" };
  const { url, headers } = prepare(auth);
  const attempts = [];
  await authorizedFetch(
    url.href,
    { method: "POST", body: "sample", headers },
    async (u, o) => {
      assert.equal(u, url.href);
      assert.equal(o.body, "sample");
      assert.equal(o.redirect, "error");
      attempts.push(o.headers.get("Authorization"));
      return new Response(null, {
        status: 401,
        headers: {
          "WWW-Authenticate":
            'Digest realm="Local service", nonce="example", algorithm=SHA-256, qop="auth,auth-int"',
        },
      });
    },
  );
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], null);
  assert.match(attempts[1], /^Digest username="local",realm="Local service"/);
  assert.match(attempts[1], /uri="\/users\?limit=3&client=old"/);
  assert.match(attempts[1], /algorithm=SHA-256,response="[0-9a-f]{64}"/);
  assert.ok(!attempts[1].includes(vars.password));
  let tries = 0;
  await assert.rejects(
    authorizedFetch(url.href, { headers }, () => {
      tries++;
      return new Response(null, {
        status: 401,
        headers: {
          "WWW-Authenticate":
            'Digest realm="local", nonce="example", qop="auth-int"',
        },
      });
    }),
    /Unsupported Digest/,
  );
  assert.equal(tries, 1);
});
test("AWS Signature signs the actual serialized body and adds session credentials only at send time", async () => {
  const auth = {
    type: "awsv4",
    accessKey: "DEMO",
    secretKey: "{{password}}",
    region: "us-east-1",
    service: "execute-api",
    sessionToken: "temporary",
  };
  const { url, headers } = prepare(undefined, auth);
  assert.equal(headers.get("Authorization"), null);
  const form = new FormData();
  form.set("test", "sample body");
  const result = await authorizedFetch(
    url.href,
    { method: "POST", headers, body: form },
    (u, o) => o,
  );
  const value = result.headers.get("Authorization");
  assert.match(
    value,
    /^AWS4-HMAC-SHA256 Credential=DEMO\/\d{8}\/us-east-1\/execute-api\/aws4_request/,
  );
  assert.match(value, /Signature=[0-9a-f]{64}$/);
  assert.ok(!value.includes(vars.password));
  assert.equal(result.headers.get("X-Amz-Security-Token"), "temporary");
  assert.equal(result.redirect, "error");
  const boundary = result.headers.get("Content-Type").split("boundary=")[1];
  const body = new TextDecoder().decode(result.body);
  assert.ok(boundary && body.includes(boundary));
  assert.match(body, /sample body/);
  assert.throws(
    () =>
      applyAuthorization(new URL("http://demo.example"), new Headers(), auth),
    /HTTPS/,
  );
});
test("Extended Postman auth round trips keep only references and mark stripped fields", () => {
  for (const auth of [
    {
      type: "awsv4",
      accessKey: "{{login}}",
      secretKey: "private-value",
      region: "us-east-1",
      service: "s3",
      sessionToken: "{{token}}",
    },
    {
      type: "ntlm",
      username: "{{login}}",
      password: "private-value",
      domain: "{{domain}}",
    },
    { type: "digest", username: "{{login}}", password: "private-value" },
    { type: "oauth2", accessToken: "private-value" },
    { type: "oauth2", accessToken: "{{token}}" },
  ]) {
    const file = writePolicy({ auth });
    assert.ok(!JSON.stringify(file).includes("private-value"));
    const roundTrip = readPolicy(file).auth;
    assert.deepEqual(roundTrip, portableAuth(auth));
    if (roundTrip.required)
      assert.throws(() => prepare(roundTrip), /session credentials/);
  }
});
test("NTLMv2 uses only an explicitly paired origin and sends one mutation on the same connection", async (t) => {
  const seen = [];
  const echo = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    seen.push({
      socket: req.socket,
      method: req.method,
      body: Buffer.concat(chunks).toString(),
      authorization: req.headers.authorization,
    });
    if (req.method === "HEAD") {
      // Synthetic server challenge used only to exercise the local client.
      const sample = Buffer.alloc(52);
      sample.write("NTLMSSP\0");
      sample.writeUInt32LE(2, 8);
      sample.writeUInt32LE(0x00880001, 20);
      sample.write("testdata", 24);
      sample.writeUInt16LE(4, 40);
      sample.writeUInt16LE(4, 42);
      sample.writeUInt32LE(48, 44);
      res.writeHead(401, {
        "Content-Length": 0,
        "WWW-Authenticate": "NTLM " + sample.toString("base64"),
      });
      res.end();
    } else res.end("ok");
  });
  await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    echo.closeAllConnections();
    echo.close();
  });
  const target = "http://127.0.0.1:" + echo.address().port;
  const { code, server, port, targets } = await startAgent([target], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const native = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, init) =>
    native(url, {
      ...init,
      headers: { ...init.headers, Origin: "http://127.0.0.1:4167" },
    }),
  );
  const url = new URL(target);
  const headers = new Headers();
  applyAuthorization(url, headers, {
    type: "ntlm",
    username: "sample",
    password: "test-only",
    domain: "TEST",
  });
  const opts = { method: "POST", body: "sample", headers };
  await assert.rejects(
    authorizedFetch(url.href, opts, (u, o) => agentFetch(null, u, o)),
    /Desktop Agent/,
  );
  assert.equal(seen.length, 0);
  const response = await authorizedFetch(url.href, opts, (u, o) =>
    agentFetch({ code, targets, port, ntlm: true }, u, o),
  );
  assert.equal(await response.text(), "ok");
  assert.deepEqual(
    seen.map((s) => s.method),
    ["HEAD", "POST"],
  );
  assert.equal(seen[0].socket, seen[1].socket);
  assert.equal(seen[0].body, "");
  assert.equal(seen[1].body, "sample");
  for (const entry of seen) assert.match(entry.authorization, /^NTLM /);
});
