// Unary gRPC-Web, per grpc/grpc doc/PROTOCOL-WEB.md. The protocol body is a
// sequence of flag + uint32 big-endian length + message/trailer payload.
const encoder = new TextEncoder();
const maxRequest = 1024 * 1024;
const maxResponse = 2 * 1024 * 1024;
const statuses = [
  "OK",
  "CANCELLED",
  "UNKNOWN",
  "INVALID_ARGUMENT",
  "DEADLINE_EXCEEDED",
  "NOT_FOUND",
  "ALREADY_EXISTS",
  "PERMISSION_DENIED",
  "RESOURCE_EXHAUSTED",
  "FAILED_PRECONDITION",
  "ABORTED",
  "OUT_OF_RANGE",
  "UNIMPLEMENTED",
  "INTERNAL",
  "UNAVAILABLE",
  "DATA_LOSS",
  "UNAUTHENTICATED",
];

export function encode64(bytes) {
  const pieces = [];
  for (let start = 0; start < bytes.length; start += 8192)
    pieces.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
  return btoa(pieces.join(""));
}

function decode64(raw, chunked = false) {
  const text = raw.replace(/[\r\n\t ]/g, "");
  const output = new Uint8Array(Math.ceil(text.length * 0.75));
  let at = 0,
    offset = 0;
  try {
    while (at < text.length) {
      // A text-mode response can be padded independently at arbitrary flush boundaries.
      const pad = chunked ? text.indexOf("=", at) : -1;
      const end =
        pad === -1 ? text.length : pad + (text[pad + 1] === "=" ? 2 : 1);
      const part = atob(text.slice(at, end));
      for (let i = 0; i < part.length; i++)
        output[offset++] = part.charCodeAt(i);
      at = end;
    }
  } catch {
    throw Error("Invalid Base64 payload.");
  }
  return output.subarray(0, offset);
}

export function frame(bytes, flag = 0) {
  const output = new Uint8Array(5 + bytes.byteLength);
  output[0] = flag;
  new DataView(output.buffer).setUint32(1, bytes.byteLength, false);
  output.set(bytes, 5);
  return output;
}
function decodeMessage(bytes, format) {
  if (bytes === undefined) return "";
  if (format === "proto") return encode64(bytes);
  try {
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const pretty = JSON.stringify(JSON.parse(raw), null, 2);
    return pretty.length > maxResponse ? raw : pretty;
  } catch {
    throw Error("Response frame contains invalid JSON.");
  }
}
function parseTrailers(bytes) {
  if (bytes.length > 65536) throw Error("gRPC trailers exceed 64 KB.");
  const entries = [];
  for (const line of new TextDecoder().decode(bytes).split(/\r?\n/)) {
    if (!line) continue;
    const sep = line.indexOf(":");
    if (sep < 1 || !/^[-\w.]+$/.test(line.slice(0, sep)))
      throw Error("Malformed gRPC trailer.");
    entries.push([
      line.slice(0, sep).toLowerCase(),
      line.slice(sep + 1).trim(),
    ]);
  }
  if (entries.filter(([key]) => key === "grpc-status").length !== 1)
    throw Error("Expected a single grpc-status trailer.");
  return Object.fromEntries(entries);
}
export function decodeUnary(bytes, format, headers = new Headers()) {
  if (bytes.length > maxResponse) throw Error("Response exceeds 2 MB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let payload,
    trailers,
    offset = 0;
  while (offset < bytes.length) {
    if (trailers) throw Error("gRPC trailers must be the last frame.");
    if (bytes.length - offset < 5) throw Error("Incomplete gRPC frame header.");
    const flag = bytes[offset],
      length = view.getUint32(offset + 1, false);
    offset += 5;
    if (flag === 1 || flag === 129)
      throw Error("Compressed gRPC frames are not supported.");
    if (flag !== 0 && flag !== 128) throw Error("Unknown gRPC frame flags.");
    if (length > bytes.length - offset)
      throw Error("Incomplete gRPC frame body.");
    const data = bytes.subarray(offset, offset + length);
    if (flag === 128) trailers = parseTrailers(data);
    else if (payload !== undefined)
      throw Error("This tool only supports unary responses.");
    else payload = data;
    offset += length;
  }
  if (!trailers && bytes.length === 0 && headers.has("grpc-status"))
    trailers = Object.fromEntries(
      [...headers].filter(([k]) => k.startsWith("grpc-")),
    );
  const status = trailers?.["grpc-status"];
  if (!/^\d+$/.test(status))
    throw Error(
      "Missing or invalid grpc-status. For a headers-only response, expose grpc-status through CORS.",
    );
  const code = Number(status);
  if (code === 0 && payload === undefined)
    throw Error("Successful unary response is missing its message frame.");
  let message = trailers["grpc-message"] || "";
  try {
    message = decodeURIComponent(message);
  } catch {}
  return {
    code,
    label: statuses[code] || "UNKNOWN",
    message,
    trailers,
    body: decodeMessage(payload, format),
    format,
    hasPayload: payload !== undefined,
  };
}

async function boundedBytes(response) {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  let size = 0;
  const output = new Uint8Array(maxResponse);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return output.subarray(0, size);
      if (size + value.byteLength > maxResponse) {
        await reader.cancel();
        throw Error("Response exceeds 2 MB.");
      }
      output.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}
function metadataHeaders(text) {
  if (text.length > 16384) throw Error("Limit metadata to 16 KB.");
  const headers = new Headers();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const sep = line.indexOf(":");
    const key = line.slice(0, sep).trim().toLowerCase();
    if (
      sep < 1 ||
      !/^[-a-z0-9_.]+$/.test(key) ||
      /^(?:grpc-|content-|sec-|proxy-|cookie$|host$|origin$|accept$|x-grpc-web$|x-user-agent$)/.test(
        key,
      )
    )
      throw Error("Use one non-reserved metadata name and value per line.");
    try {
      headers.append(key, line.slice(sep + 1).trim());
    } catch {
      throw Error("Check metadata names and values.");
    }
  }
  return headers;
}

export async function sendUnary(
  { endpoint, payload, metadata = "", format = "proto", textMode = false },
  signal,
) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw Error("Enter the full gRPC-Web method URL.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname === "/"
  )
    throw Error(
      "Enter an HTTPS method URL without credentials or fragments. Loopback HTTP is allowed.",
    );
  if (!["json", "proto"].includes(format))
    throw Error("Unsupported message format.");
  if (payload.length > 2 * maxRequest) throw Error("Request exceeds 1 MB.");
  let bytes;
  if (format === "json") {
    try {
      JSON.parse(payload);
    } catch {
      throw Error("Enter valid JSON.");
    }
    bytes = encoder.encode(payload);
  } else bytes = decode64(payload);
  if (bytes.length > maxRequest) throw Error("Request exceeds 1 MB.");
  const framed = frame(bytes);
  const headers = metadataHeaders(metadata);
  const type =
    "application/grpc-web" + (textMode ? "-text" : "") + "+" + format;
  headers.set("Content-Type", type);
  headers.set("Accept", type);
  headers.set("X-Grpc-Web", "1");
  headers.set("X-User-Agent", "grpc-web-javascript/relay");
  const response = await fetch(url.href, {
    method: "POST",
    headers,
    body: textMode ? encode64(framed) : framed,
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  const content = (response.headers.get("Content-Type") || "")
    .split(";")[0]
    .trim();
  const match = content.match(
    /^application\/grpc-web(-text)?(?:\+(json|proto))?$/i,
  );
  if (response.status !== 200 || !match) {
    await response.body?.cancel();
    throw Error(
      "HTTP " +
        response.status +
        ". Expected a gRPC-Web response. Check the method URL and server protocol.",
    );
  }
  const raw = await boundedBytes(response);
  const data = match[1] ? decode64(new TextDecoder().decode(raw), true) : raw;
  return {
    ...decodeUnary(data, match[2]?.toLowerCase() || "proto", response.headers),
    bytes: raw.length,
  };
}
