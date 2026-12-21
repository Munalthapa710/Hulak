// No pairing credentials are persisted. The local endpoint never follows redirects.
export const agentPort = 47831;
async function invoke(agent, operation, data, signal) {
  const port = agent.port ?? agentPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid agent port.");
  let res;
  try {
    res = await fetch("http://127.0.0.1:" + port + "/v1/" + operation, {
      method: "POST",
      redirect: "error",
      signal,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        Authorization: "Bearer " + agent.code,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw Error(
      "Cannot reach Relay Desktop Agent. Start it and allow local network access for Relay.",
    );
  }
  if (operation === "grpc" && res.ok) return res;
  const response = await res.json();
  if (!res.ok) throw Error(response.error || "Desktop agent failed.");
  return response;
}
export async function agentRpc(
  agent,
  url,
  headers,
  format,
  bytes,
  signal,
  onReady,
) {
  if (!agent) throw Error("Pair the latest Desktop Agent first.");
  if (!agent.targets.includes(url.origin))
    throw Error("Restart the agent with " + url.origin + " and pair again.");
  const id = crypto.randomUUID();
  const response = await invoke(
    agent,
    "grpc",
    {
      id,
      url: url.href,
      headers: [...headers],
      format,
      body: encode(bytes),
      clientStream: !!onReady,
    },
    signal,
  );
  onReady?.((next) =>
    invoke(
      agent,
      "grpc-write",
      { id, body: next === null ? null : encode(next), end: next === null },
      signal,
    ),
  );
  return response;
}
export async function pairAgent(code, signal) {
  const key = code.trim();
  if (!/^[a-zA-Z0-9_-]{43}$/.test(key))
    throw Error("Paste the complete code shown by the agent.");
  const { targets, sessions, ntlm } = await invoke(
    { code: key },
    "pair",
    {},
    signal,
  );
  if (
    !Array.isArray(targets) ||
    !targets.length ||
    !targets.every((t) => typeof t === "string" && new URL(t).origin === t)
  )
    throw Error("Invalid agent response.");
  return {
    code: key,
    targets,
    ntlm,
    session: sessions ? crypto.randomUUID() : undefined,
  };
}
export function manageAgent(agent, url, action, fields = {}) {
  if (!agent?.session || !agent.targets.includes(url))
    throw Error("Pair the latest agent with this origin.");
  return invoke(
    agent,
    "session",
    { ...fields, session: agent.session, url, action },
    AbortSignal.timeout(10000),
  );
}
function encode(bytes) {
  if (bytes.length > 2000000) throw Error("Agent upload exceeds 2 MB.");
  let raw = "";
  for (let i = 0; i < bytes.length; i += 16384)
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(raw);
}
export async function agentFetch(agent, url, opts = {}) {
  if (opts.ntlm && !agent?.ntlm)
    throw Error("NTLM requires the latest paired Desktop Agent.");
  if (!agent) return fetch(url, opts);
  const target = new URL(url);
  if (!agent.targets.includes(target.origin))
    throw Error(
      "Target origin is not allowed. Restart the agent with " +
        target.origin +
        " and pair again.",
    );
  opts.signal?.throwIfAborted();
  if (opts.body instanceof Blob && opts.body.size > 2000000)
    throw Error("Agent upload exceeds 2 MB.");
  if (opts.body instanceof FormData) {
    let total = 0;
    for (const value of opts.body.values())
      total += typeof value === "string" ? value.length : value.size;
    if (total > 2000000) throw Error("Agent upload exceeds 2 MB.");
  }
  // Request generates the multipart Content-Type and boundary before serialization.
  const req = new Request(target, opts);
  const body = req.body
    ? encode(new Uint8Array(await req.arrayBuffer()))
    : null;
  const data = await invoke(
    agent,
    "fetch",
    {
      url: target.href,
      method: req.method,
      headers: [...req.headers],
      body,
      session: agent.session,
      disableCookies: opts.disableCookies,
      ntlm: opts.ntlm,
      largeDownload: opts.largeDownload,
    },
    opts.signal,
  );
  const bytes =
    data.body === null
      ? null
      : Uint8Array.from(atob(data.body), (char) => char.charCodeAt(0));
  const result = new Response(bytes, {
    status: data.status,
    statusText: data.statusText,
    headers: data.headers,
  });
  Object.defineProperty(result, "url", { value: target.href });
  result.timings = data.timings;
  return result;
}
