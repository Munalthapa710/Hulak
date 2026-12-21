import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import { auth } from "./fake.test.mjs";
const { default: sso } = await import("../api/sso.js");
const origin = "https://relay-api-lab-7c26.vercel.app",
  issuer = "https://identity.example.org";
const { privateKey, publicKey } = await generateKeyPair("RS256");
const key = {
  ...(await exportJWK(publicKey)),
  kid: "primary",
  use: "sig",
  alg: "RS256",
};
let claims = {},
  params,
  signer = privateKey;
function browser(site = origin) {
  const cookies = new Map();
  async function call(fn, method, body, url = "/api/sso", host = site) {
    const headers = {};
    const res = {
      code: 200,
      setHeader(name, value) {
        headers[name] = value;
      },
      json(data) {
        this.data = data;
      },
      status(code) {
        this.code = code;
        return this;
      },
      end() {},
    };
    const cookie = Array.from(cookies, ([key, v]) => key + "=" + v).join("; ");
    await fn(
      {
        method,
        body,
        url,
        headers: {
          origin: host,
          host: new URL(host).host,
          cookie,
          "content-type": "application/json",
        },
      },
      res,
    );
    for (const entry of [headers["Set-Cookie"] || []].flat()) {
      assert.match(entry, /HttpOnly; Secure; SameSite=Lax/);
      const [name, value] = entry.split(";")[0].split("=");
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    return { data: res.data, status: res.code, location: headers.Location };
  }
  async function start(action = "login") {
    const res = await call(sso, "POST", { action });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    params = new URL(res.data.url).searchParams;
    assert.equal(params.get("code_challenge_method"), "S256");
    assert.equal(params.get("redirect_uri"), origin + "/api/sso");
    assert.ok(params.get("nonce") && params.get("state"));
    return params.get("state");
  }
  async function finish(state = params.get("state")) {
    const res = await call(
      sso,
      "GET",
      null,
      "/api/sso?code=abc&state=" + state,
    );
    assert.equal(res.status, 303);
    return res.location;
  }
  return { call, start, finish };
}

test("OIDC authorization code, verified identity, session binding and password linking", async (t) => {
  delete process.env.RELAY_OIDC_ISSUER;
  delete process.env.RELAY_OIDC_ORIGIN;
  const acct = browser();
  assert.equal((await acct.call(sso, "POST", { action: "login" })).status, 503);
  Object.assign(process.env, {
    RELAY_OIDC_ISSUER: issuer,
    RELAY_OIDC_CLIENT_ID: "relay",
    RELAY_OIDC_CLIENT_SECRET: "fixture-confidential-client",
    RELAY_OIDC_DOMAIN: "example.org",
  });
  const base = {
    email: "relay-sso@example.org",
    email_verified: true,
    sub: "sso-123",
  };
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const path = new URL(url).href;
    if (path === issuer + "/.well-known/openid-configuration")
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/keys",
        id_token_signing_alg_values_supported: ["RS256"],
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        code_challenge_methods_supported: ["S256"],
      });
    if (path === issuer + "/keys") return Response.json({ keys: [key] });
    assert.equal(path, issuer + "/token");
    const grant = new URLSearchParams(opts.body);
    assert.equal(grant.get("redirect_uri"), origin + "/api/sso");
    assert.equal(grant.get("code"), "abc");
    assert.equal(
      createHash("sha256")
        .update(grant.get("code_verifier"))
        .digest("base64url"),
      params.get("code_challenge"),
    );
    const id_token = await new SignJWT({
      ...base,
      nonce: params.get("nonce"),
      ...claims,
    })
      .setIssuedAt()
      .setExpirationTime("5m")
      .setIssuer(issuer)
      .setAudience("relay")
      .setProtectedHeader({ alg: "RS256", kid: "primary" })
      .sign(signer);
    return Response.json({
      token_type: "Bearer",
      access_token: "fixture",
      id_token,
    });
  });
  assert.equal((await acct.call(auth, "GET")).data.sso, true);
  assert.equal(
    (
      await acct.call(
        sso,
        "POST",
        { action: "login" },
        undefined,
        "https://untrusted.example",
      )
    ).status,
    503,
  );
  await acct.start();
  assert.equal(await acct.finish("wrong-state"), "/?sso=failed");
  for (const item of [
    { email_verified: false },
    { email: "x@other.example" },
    { nonce: "incorrect" },
  ]) {
    claims = item;
    await acct.start();
    assert.equal(await acct.finish(), "/?sso=failed");
  }
  claims = {};
  signer = (await generateKeyPair("RS256")).privateKey;
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=failed");
  signer = privateKey;
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=success");
  assert.equal(await acct.finish(), "/?sso=failed");
  assert.equal((await acct.call(auth, "GET")).data.user.email, base.email);
  await acct.call(auth, "POST", { action: "logout" });
  const password = "synthetic-fixture-password";
  assert.equal(
    (
      await acct.call(auth, "POST", {
        action: "login",
        email: base.email,
        password,
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await acct.call(auth, "POST", {
        action: "register",
        email: base.email,
        password,
      })
    ).status,
    409,
  );
  claims = { sub: "other-subject" };
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=failed");
  claims = { email: "other@example.org" };
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=failed");
  const email = "local@example.org";
  claims = { email, sub: "local-identity" };
  const local = browser();
  await local.call(auth, "POST", { action: "register", email, password });
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=link");
  assert.equal((await acct.call(auth, "GET")).data.user, null);
  await local.start("link");
  await local.call(auth, "POST", { action: "logout" });
  assert.equal(await local.finish(), "/?sso=failed");
  await local.call(auth, "POST", { action: "login", email, password });
  await local.start("link");
  assert.equal(await local.finish(), "/?sso=linked");
  await acct.start();
  assert.equal(await acct.finish(), "/?sso=success");
  assert.equal((await acct.call(auth, "GET")).data.user.ssoLinked, true);
  const custom = browser("https://hulak.munalthapa710.com.np");
  assert.equal((await custom.call(auth, "GET")).data.sso, true);
  await custom.start();
  assert.equal(await custom.finish(), "/?sso=success");
  assert.equal((await custom.call(auth, "GET")).data.user.ssoLinked, true);
});

test("Google login offers the account selector and only identity scopes on the configured host", async (t) => {
  const google = "https://accounts.google.com";
  process.env.RELAY_OIDC_ISSUER = google;
  process.env.RELAY_OIDC_CLIENT_ID = "fixture.apps.googleusercontent.com";
  process.env.RELAY_OIDC_CLIENT_SECRET = "local-fake-secret";
  delete process.env.RELAY_OIDC_DOMAIN;
  delete process.env.RELAY_OIDC_ORIGIN;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), google + "/.well-known/openid-configuration");
    return Response.json({
      issuer: google,
      authorization_endpoint: google + "/o/oauth2/v2/auth",
      token_endpoint: "https://oauth2.googleapis.com/token",
      jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
    });
  });
  const client = browser();
  assert.equal((await client.call(auth, "GET")).data.google, true);
  await client.start();
  assert.equal(params.get("prompt"), "select_account");
  assert.equal(params.get("scope"), "openid email");
  assert.equal(params.has("client_secret"), false);
  const custom = browser("https://hulak.munalthapa710.com.np");
  assert.equal((await custom.call(auth, "GET")).data.google, true);
  await custom.start();
  assert.equal(params.get("redirect_uri"), origin + "/api/sso");
  assert.equal(
    (await browser("https://untrusted.example").call(auth, "GET")).data.google,
    false,
  );
});
