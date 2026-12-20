import { fieldRows, graphFields, rawTypes } from "./body.js";
import { protectedKey } from "./variables.js";
import { pathTemplate } from "./path-params.js";

export const languages = [
  "cURL",
  "JavaScript Fetch",
  "Node.js",
  "Python Requests",
  "C# HttpClient",
];
const q = JSON.stringify;
const shell = (v) => "'" + v.replaceAll("'", "'\\''") + "'";
const mask = "[REDACTED]";
const templated = (v) =>
  typeof v === "string" && /^\{\{\s*[-\w.$]+\s*\}\}$/.test(v);
const secret = (k) =>
  protectedKey(k) ||
  /(?:^|[-_])(key|pwd|jwt|signature|session|sig|accesskey|bearer|csrf|private)(?:$|[-_])/i.test(
    k,
  );
const safeValue = (key, v) => (secret(key) && !templated(v) ? mask : v);
function address(s) {
  return s
    .split("#")[0]
    .replace(/^(https?:\/\/)[^/?#]*@/i, "$1")
    .replace(/([?&])([^&=?]+)=([^&#]*)/g, (_, sep, key, value) => {
      let decoded = key;
      try {
        decoded = decodeURIComponent(key);
      } catch {}
      return sep + key + "=" + safeValue(decoded, value);
    });
}
function redactJSON(raw) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    return q(parsed, (key, v) => safeValue(key, v));
  } catch {
    // Invalid JSON can contain unquoted template values. Do not expose
    // malformed credential-bearing payloads by guessing their structure.
    if (
      /"[^"]*(?:token|pass|secret|auth|cookie|key|credential|signature|session|pwd|jwt|sig)[^"]*"\s*:/i.test(
        raw,
      )
    )
      return q(mask);
    return raw;
  }
}
function bodyText(r) {
  if (r.bodyMode === "graphql") {
    const doc = graphFields(r.body);
    const query =
      /\b(?:password|token|secret|apiKey|authorization)\s*:\s*"/i.test(
        doc.query,
      )
        ? mask
        : doc.query;
    return (
      '{"query":' +
      q(query) +
      ',"variables":' +
      redactJSON(doc.variables.trim() || "{}") +
      (doc.operationName ? ',"operationName":' + q(doc.operationName) : "") +
      "}"
    );
  }
  if (
    r.bodyMode !== "json" &&
    rawTypes[r.bodyMode] &&
    !/^\s*[\[{]/.test(r.body)
  ) {
    return /(?:token|password|secret|api[-_]?key|authorization)\s*[:=]|(?:bearer|basic)\s+\S+/i.test(
      r.body,
    )
      ? mask
      : r.body;
  }
  return redactJSON(r.body);
}
function template(r) {
  const method = r.method;
  if (
    !["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"].includes(
      method,
    )
  )
    throw Error("Select a supported HTTP method.");
  const mode = ["GET", "HEAD"].includes(method) ? "none" : r.bodyMode || "json";
  const headers = [];
  for (const line of (r.headers || "").split("\n")) {
    const n = line.indexOf(":");
    if (n <= 0) continue;
    const key = line.slice(0, n).trim(),
      value = line.slice(n + 1).trim();
    if (
      !/^[A-Za-z0-9._{}-]+$/.test(key) ||
      secret(key) ||
      /^(?:bearer|basic)\s+/i.test(value) ||
      /^(?:content-length|host|transfer-encoding)$/i.test(key)
    )
      continue;
    if (mode === "formdata" && key.toLowerCase() === "content-type") continue;
    headers.push([key, value]);
  }
  const form = mode === "formdata" || mode === "urlencoded";
  const fields = form
    ? fieldRows(r.body)
        .filter((x) => x.enabled && x.key)
        .map((x) => ({ ...x, value: safeValue(x.key, x.value) }))
    : [];
  const text = !form && mode !== "binary" && mode !== "none" ? bodyText(r) : "";
  if (
    (text || mode === "urlencoded") &&
    !headers.some(([k]) => k.toLowerCase() === "content-type")
  ) {
    headers.push([
      "Content-Type",
      rawTypes[mode]
        ? rawTypes[mode]
        : mode === "urlencoded"
          ? "application/x-www-form-urlencoded"
          : "application/json",
    ]);
  }
  return {
    url: address(pathTemplate(r, safeValue)),
    method,
    mode,
    headers,
    fields,
    text,
  };
}
function curlSample({ method, url, mode, headers, fields, text }) {
  const args = [
    "curl --globoff --request " + shell(method) + " --url " + shell(url),
  ];
  for (const [k, v] of headers) args.push("--header " + shell(k + ": " + v));
  for (const f of fields) {
    const file = f.type === "file";
    const opt =
      mode === "urlencoded"
        ? "--data-urlencode"
        : file
          ? "--form"
          : "--form-string";
    if (file && !/^[-\w.{}]+$/.test(f.key))
      throw Error("Use a simple field name for cURL file uploads.");
    args.push(
      opt + " " + shell(f.key + "=" + (file ? "@/path/to/file" : f.value)),
    );
  }
  if (mode === "binary") args.push("--data-binary '@/path/to/file'");
  else if (text) args.push("--data-raw " + shell(text));
  return args.join(" \\\n  ");
}
function fetchSample({ method, url, mode, headers, fields, text }, node) {
  const lines = [];
  const file = mode === "binary" || fields.some((f) => f.type === "file");
  if (file && node) lines.push('import { readFile } from "node:fs/promises";');
  lines.push("(async () => {");
  if (file)
    lines.push(
      node
        ? '  const file = new File([await readFile("/path/to/file")], "upload.bin");'
        : '  const file = document.querySelector("input[type=file]")?.files[0];\n  if (!file) throw Error("Choose a file first.");',
    );
  lines.push(
    "  const url = " + q(url) + ";",
    "  const headers = new Headers(" + q(headers) + ");",
  );
  if (mode === "binary") lines.push("  const body = file;");
  else if (mode === "formdata" || mode === "urlencoded") {
    lines.push(
      "  const body = new " +
        (mode === "formdata" ? "FormData" : "URLSearchParams") +
        "();",
    );
    for (const f of fields)
      lines.push(
        "  body.append(" +
          q(f.key) +
          ", " +
          (f.type === "file" ? "file" : q(f.value)) +
          ");",
      );
  } else if (text) lines.push("  const body = " + q(text) + ";");
  const hasBody =
    mode === "binary" || mode === "formdata" || mode === "urlencoded" || !!text;
  lines.push(
    "  const response = await fetch(url, {",
    "    method: " +
      q(method) +
      ", headers," +
      (hasBody ? " body," : "") +
      ' credentials: "omit",',
    "  });",
    "  console.log(response.status, await response.text());",
    "})();",
  );
  return lines.join("\n");
}
function pythonSample({ method, url, mode, headers, fields, text }) {
  const lines = ["import requests"];
  if (mode === "binary" || fields.some((f) => f.type === "file"))
    lines.push("from pathlib import Path");
  lines.push(
    "",
    "url = " + q(url),
    "headers = " + q(Object.fromEntries(headers), null, 4),
  );
  let extra = "";
  if (mode === "binary") extra = ', data=Path("/path/to/file").read_bytes()';
  else if (mode === "formdata" || mode === "urlencoded") {
    const prop = mode === "formdata" ? "files" : "data";
    lines.push(prop + " = [");
    for (const f of fields) {
      const value =
        f.type === "file"
          ? '("upload.bin", Path("/path/to/file").read_bytes())'
          : mode === "formdata"
            ? "(None, " + q(f.value) + ")"
            : q(f.value);
      lines.push("    (" + q(f.key) + ", " + value + "),");
    }
    lines.push("]");
    extra = ", " + prop + "=" + prop;
  } else if (text) {
    lines.push("body = " + q(text));
    extra = ', data=body.encode("utf-8")';
  }
  lines.push(
    "",
    "response = requests.request(" +
      q(method) +
      ", url, headers=headers" +
      extra +
      ", timeout=30)",
    "print(response.status_code, response.text)",
  );
  return lines.join("\n");
}
function csharpSample({ method, url, mode, headers, fields, text }) {
  const lines = [
    "using System;",
    "using System.IO;",
    "using System.Net.Http;",
    "using System.Collections.Generic;",
    "using System.Text;",
    "",
    "using var client = new HttpClient();",
    "using var request = new HttpRequestMessage(new HttpMethod(" +
      q(method) +
      "), " +
      q(url) +
      ");",
  ];
  if (mode === "binary")
    lines.push(
      'request.Content = new ByteArrayContent(await File.ReadAllBytesAsync("/path/to/file"));',
    );
  else if (mode === "urlencoded") {
    lines.push(
      "request.Content = new FormUrlEncodedContent(new List<KeyValuePair<string, string>> {",
    );
    for (const f of fields)
      lines.push("    new(" + q(f.key) + ", " + q(f.value) + "),");
    lines.push("});");
  } else if (mode === "formdata") {
    lines.push("var form = new MultipartFormDataContent();");
    for (const f of fields)
      lines.push(
        f.type === "file"
          ? 'form.Add(new ByteArrayContent(await File.ReadAllBytesAsync("/path/to/file")), ' +
              q(f.key) +
              ', "upload.bin");'
          : "form.Add(new StringContent(" +
              q(f.value) +
              "), " +
              q(f.key) +
              ");",
      );
    lines.push("request.Content = form;");
  } else if (text)
    lines.push(
      "request.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(" +
        q(text) +
        "));",
    );
  for (const [k, v] of headers) {
    if (/^content-/i.test(k)) {
      lines.push(
        "request.Content?.Headers.Remove(" + q(k) + ");",
        "request.Content?.Headers.TryAddWithoutValidation(" +
          q(k) +
          ", " +
          q(v) +
          ");",
      );
    } else
      lines.push(
        "request.Headers.TryAddWithoutValidation(" + q(k) + ", " + q(v) + ");",
      );
  }
  lines.push(
    "",
    "using var response = await client.SendAsync(request);",
    "Console.WriteLine((int)response.StatusCode);",
    "Console.WriteLine(await response.Content.ReadAsStringAsync());",
  );
  return lines.join("\n");
}
export function codeSample(r, language = "cURL") {
  const data = template(r);
  switch (language) {
    case "cURL":
      return curlSample(data);
    case "Node.js":
      return fetchSample(data, true);
    case "JavaScript Fetch":
      return fetchSample(data, false);
    case "Python Requests":
      return pythonSample(data);
    case "C# HttpClient":
      return csharpSample(data);
    default:
      throw Error("Unknown code snippet language.");
  }
}
