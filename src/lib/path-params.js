// Read the template before expanding variables, even when {{baseurl}} isn't
// a parseable origin yet. Only whole path segments are placeholders.
const placeholder = /\/:([A-Za-z_][\w.-]*)(?=\/|$)/g;
function parts(url) {
  const [, protocol, authority, path, query, hash] =
    /^(?:(https?):\/\/)?([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#(.*))?/i.exec(url);
  return { protocol, authority, path, query, hash };
}

export function pathParamsFor({ url, pathParams }) {
  const keys = new Set(
    Array.from(parts(url).path.matchAll(placeholder), (m) => m[1]),
  );
  const saved = new Map();
  if (Array.isArray(pathParams)) {
    for (const row of pathParams) {
      if (row && keys.has(row.key)) saved.set(row.key, row);
    }
  }
  return Array.from(keys, (key) => {
    const row = saved.get(key);
    return {
      key,
      value: typeof row?.value === "string" ? row.value : "",
      description: typeof row?.description === "string" ? row.description : "",
    };
  });
}

export function applyPathParams(url, request, expand) {
  const values = new Map();
  for (const { key, value } of pathParamsFor(request)) {
    const text = expand(value);
    if (!text)
      throw Error("Set a value for path parameter :" + key + " in Params.");
    // URL normalizes these as directory navigation, even if percent encoded.
    if (text === "." || text === "..")
      throw Error("Path parameter :" + key + " cannot be . or ..");
    values.set(key, encodeURIComponent(text));
  }
  if (values.size)
    url.pathname = url.pathname.replace(placeholder, (match, key) =>
      values.has(key) ? "/" + values.get(key) : match,
    );
}

// Code samples never resolve private variables. Encode only the literal parts.
export function pathTemplate(request, safeValue) {
  const rows = pathParamsFor(request);
  if (!rows.length) return request.url;
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  const { path } = parts(request.url);
  const start = request.url.split(/[?#]/, 1)[0].length - path.length;
  const filled = path.replace(placeholder, (match, key) => {
    const text = safeValue(key, values.get(key));
    if (!text || text === "." || text === "..") return match;
    return (
      "/" +
      text
        .split(/(\{\{[^{}]+\}\})/g)
        .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
        .join("")
    );
  });
  return (
    request.url.slice(0, start) +
    filled +
    request.url.slice(start + path.length)
  );
}

// Preserve valid percent escapes and keep references editable until send.
export function queryComponent(value) {
  return String(value)
    .split(/(%[\da-f]{2}|\{\{[^{}]+\}\})/gi)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join("");
}

export function expandRequestUrl(request, expand) {
  const { url, structuredQuery } = request;
  const start = url.search(/[?#]/);
  if (!structuredQuery || url[start] !== "?") return expand(url);
  const hash = url.indexOf("#", start);
  const end = hash < 0 ? url.length : hash;
  const query = url
    .slice(start, end)
    .replace(/\{\{[^{}]+\}\}/g, (ref) => queryComponent(expand(ref)));
  return expand(url.slice(0, start)) + query + expand(url.slice(end));
}

// Postman v2.1 permits a structured URL without a raw string.
export function postmanTemplate(url) {
  if (typeof url === "string") return url;
  if (typeof url?.raw === "string") return url.raw;
  if (!url?.host) return "";
  let raw = url.protocol ? url.protocol + "://" : "";
  raw += Array.isArray(url.host) ? url.host.join(".") : url.host;
  if (url.port) raw += ":" + url.port;
  if (Array.isArray(url.path) && url.path.length)
    raw += "/" + url.path.map((p) => p?.value ?? p).join("/");
  else if (typeof url.path === "string" && url.path)
    raw += "/" + url.path.replace(/^\//, "");
  if (Array.isArray(url.query)) {
    const query = url.query
      .filter((p) => p && !p.disabled)
      .map(
        ({ key, value }) =>
          queryComponent(key ?? "") +
          (value == null ? "" : "=" + queryComponent(value)),
      )
      .join("&");
    if (query) raw += "?" + query;
  }
  return raw + (url.hash ? "#" + url.hash : "");
}

// Postman reads structured URL fields when a collection supplies url.variable.
export function postmanUrl(raw, variable, structuredQuery = false) {
  if (!variable.length && !structuredQuery) return raw;
  const { protocol, authority, path, query, hash } = parts(raw);
  const [, host, port] = /^(.*?)(?::(\d+|\{\{[^{}]+\}\}))?$/.exec(authority);
  return {
    // A raw field takes precedence on import and opts into literal interpolation.
    ...(structuredQuery ? {} : { raw }),
    protocol,
    host,
    port,
    path: path ? path.slice(1).split("/") : [],
    query:
      query?.split("&").map((pair) => {
        if (structuredQuery) pair = pair.replaceAll("+", "%20");
        const i = pair.indexOf("=");
        return i < 0
          ? { key: pair, value: null }
          : { key: pair.slice(0, i), value: pair.slice(i + 1) };
      }) ?? (structuredQuery ? [] : undefined),
    hash,
    variable,
  };
}
