// The caller owns these settings in React state. Never attach them to a saved request.
export const authTypes = {
  inherit: "Inherit from parent",
  none: "No Auth",
  bearer: "Bearer Token",
  basic: "Basic Auth",
  apiKey: "API Key",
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
