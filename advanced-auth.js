import { expand } from "./variables.js";

const encoder = new TextEncoder();
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function randomValue() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}
export async function challenge(verifier) {
  return base64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(verifier)),
    ),
  );
}
function endpoint(raw, protocol, local) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw Error("Enter a complete endpoint URL.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== protocol && !(loopback && url.protocol === local))
    throw Error("Use " + protocol + "// or a local loopback endpoint.");
  if (url.username || url.password || url.hash)
    throw Error("Remove embedded credentials and fragments from the URL.");
  return url;
}
export function socketURL(raw, vars) {
  return endpoint(expand(raw.trim(), vars || {}), "wss:", "ws:");
}
export function authorizationURL(config, redirect, state, codeChallenge) {
  const authorize = endpoint(config.authorize, "https:", "http:");
  const token = endpoint(config.token, "https:", "http:");
  const client = config.client.trim();
  if (!client) throw Error("Enter a public client ID.");
  for (const url of [authorize, token]) {
    if (
      ["client_secret", "access_token", "code_verifier", "refresh_token"].some(
        (k) => url.searchParams.has(k),
      )
    )
      throw Error("Do not put credentials in OAuth endpoints.");
  }
  const params = {
    client_id: client,
    response_type: "code",
    redirect_uri: redirect,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    response_mode: "query",
  };
  if (config.scope?.trim()) params.scope = config.scope.trim();
  for (const [key, value] of Object.entries(params))
    authorize.searchParams.set(key, value);
  return { authorize: authorize.href, token: token.href, client, redirect };
}
export function callbackCode(event, origin, state) {
  if (event.origin !== origin || event.data?.state !== state || !state)
    return null;
  if (event.data.error)
    throw Error("Authorization was declined or failed at the provider.");
  if (typeof event.data.code !== "string" || !event.data.code)
    throw Error("No authorization code was returned.");
  return event.data.code;
}
async function exchange(flow, code, verifier, signal) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: flow.client,
    code,
    redirect_uri: flow.redirect,
    code_verifier: verifier,
  });
  return requestToken(flow.token, body, signal);
}

async function requestToken(url, body, signal) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      body,
      signal,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: { Accept: "application/json" },
    });
  } catch {
    signal?.throwIfAborted();
    throw Error(
      "Token endpoint unreachable. Check HTTPS and browser CORS settings.",
    );
  }
  if (!response.ok)
    throw Error(
      "Token exchange failed (HTTP " +
        response.status +
        "). Check your client and redirect URI.",
    );
  const data = await response.json().catch(() => null);
  if (
    typeof data?.access_token !== "string" ||
    !data.access_token.trim() ||
    /[\r\n]/.test(data.access_token)
  )
    throw Error("The provider did not return a valid access token.");
  if (data.token_type && !/^bearer$/i.test(data.token_type))
    throw Error("Only Bearer access tokens are supported.");
  return data;
}

export async function exchangeCode(flow, code, verifier, signal) {
  return (await exchange(flow, code, verifier, signal)).access_token;
}

// A grant is owned by one request's in-memory policy. Copies, exports and
// reloads receive only the policy, never a handle that can recover the grant.
const grants = new WeakMap();
function acceptTokens(grant, data) {
  const seconds = Number(data.expires_in);
  const lifetime =
    Number.isFinite(seconds) &&
    seconds >= 0 &&
    data.expires_in != null &&
    data.expires_in !== ""
      ? Math.min(seconds, 315360000) * 1000
      : null;
  grant.expires = lifetime === null ? null : Date.now() + lifetime;
  grant.renewAt =
    lifetime === null ? null : grant.expires - Math.min(30000, lifetime / 10);
  grant.token = data.access_token;
  if (typeof data.refresh_token === "string" && data.refresh_token.trim())
    grant.refresh = data.refresh_token;
}

export async function exchangeGrant(flow, code, verifier, signal, auto = true) {
  const data = await exchange(flow, code, verifier, signal);
  const auth = { type: "oauth2" };
  const grant = { client: flow.client, endpoint: flow.token, auto };
  acceptTokens(grant, data);
  grants.set(auth, grant);
  return auth;
}

export function grantStatus(auth) {
  const grant = grants.get(auth);
  if (!grant) return null;
  return {
    expires: grant.expires,
    auto: grant.auto,
    refreshable: Boolean(grant.refresh),
  };
}
export function setGrantAuto(auth, auto) {
  const grant = grants.get(auth);
  if (grant) grant.auto = auto;
}
export async function refreshGrant(auth, signal) {
  const grant = grants.get(auth);
  if (!grant?.refresh) throw Error("Authorize again to get a new token.");
  signal?.throwIfAborted();
  // Deduplicate refreshes. A rotating token may only be used once.
  if (!grant.pending) {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: grant.client,
      refresh_token: grant.refresh,
    });
    grant.pending = requestToken(grant.endpoint, body, signal)
      .then((data) => acceptTokens(grant, data))
      .finally(() => {
        delete grant.pending;
      });
  }
  await grant.pending;
  signal?.throwIfAborted();
}
export async function grantToken(auth, signal) {
  const grant = grants.get(auth);
  if (!grant) throw Error("Authorize this request with OAuth 2.0.");
  if (grant.pending) await grant.pending;
  else if (
    grant.auto &&
    grant.refresh &&
    grant.renewAt !== null &&
    Date.now() >= grant.renewAt
  )
    await refreshGrant(auth, signal);
  if (grant.expires !== null && Date.now() >= grant.expires)
    throw Error(
      "Your access token has expired. Refresh it or authorize again.",
    );
  signal?.throwIfAborted();
  return grant.token;
}
