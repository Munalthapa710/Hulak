import { pathParamsFor, queryComponent } from "./path-params.js";
import { protectedKey } from "./variables.js";

// Use the same escaping as the structured URL builder before decoding cells.
function cell(text) {
  return new URLSearchParams("v=" + queryComponent(text ?? "")).get("v");
}
export function importQuery(query) {
  return query
    .filter(Boolean)
    .map((p) => ({
      key: cell(p.key),
      value: cell(p.value),
      enabled: !p.disabled,
      description:
        typeof p.description === "string"
          ? p.description
          : String(p.description?.content ?? ""),
      flag: p.value == null,
    }))
    .filter((row) => row.enabled || !protectedKey(row.key));
}

export function exportQuery(request, url) {
  if (!request.structuredQuery || !Array.isArray(request.params)) return url;
  // Active entries come from the authoritative URL so their exact escapes survive.
  let n = 0;
  const query = [];
  for (const row of request.params) {
    if (!row.key && !row.value) continue;
    if (!row.enabled && protectedKey(row.key)) continue;
    const pair = row.enabled
      ? url.query[n++]
      : {
          key: encodeCell(row.key),
          value: row.flag && !row.value ? null : encodeCell(row.value),
          disabled: true,
        };
    if (pair)
      query.push({
        ...pair,
        ...(row.description && { description: row.description }),
      });
  }
  return { ...url, query: query.concat(url.query.slice(n)) };
}

export function paramsFor(r) {
  if (Array.isArray(r.params)) return r.params;
  return [
    ...new URLSearchParams(r.url.split("#")[0].split("?").slice(1).join("?")),
  ].map(([key, value]) => ({ key, value, enabled: true, description: "" }));
}

export function editUrl(r, url) {
  return { url, params: undefined, pathParams: pathParamsFor({ ...r, url }) };
}

// Table cells are decoded. Encode literal text once, leaving templates intact.
function encodeCell(text) {
  return text
    .split(/(\{\{[^{}]+\}\})/g)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join("");
}

export function editQuery(r, next) {
  const start = r.url.split(/[?#]/)[0];
  const hash = r.url.includes("#") ? r.url.slice(r.url.indexOf("#")) : "";
  const pairs = next
    .filter((p) => p.enabled && (p.key || p.value))
    .map((p) =>
      r.structuredQuery && p.flag && !p.value ? [p.key] : [p.key, p.value],
    );
  const q = r.structuredQuery
    ? pairs.map((pair) => pair.map(encodeCell).join("=")).join("&")
    : new URLSearchParams(pairs)
        .toString()
        .replaceAll("%7B", "{")
        .replaceAll("%7D", "}")
        .replaceAll("%24", "$");
  return { url: start + (q ? "?" + q : "") + hash, params: next };
}
