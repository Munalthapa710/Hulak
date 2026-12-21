import test from "node:test";
import assert from "node:assert/strict";
import {
  challenge,
  randomValue,
  authorizationURL,
  callbackCode,
  exchangeCode,
  exchangeGrant,
  grantStatus,
  grantToken,
  refreshGrant,
  setGrantAuto,
  socketURL,
} from "../src/lib/advanced-auth.js";
import { applyAuthorization, authorizedFetch } from "../src/lib/authorization.js";
import { portableAuth, writePolicy } from "../src/lib/scope-policy.js";
const config = {
  authorize: "https://auth.example.org/login?audience=demo",
  token: "https://auth.example.org/token",
  client: "relay",
  scope: "users read",
};
const redirect = "https://relay.example.org/oauth-callback.html";
test("PKCE matches the RFC 7636 S256 example and uses random URL-safe values", async () => {
  assert.equal(
    await challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
  assert.match(randomValue(), /^[\w-]{43}$/);
  assert.notEqual(randomValue(), randomValue());
});
test("OAuth preserves provider parameters and rejects credentials or insecure endpoints", () => {
  const { authorize } = authorizationURL(
    config,
    redirect,
    "state",
    "challenge",
  );
  const query = new URL(authorize).searchParams;
  assert.equal(query.get("audience"), "demo");
  assert.equal(query.get("code_challenge_method"), "S256");
  assert.equal(query.get("redirect_uri"), redirect);
  assert.equal(query.get("response_type"), "code");
  for (const token of [
    "http://example.org/token",
    "https://user:pass@host/path",
    "https://host/?client_secret=example",
  ])
    assert.throws(() =>
      authorizationURL({ ...config, token }, redirect, "a", "b"),
    );
});
test("Unrelated origin and state cannot trigger token exchange", () => {
  const event = {
    origin: "https://relay.example.org",
    data: { state: "a", code: "code" },
  };
  assert.equal(callbackCode(event, "https://another.example.org", "a"), null);
  assert.equal(callbackCode(event, event.origin, "b"), null);
  assert.equal(callbackCode(event, event.origin, "a"), "code");
  assert.throws(() =>
    callbackCode(
      { ...event, data: { state: "a", error: true } },
      event.origin,
      "a",
    ),
  );
});
test("Token exchange uses form encoding and returns only the access token", async (t) => {
  const flow = authorizationURL(config, redirect, "state", "challenge");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, config.token);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.body.get("code_verifier"), "verifier");
    assert.equal(options.body.get("code"), "code");
    assert.equal(options.body.get("redirect_uri"), redirect);
    return Response.json({
      token_type: "Bearer",
      access_token: "sample",
      refresh_token: "discard",
    });
  });
  assert.equal(await exchangeCode(flow, "code", "verifier"), "sample");
});
test("WebSocket targets support variables, TLS, and local echo servers", () => {
  assert.equal(
    socketURL("{{socket}}/stream", { socket: "wss://example.org" }).href,
    "wss://example.org/stream",
  );
  assert.equal(socketURL("ws://127.0.0.1:8010").protocol, "ws:");
  for (const url of [
    "https://example.org",
    "ws://example.org",
    "wss://a:b@example.org",
    "wss://example.org/#fragment",
    "{{missing}}",
  ])
    assert.throws(() => socketURL(url, {}));
});
test("PKCE grants stay in memory, auto-refresh before send and rotate refresh tokens only at the provider", async (t) => {
  const flow = authorizationURL(config, redirect, "state", "challenge");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options]);
    if (calls.length === 1)
      return Response.json({
        access_token: "fake-access",
        expires_in: 0,
        refresh_token: "fake-refresh",
      });
    if (calls.length === 2)
      return Response.json({
        access_token: "current",
        expires_in: "3600",
        refresh_token: "rotated",
      });
    return Response.json({ access_token: "next", expires_in: "1200" });
  });
  const auth = await exchangeGrant(flow, "code", "verifier");
  const url = new URL("https://demo.example/path");
  const headers = new Headers();
  applyAuthorization(url, headers, auth);
  assert.equal(calls.length, 1);
  assert.equal(grantStatus(auth).refreshable, true);
  assert.equal(headers.has("authorization"), false);
  assert.doesNotMatch(
    JSON.stringify([auth, portableAuth(auth), writePolicy({ auth })]),
    /fake-access|fake-refresh/,
  );
  const dispatch = (u, opts) => {
    assert.equal(opts.headers.get("Authorization"), "Bearer current");
    assert.equal(opts.redirect, "error");
    return Response.json({ ok: true });
  };
  await Promise.all([
    authorizedFetch(url.href, { headers }, dispatch),
    authorizedFetch(url.href, { headers }, dispatch),
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0], config.token);
  assert.equal(calls[1][1].credentials, "omit");
  assert.equal(calls[1][1].redirect, "error");
  assert.deepEqual(Object.fromEntries(calls[1][1].body), {
    grant_type: "refresh_token",
    client_id: "relay",
    refresh_token: "fake-refresh",
  });
  await refreshGrant(auth);
  assert.equal(calls[2][1].body.get("refresh_token"), "rotated");
  assert.equal(await grantToken(auth), "next");
  assert.equal(grantStatus(structuredClone(auth)), null);
  assert.throws(
    () => applyAuthorization(url, new Headers(), portableAuth(auth)),
    /session credentials/,
  );
});
test("An expired token, failed refresh, or changed destination never sends the API request", async (t) => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++count === 1
      ? Response.json({
          access_token: "expired",
          refresh_token: "refresh",
          expires_in: 0,
        })
      : Response.json({ error: "failed" }, { status: 401 }),
  );
  const auth = await exchangeGrant(
    authorizationURL(config, redirect, "s", "c"),
    "code",
    "verifier",
    undefined,
    false,
  );
  const destination = new URL("https://api.example/");
  const headers = new Headers();
  applyAuthorization(destination, headers, auth);
  await assert.rejects(
    authorizedFetch(destination.href, { headers }, assert.fail),
    /expired/,
  );
  assert.equal(count, 1);
  setGrantAuto(auth, true);
  await assert.rejects(
    authorizedFetch("https://different.example/", { headers }, assert.fail),
    /Destination changed/,
  );
  assert.equal(count, 1);
  await assert.rejects(
    authorizedFetch(destination.href, { headers }, assert.fail),
    /401/,
  );
  assert.equal(count, 2);
});
