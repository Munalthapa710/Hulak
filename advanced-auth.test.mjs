import test from "node:test";
import assert from "node:assert/strict";
import {
  challenge,
  randomValue,
  authorizationURL,
  callbackCode,
  exchangeCode,
  socketURL,
} from "./advanced-auth.js";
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
