import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import * as oidc from "openid-client";
import { registeredOrigin as defaultOrigin, siteOrigin } from "./site.js";
import {
  accountPath,
  check,
  hash,
  normalize,
  read,
  token,
  write,
} from "./storage.js";

const cookieName = "__Host-relay-oidc";
export function settings(env = process.env) {
  const {
    RELAY_OIDC_ISSUER: issuer,
    RELAY_OIDC_CLIENT_ID: clientId,
    RELAY_OIDC_CLIENT_SECRET: secret,
    RELAY_OIDC_ORIGIN: origin = defaultOrigin,
    RELAY_OIDC_DOMAIN: domain = "",
  } = env;
  if (!issuer || !clientId || !secret) return null;
  try {
    const url = new URL(issuer);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      new URL(origin).origin !== origin ||
      !origin.startsWith("https://")
    )
      return null;
    return {
      issuer,
      clientId,
      secret,
      origin,
      redirect: origin + "/api/sso",
      domain: domain.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

// The registered callback is on the Vercel alias, which redirects the query
// to the canonical site. Keep the exact registered URL for both OAuth steps.
export function siteSettings(host) {
  const c = settings();
  if (!c) return null;
  if (host === new URL(c.origin).host) return c;
  if (c.origin === defaultOrigin && host === new URL(siteOrigin).host)
    return { ...c, origin: siteOrigin };
  return null;
}

async function provider(config) {
  const client = await oidc.discovery(
    new URL(config.issuer),
    config.clientId,
    config.secret,
    undefined,
    { timeout: 8, execute: [oidc.enableNonRepudiationChecks] },
  );
  const meta = client.serverMetadata();
  check(
    meta.issuer === config.issuer &&
      [meta.authorization_endpoint, meta.token_endpoint, meta.jwks_uri].every(
        (endpoint) => endpoint && new URL(endpoint).protocol === "https:",
      ),
    503,
    "Invalid sign-in provider metadata.",
  );
  return client;
}
const keyFor = (c) =>
  createHash("sha256")
    .update("Relay OIDC transaction v1\0" + c.secret)
    .digest();
const audience = (c) =>
  JSON.stringify([c.issuer, c.clientId, c.redirect, c.origin]);
export const txCookie = (value, age = 600) =>
  cookieName +
  "=" +
  value +
  "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
  age;

export async function start(c, user) {
  const client = await provider(c);
  const verifier = oidc.randomPKCECodeVerifier(),
    state = oidc.randomState(),
    nonce = oidc.randomNonce();
  const url = oidc.buildAuthorizationUrl(client, {
    response_type: "code",
    redirect_uri: c.redirect,
    scope: "openid email",
    state,
    nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    ...(c.issuer === "https://accounts.google.com"
      ? {
          prompt: "select_account",
          ...(user ? { login_hint: user.data.email } : {}),
        }
      : user
        ? { prompt: "login", login_hint: user.data.email }
        : {}),
  });
  const encrypted = await new EncryptJWT({
    verifier,
    state,
    nonce,
    session: user?.sid ?? null,
  })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setAudience(audience(c))
    .setExpirationTime("10m")
    .encrypt(keyFor(c));
  return { cookie: txCookie(encrypted), url: url.href };
}

export async function identify(c, req, user) {
  const cookie = req.headers.cookie
    ?.split(/;\s*/)
    .find((k) => k.startsWith(cookieName + "="));
  check(cookie, 400, "SSO expired.");
  const { payload: tx } = await jwtDecrypt(
    cookie.slice(cookieName.length + 1),
    keyFor(c),
    {
      audience: audience(c),
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
      maxTokenAge: "10m",
    },
  );
  check(tx.session === (user?.sid ?? null), 403, "Account changed.");
  const redirect = new URL(c.redirect);
  redirect.search = new URL(req.url, c.origin).search;
  check(
    redirect.searchParams.get("state") === tx.state,
    403,
    "Invalid sign-in state.",
  );
  const client = await provider(c);
  const result = await oidc.authorizationCodeGrant(client, redirect, {
    pkceCodeVerifier: tx.verifier,
    expectedState: tx.state,
    expectedNonce: tx.nonce,
    idTokenExpected: true,
  });
  const claims = result.claims();
  check(
    claims?.email_verified === true &&
      typeof claims.email === "string" &&
      typeof claims.sub === "string" &&
      claims.sub.length > 0 &&
      claims.sub.length <= 255,
    403,
    "Verified email required.",
  );
  const email = normalize(claims.email);
  check(
    !c.domain || email.split("@")[1] === c.domain,
    403,
    "Account domain not allowed.",
  );
  return { email, identity: hash(JSON.stringify([claims.iss, claims.sub])) };
}

export async function bindAccount({ email, identity }, user) {
  const path = accountPath(email);
  check(!user || user.path === path, 403, "Email mismatch.");
  const account = user || (await read(path));
  if (account?.data.oidc)
    check(account.data.oidc === identity, 403, "Different provider identity.");
  else if (account && !user) return null; // Existing password accounts require explicit authenticated linking.
  const key = "oidc/" + identity + ".json";
  const binding = await read(key);
  if (binding)
    check(binding.data.account === hash(email), 403, "Provider email changed.");
  else await write(key, { account: hash(email) });
  const data = account?.data || { email, teams: {}, sessions: {} };
  data.oidc = identity;
  const value = token();
  if (user) delete data.sessions[user.sid];
  data.sessions = Object.fromEntries(
    Object.entries(data.sessions)
      .filter(([, exp]) => exp > Date.now())
      .slice(-7),
  );
  data.sessions[hash(value)] = Date.now() + 604800000;
  await write(path, data, account?.etag);
  return (
    "__Host-relay=" +
    hash(email) +
    "." +
    value +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800"
  );
}
