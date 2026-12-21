export const rawTypes = {
  text: "text/plain",
  javascript: "application/javascript",
  json: "application/json",
  html: "text/html",
  xml: "application/xml",
};

// Strip JSON comments outside quoted strings, before inserting variable values.
export function stripComments(source) {
  let result = "",
    start = 0,
    quoted = false;
  for (let i = 0; i < source.length; i++) {
    if (quoted && source[i] === "\\") {
      i++;
      continue;
    }
    if (source[i] === '"') quoted = !quoted;
    if (quoted || source[i] !== "/") continue;
    const next = source[i + 1];
    if (next !== "/" && next !== "*") continue;
    result += source.slice(start, i) + " ";
    if (next === "*") {
      i = source.indexOf("*/", i + 2);
      if (i < 0) throw Error("Unclosed JSON comment.");
      i++;
    } else {
      while (i + 1 < source.length && !/[\r\n]/.test(source[i + 1])) i++;
    }
    start = i + 1;
  }
  return result + source.slice(start);
}

export const bodyModes = {
  javascript: "JavaScript",
  html: "HTML",
  xml: "XML",
  none: "None",
  json: "JSON",
  text: "Raw text",
  urlencoded: "x-www-form-urlencoded",
  formdata: "Form-data",
  binary: "Binary",
  graphql: "GraphQL",
};

export function graphFields(body) {
  const doc = JSON.parse(body || "{}");
  return {
    query: String(doc.query ?? ""),
    variables:
      typeof doc.variables === "string"
        ? doc.variables
        : JSON.stringify(doc.variables ?? {}, null, 2),
    ...(doc.operationName ? { operationName: String(doc.operationName) } : {}),
  };
}

export function fieldRows(body) {
  const rows = JSON.parse(body || "[]");
  if (
    !Array.isArray(rows) ||
    rows.some(
      (row) =>
        !row ||
        typeof row.key !== "string" ||
        typeof row.value !== "string" ||
        !["text", "file"].includes(row.type) ||
        typeof row.enabled !== "boolean",
    )
  )
    throw Error("Invalid form fields. Reset the form and try again.");
  return rows;
}

function attached(files, index) {
  const file = files?.[index];
  if (!(file instanceof Blob))
    throw Error("Choose a local file for field " + (index + 1) + ".");
  return file;
}

export function prepareBody(r, headers, expand, files = {}) {
  const mode = r.bodyMode || "json";
  if (["GET", "HEAD"].includes(r.method) || mode === "none") return;
  if (!Object.hasOwn(bodyModes, mode))
    throw Error("Unknown request body type.");
  const setType = (value) => {
    if (!headers.has("Content-Type")) headers.set("Content-Type", value);
  };
  if (mode === "binary") return attached(files, 0);
  if (mode === "graphql") {
    const doc = graphFields(r.body);
    const query = expand(doc.query);
    if (!query.trim()) throw Error("Enter a GraphQL query.");
    const text = expand(doc.variables).trim();
    let variables;
    try {
      variables = JSON.parse(text || "{}");
    } catch {
      throw Error("GraphQL variables must be a JSON object.");
    }
    if (!variables || typeof variables !== "object" || Array.isArray(variables))
      throw Error("GraphQL variables must be a JSON object.");
    setType("application/json");
    return JSON.stringify({
      query,
      variables,
      ...(doc.operationName
        ? { operationName: expand(doc.operationName) }
        : {}),
    });
  }
  if (mode === "formdata" || mode === "urlencoded") {
    const multipart = mode === "formdata";
    const result = multipart ? new FormData() : new URLSearchParams();
    fieldRows(r.body).forEach((row, i) => {
      if (!row.enabled || (!row.key && !row.value && row.type === "text"))
        return;
      const key = expand(row.key);
      if (!key) throw Error("Enter a field name for row " + (i + 1) + ".");
      if (row.type === "file" && !multipart)
        throw Error("File uploads require form-data.");
      result.append(
        key,
        row.type === "file" ? attached(files, i) : expand(row.value),
      );
    });
    // Fetch generates a per-request multipart boundary and matching header.
    if (multipart) headers.delete("Content-Type");
    else setType("application/x-www-form-urlencoded;charset=UTF-8");
    return multipart ? result : result.toString().replaceAll("+", "%20");
  }
  const raw = expand(
    mode === "json" ? stripComments(r.body || "") : r.body || "",
  );
  if (!raw) return;
  setType(mode === "text" ? "text/plain;charset=UTF-8" : rawTypes[mode]);
  if (/(?:\/|\+)json(?:\s*;|$)/i.test(headers.get("Content-Type")))
    JSON.parse(raw);
  return raw;
}

export function importBody(body) {
  if (!body) return { body: "" };
  if (body.mode === "graphql")
    return {
      bodyMode: "graphql",
      body: JSON.stringify(graphFields(JSON.stringify(body.graphql ?? {}))),
    };
  if (body.mode === "file") return { bodyMode: "binary", body: "" };
  if (["formdata", "urlencoded"].includes(body.mode)) {
    const rows = (body[body.mode] || []).map((v) => {
      const file = body.mode === "formdata" && v.type === "file";
      return {
        key: String(v.key ?? ""),
        value: file ? "" : String(v.value ?? ""),
        type: file ? "file" : "text",
        enabled: !v.disabled,
      };
    });
    return { bodyMode: body.mode, body: JSON.stringify(rows) };
  }
  const raw = String(body.raw ?? "");
  const language = body.options?.raw?.language;
  return {
    body: raw,
    bodyMode: language
      ? Object.hasOwn(rawTypes, language)
        ? language
        : "text"
      : /^\s*[[{]/.test(raw) || !raw
        ? "json"
        : "text",
  };
}

export function exportBody(r) {
  const mode = r.bodyMode || "json";
  if (mode === "none") return undefined;
  if (mode === "graphql") return { mode, graphql: graphFields(r.body) };
  if (mode === "binary") return { mode: "file", file: { src: null } };
  if (["formdata", "urlencoded"].includes(mode)) {
    return {
      mode,
      [mode]: fieldRows(r.body).map((row) => ({
        key: row.key,
        disabled: !row.enabled,
        ...(row.type === "file"
          ? { type: "file", src: null }
          : { type: "text", value: row.value }),
      })),
    };
  }
  return {
    mode: "raw",
    raw: r.body,
    options: { raw: { language: mode } },
  };
}
