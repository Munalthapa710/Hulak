import { agentRpc } from "./desktop.js";
// gRPC-Web, per grpc/grpc doc/PROTOCOL-WEB.md. The protocol body is a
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
function frameReader(format, headers, { streaming, onMessage, codec } = {}) {
  const bytes = new Uint8Array(maxResponse),
    view = new DataView(bytes.buffer);
  let trailers,
    offset = 0,
    size = 0,
    count = 0,
    body = "",
    rendered = 0;
  function push(chunk) {
    if (size + chunk.length > maxResponse)
      throw Error("Response exceeds 2 MB.");
    bytes.set(chunk, size);
    size += chunk.length;
    while (offset < size) {
      if (trailers) throw Error("gRPC trailers must be the last frame.");
      if (size - offset < 5) return;
      const flag = bytes[offset],
        length = view.getUint32(offset + 1, false);
      if (flag === 1 || flag === 129)
        throw Error("Compressed gRPC frames are not supported.");
      if (flag !== 0 && flag !== 128) throw Error("Unknown gRPC frame flags.");
      if (length > maxResponse - offset - 5)
        throw Error("Response exceeds 2 MB.");
      if (length > size - offset - 5) return;
      offset += 5;
      const data = bytes.subarray(offset, offset + length);
      if (flag === 128) trailers = parseTrailers(data);
      else {
        if (count && !streaming)
          throw Error("Multiple messages received. Select server streaming.");
        if (++count > 250) throw Error("Stream exceeds 250 messages.");
        body =
          codec && format === "proto"
            ? codec.decode(data)
            : decodeMessage(data, format);
        rendered += body.length;
        if (rendered > 4 * maxRequest)
          throw Error("Decoded messages exceed the preview limit.");
        if (streaming) onMessage?.(body, count);
      }
      offset += length;
    }
  }
  function finish() {
    if (size !== offset) throw Error("Incomplete gRPC frame.");
    if (!trailers && size === 0 && headers.has("grpc-status"))
      trailers = Object.fromEntries(
        [...headers].filter(([k]) => k.startsWith("grpc-")),
      );
    const status = trailers?.["grpc-status"];
    if (!/^\d+$/.test(status))
      throw Error(
        "Missing or invalid grpc-status. For a headers-only response, expose grpc-status through CORS.",
      );
    const code = Number(status);
    if (code === 0 && !count && !streaming)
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
      body,
      count,
      format: codec ? "json" : format,
      hasPayload: count > 0,
    };
  }
  return { push, finish };
}

export function decodeUnary(bytes, format, headers = new Headers()) {
  const parser = frameReader(format, headers);
  parser.push(bytes);
  return parser.finish();
}

async function readFrames(response, format, textMode, options) {
  const parser = frameReader(format, response.headers, options);
  if (!response.body) return { ...parser.finish(), bytes: 0 };
  const reader = response.body.getReader();
  let size = 0,
    carry = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        if (carry) parser.push(decode64(carry, true));
        return { ...parser.finish(), bytes: size };
      }
      if (size + value.byteLength > maxResponse) {
        throw Error("Response exceeds 2 MB.");
      }
      size += value.byteLength;
      if (textMode) {
        const text = carry + decoder.decode(value).replace(/[\r\n\t ]/g, "");
        const end = text.length - (text.length % 4);
        carry = text.slice(end);
        if (end) parser.push(decode64(text.slice(0, end), true));
      } else parser.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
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

function encodeMessage(payload, format, codec) {
  if (payload.length > 2 * maxRequest) throw Error("Request exceeds 1 MB.");
  let bytes;
  if (codec) bytes = codec.encode(payload);
  else if (format === "json") {
    try {
      JSON.parse(payload);
    } catch {
      throw Error("Enter valid JSON.");
    }
    bytes = encoder.encode(payload);
  } else bytes = decode64(payload);
  if (bytes.length > maxRequest) throw Error("Request exceeds 1 MB.");
  return bytes;
}
export async function sendGrpc(
  {
    endpoint,
    payload,
    metadata = "",
    format = "proto",
    textMode = false,
    streaming = false,
    onMessage,
    codec,
    native = false,
    agent,
    onReady,
  },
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
  const bytes = encodeMessage(payload, format, codec);
  const headers = metadataHeaders(metadata);
  if (native) {
    const response = await agentRpc(
      agent,
      url,
      headers,
      format,
      bytes,
      signal,
      onReady
        ? (write) =>
            onReady((value) =>
              write(
                value === null ? null : encodeMessage(value, format, codec),
              ),
            )
        : null,
    );
    return readFrames(response, format, false, { streaming, onMessage, codec });
  }
  if (codec?.clientStreaming || onReady)
    throw Error("Select native gRPC for client streaming.");
  const framed = frame(bytes);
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
  return readFrames(response, match[2]?.toLowerCase() || "proto", !!match[1], {
    streaming,
    onMessage,
    codec,
  });
}
export const sendUnary = (opts, signal) =>
  sendGrpc({ ...opts, streaming: false }, signal);
