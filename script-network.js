import { build, methods, sensitive } from "./core.js";
import { importBody } from "./body.js";
import { protectedKey } from "./variables.js";

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const forbidden =
  /^(?:host|connection|content-length|transfer-encoding|origin|referer|te|trailer|upgrade|via|forwarded|x-http-method(?:-override)?|x-method-override|x-forwarded-.*|proxy-.*|sec-.*)$/i;
const unsafe = (name) =>
  sensitive(name) || protectedKey(name) || forbidden.test(name);

function headerText(input) {
  if (!input) return "";
  if (typeof input === "string") return input;
  const list = Array.isArray(input)
    ? input.filter((row) => !row.disabled)
    : Object.entries(input).map(([key, value]) => ({ key, value }));
  return list
    .map(({ key, value }) => {
      if (
        typeof key !== "string" ||
        !/^[\w-]+$/.test(key) ||
        typeof value !== "string" ||
        /[\r\n]/.test(value)
      )
        throw Error("Invalid script request header.");
      return key + ": " + value;
    })
    .join("\n");
}

function toRequest(input) {
  if (typeof input === "string") input = { url: input };
  if (
    !input ||
    typeof input !== "object" ||
    input.auth ||
    input.cookie ||
    input.cookies
  )
    throw Error("Use a URL or request without credentials.");
  const url = input.url?.raw ?? input.url;
  const method = String(input.method || "GET").toUpperCase();
  const headers = headerText(input.header ?? input.headers);
  const body = input.body;
  if (typeof body === "string")
    return { url, method, headers, body, bodyMode: "text" };
  if (body && !["raw", "graphql", "urlencoded"].includes(body.mode))
    throw Error("Use a raw, GraphQL or URL-encoded body.");
  return { url, method, headers, ...importBody(body) };
}

// Only the parent knows the set of saved requests. Never inherit auth, files,
// agent transport, cookies, scripts or redirect settings from the caller.
export function prepareScriptRequest(
  { kind, input, variables = {} },
  items = [],
) {
  let request;
  if (kind === "runRequest") {
    if (typeof input !== "string" || !input)
      throw Error("Choose a request ID.");
    request = items.find((r) => r.id === input);
    if (!request) throw Error("Saved request ID unavailable.");
  } else if (kind === "sendRequest") request = toRequest(input);
  else throw Error("Unknown script operation.");
  if (
    !methods.includes(request.method) ||
    typeof request.url !== "string" ||
    !request.url.trim()
  )
    throw Error("Use an HTTP method and absolute URL.");
  if (["binary", "formdata"].includes(request.bodyMode))
    throw Error("File and multipart requests are unavailable to scripts.");
  if (!variables || typeof variables !== "object" || Array.isArray(variables))
    throw Error("Invalid variables.");
  const vars = Object.fromEntries(
    Object.entries(variables).filter(
      ([k, v]) =>
        !k.startsWith("vault:") &&
        ["string", "boolean", "number"].includes(typeof v),
    ),
  );
  const [href, opts] = build(request, vars);
  const url = new URL(href);
  if (url.hash || (url.protocol !== "https:" && !local.has(url.hostname)))
    throw Error(
      "Script requests need HTTPS or loopback HTTP without a fragment.",
    );
  if ([...url.searchParams.keys(), ...opts.headers.keys()].some(unsafe))
    throw Error("Remove credentials and restricted headers before sending.");
  const body = opts.body?.toString();
  const preview = [
    opts.method + " " + url.href,
    ...Array.from(opts.headers, ([k, v]) => k + ": " + v),
    "",
    body || "",
  ].join("\n");
  if (
    new TextEncoder().encode(preview).length > 32768 ||
    /[\u202a-\u202e\u2066-\u2069]/.test(preview)
  )
    throw Error(
      "Use a script request under 32 KB without directional overrides.",
    );
  return {
    url: url.href,
    origin: url.origin,
    preview,
    opts: { ...opts, body, redirect: "error" },
  };
}

export function reviewScriptRequest({ preview, origin, opts }, signal) {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const box = document.createElement("dialog");
    box.style.cssText =
      "width:min(560px,92vw);max-height:90dvh;overflow:auto;border:1px solid #dce1e9;border-radius:14px;padding:22px;color:#202b3e";
    box.setAttribute("aria-label", "Review script request");
    const title = document.createElement("strong");
    title.style.overflowWrap = "anywhere";
    title.textContent = opts.method + " · " + origin;
    const hint = document.createElement("p");
    hint.textContent =
      "This script wants to send an additional request and read the response. Check the URL, headers and body for private values before allowing it.";
    const content = document.createElement("pre");
    content.style.cssText =
      "max-height:38dvh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6fb;padding:12px";
    content.textContent = preview;
    const actions = document.createElement("div");
    actions.className = "row";
    const deny = document.createElement("button"),
      allow = document.createElement("button");
    deny.textContent = "Decline";
    deny.autofocus = true;
    allow.textContent = "Send once";
    allow.className = "primary";
    const cancel = () => finish(false);
    function finish(value) {
      signal.removeEventListener("abort", cancel);
      box.close();
      box.remove();
      resolve(value);
    }
    deny.onclick = cancel;
    allow.onclick = () => finish(true);
    box.oncancel = cancel;
    actions.append(deny, allow);
    box.append(title, hint, content, actions);
    document.body.append(box);
    signal.addEventListener("abort", cancel, { once: true });
    box.showModal();
  });
}

export function scriptBroker({
  items = [],
  signal,
  approve = reviewScriptRequest,
  transport = fetch,
} = {}) {
  let count = 0;
  return async (message) => {
    if (++count > 3) throw Error("Limit three additional requests per script.");
    const request = prepareScriptRequest(message, items);
    const deadline = AbortSignal.timeout(30000);
    const active = signal ? AbortSignal.any([deadline, signal]) : deadline;
    active.throwIfAborted();
    if (!(await approve(request, active)))
      throw Error("Script request declined.");
    active.throwIfAborted();
    const started = performance.now();
    const res = await transport(request.url, {
      ...request.opts,
      signal: AbortSignal.any([active, AbortSignal.timeout(8000)]),
    });
    const decoder = new TextDecoder();
    let size = 0,
      raw = "";
    if (res.body) {
      for await (const chunk of res.body) {
        size += chunk.byteLength;
        if (size > 262144) throw Error("Script response exceeds 256 KB.");
        raw += decoder.decode(chunk, { stream: true });
      }
      raw += decoder.decode();
    }
    return {
      status: res.status,
      statusText: res.statusText,
      headers: Object.fromEntries(
        [...res.headers].filter(([key]) => !unsafe(key)),
      ),
      raw,
      time: Math.round(performance.now() - started),
    };
  };
}
