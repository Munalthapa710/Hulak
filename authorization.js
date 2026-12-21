import { grantStatus, grantToken, randomValue } from "./advanced-auth.js";

// The caller owns these settings in React state. Never attach them to a saved request.
export const authTypes = {
  inherit: "Inherit from parent",
  none: "No Auth",
  bearer: "Bearer Token",
  basic: "Basic Auth",
  apiKey: "API Key",
  oauth2: "OAuth 2.0",
  digest: "Digest Auth",
  awsv4: "AWS Signature",
  ntlm: "NTLM Authentication",
  custom: "Custom Authorization",
};

function effectiveAuth(auth, collectionAuth) {
  const selected = !auth || auth.type === "inherit" ? collectionAuth : auth;
  if (typeof selected === "string") return { type: "custom", value: selected };
  return selected || { type: "none" };
}

export function hasAuthorization(auth, collectionAuth) {
  return effectiveAuth(auth, collectionAuth).type !== "none";
}

function setHeader(headers, key, value) {
  try {
    headers.set(key, value);
  } catch {
    // Native Headers errors can include the attempted value.
    throw Error("Check the authorization header name and value.");
  }
}

function basicValue(username, password) {
  if (username.includes(":"))
    throw Error("A Basic Auth username cannot contain a colon.");
  const bytes = new TextEncoder().encode(username + ":" + password);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "Basic " + btoa(binary);
}

export function applyAuthorization(
  url,
  headers,
  auth,
  collectionAuth,
  expand = (s) => s,
) {
  pending.delete(headers);
  const config = effectiveAuth(auth, collectionAuth);
  if (config.required?.some((k) => !config[k]))
    throw Error(
      "Re-enter the missing session credentials in Auth before sending.",
    );
  function field(key, label) {
    const value = expand(config[key] || "");
    if (!value.trim()) throw Error("Enter " + label + " in Auth.");
    return value;
  }
  switch (config.type) {
    case "none":
      return;
    case "oauth2":
    case "digest":
    case "awsv4":
    case "ntlm": {
      if (
        url.protocol !== "https:" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )
        throw Error(
          "Use HTTPS or a loopback endpoint for this authorization type.",
        );
      const plan = { type: config.type, url: url.href };
      if (config.type === "oauth2") {
        if (grantStatus(config)) plan.auth = config;
        else plan.bearer = field("accessToken", "an OAuth 2.0 token").trim();
      } else if (config.type === "awsv4") {
        plan.signing = {
          accessKeyId: field("accessKey", "an access key").trim(),
          secretAccessKey: field("secretKey", "a secret key"),
          region: field("region", "an AWS region").trim(),
          service: field("service", "a service name").trim(),
          sessionToken: expand(config.sessionToken || "").trim(),
        };
        if (
          ![plan.signing.region, plan.signing.service].every((value) =>
            /^[\w.-]+$/.test(value),
          )
        )
          throw Error("Check the AWS region and service name.");
      } else {
        plan.login = {
          username: field("username", "a username"),
          password: expand(config.password || ""),
        };
        if (config.type === "ntlm") {
          plan.login.domain = expand(config.domain || "");
          plan.login.workstation = expand(config.workstation || "");
          if (!plan.login.password) throw Error("Enter a password in Auth.");
        } else if (/["\\:\r\n]/.test(plan.login.username))
          throw Error("Check your Digest username.");
      }
      headers.delete("Authorization");
      pending.set(headers, plan);
      return;
    }
    case "basic":
      return setHeader(
        headers,
        "Authorization",
        basicValue(
          field("username", "a username"),
          expand(config.password || ""),
        ),
      );
    case "bearer":
      return setHeader(
        headers,
        "Authorization",
        "Bearer " + field("token", "a bearer token").trim(),
      );
    case "custom":
      return setHeader(
        headers,
        "Authorization",
        field("value", "an Authorization value"),
      );
    case "apiKey": {
      const name = field("name", "an API key name").trim();
      const value = field("value", "an API key value");
      if (config.location === "query") {
        url.searchParams.set(name, value);
        return;
      }
      if (
        /^(?:accept-charset|accept-encoding|access-control-request-.*|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|permissions-policy|proxy-.*|referer|sec-.*|te|trailer|transfer-encoding|upgrade|via)$/i.test(
          name,
        )
      ) {
        throw Error(
          "The browser controls that header. Choose a different API key name.",
        );
      }
      return setHeader(headers, name, value);
    }
    default:
      throw Error("Choose a supported authorization type.");
  }
}

// Resolve variables (including Vault) during build, then authorize only after
// confirmation, with the exact body and destination that will be sent.
const pending = new WeakMap();
export async function authorizedFetch(url, opts, dispatch) {
  const plan = pending.get(opts.headers);
  if (!plan) return dispatch(url, opts);
  if (plan.url !== String(url))
    throw Error("Destination changed during authorization.");
  opts.signal?.throwIfAborted();
  const headers = new Headers(opts.headers);
  const safe = { ...opts, headers, redirect: "error" };
  if (plan.type === "oauth2") {
    const token = plan.bearer || (await grantToken(plan.auth, opts.signal));
    setHeader(headers, "Authorization", "Bearer " + token);
  } else if (plan.type === "ntlm") {
    safe.ntlm = plan.login;
  } else if (plan.type === "awsv4") {
    const { AwsV4Signer } = await import("aws4fetch");
    try {
      // Serialize once, including a single multipart boundary for both signing and send.
      const request = new Request(url, safe);
      const body = request.body ? await request.arrayBuffer() : undefined;
      const signer = new AwsV4Signer({
        url,
        method: request.method,
        headers: request.headers,
        body,
        ...plan.signing,
      });
      safe.headers = (await signer.sign()).headers;
      safe.body = body;
    } catch {
      throw Error(
        "Could not sign the request. Check the AWS settings and payload.",
      );
    }
  } else if (plan.type === "digest") {
    const response = await dispatch(url, safe);
    if (response.status !== 401) return response;
    const challenge = response.headers.get("www-authenticate");
    if (!challenge || !/^Digest\s/i.test(challenge)) return response;
    await response.body?.cancel().catch(() => {});
    const { default: DigestClient } = await import("digest-fetch");
    const algorithmName = DigestClient.parse(challenge, "algorithm") || "MD5";
    const algorithm = [
      "SHA-256",
      "SHA-256-sess",
      "SHA-512-256",
      "SHA-512-256-sess",
      "MD5",
      "MD5-sess",
    ].find((name) => name.toLowerCase() === algorithmName.toLowerCase());
    const qop = DigestClient.parse(challenge, "qop");
    if (
      !algorithm ||
      (qop !== null && !qop.split(",").includes("auth")) ||
      !DigestClient.parse(challenge, "nonce") ||
      DigestClient.parse(challenge, "realm") === null
    )
      throw Error(
        "Unsupported Digest challenge. Use a server supporting qop=auth.",
      );
    const target = new URL(url);
    target.hash = "";
    try {
      const client = new DigestClient(
        plan.login.username,
        plan.login.password,
        { algorithm },
      );
      client.makeNonce = randomValue;
      client.parseAuth(challenge);
      // digest-fetch sets two representations. Pass it a fresh object and use
      // only the generated header, preserving all existing request options.
      const result = client.addAuth(target.href, {
        method: opts.method,
        headers: {},
      });
      setHeader(headers, "Authorization", result.headers.Authorization);
    } catch {
      throw Error("Could not answer the Digest challenge.");
    }
  }
  opts.signal?.throwIfAborted();
  return dispatch(url, safe);
}
