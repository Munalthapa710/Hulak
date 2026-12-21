import { captureValue } from "./assertions.js";
import { values, scopes } from "./variables.js";
import { headerRows } from "./request-fields.js";
import { exportBody } from "./body.js";
import { scriptBroker } from "./script-network.js";

export function scriptContext(
  rows,
  group,
  env,
  extra = {},
  iteration = {},
  folder = {},
) {
  const scoped = Object.fromEntries(
    scopes.map((name) => [
      name,
      values(
        rows.filter((v) => v.scope === name),
        group,
        env,
      ),
    ]),
  );
  const state = iteration.runState;
  const target = { Global: "", Collection: group, Environment: env };
  const changes = [];
  function save(prev) {
    const list = prev.filter(
      (v) =>
        !changes.some(
          (x) =>
            v.key === x.key && v.scope === x.scope && v.target === x.target,
        ),
    );
    return list.concat(changes.filter((x) => x.value !== null));
  }
  for (const c of state?.changes || [])
    if (c.target === target[c.scope]) {
      if (c.value === null) delete scoped[c.scope][c.key];
      else scoped[c.scope][c.key] = c.value;
    }
  return {
    ...iteration,
    scopes: { ...scoped, Folder: folder },
    extra,
    local: { ...state?.local },
    target,
    changes,
    save,
  };
}
export function applyScriptChanges(ctx, result) {
  for (const name of scopes) {
    for (const [key, value] of Object.entries(result.changes?.[name] || {})) {
      if (value === null) delete ctx.scopes[name][key];
      else ctx.scopes[name][key] = value;
      const change = {
        key,
        value,
        scope: name,
        target: ctx.target[name],
        private: true,
        enabled: true,
        shared: false,
      };
      for (const list of [ctx.changes, ctx.runState?.changes].filter(Boolean)) {
        const previous = list.findIndex(
          (c) =>
            c.key === key && c.scope === name && c.target === change.target,
        );
        if (previous >= 0) list.splice(previous, 1);
        list.push(change);
      }
    }
  }
  for (const [key, value] of Object.entries(result.variables || {})) {
    if (value === null) delete ctx.local[key];
    else
      Object.defineProperty(ctx.local, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
  }
  if (ctx.runState) ctx.runState.local = { ...ctx.local };
  return {
    ...ctx.scopes.Global,
    ...ctx.scopes.Collection,
    ...ctx.scopes.Folder,
    ...ctx.scopes.Environment,
    ...ctx.extra,
    ...ctx.local,
  };
}
const permissions = new WeakMap();
const blank = () => ({ variables: {}, tests: [], logs: [] });
export const field = (phase) => (phase === "pre" ? "preScript" : "postScript");
export const sourceFor = (r, phase) =>
  typeof r[field(phase)] === "string" ? r[field(phase)] : "";
export function isArmed(r, phase) {
  const entry = permissions.get(r)?.[phase];
  return (
    !!entry && entry.source === sourceFor(r, phase) && entry.until > Date.now()
  );
}
export function armScript(r, phase, allow) {
  const settings = permissions.get(r) || {};
  const source = sourceFor(r, phase);
  settings[phase] =
    allow && source.trim() ? { source, until: Date.now() + 5 * 60000 } : null;
  permissions.set(r, settings);
}
export async function runArmedScript(r, phase, context) {
  if (!isArmed(r, phase)) return blank();
  armScript(r, phase, false);
  const { save, runState, target, changes, request = r, ...safe } = context;
  // A plain object would drop duplicate header rows before the script runs.
  const original = headerRows({ headers: request.headers || "" }).map(
    ({ key, value }) => ({ key: key.trim(), value: value.trim() }),
  );
  const result = await runScript(sourceFor(r, phase), {
    ...safe,
    location: safe.location || [request.group, request.name].filter(Boolean),
    request: {
      method: request.method,
      name: request.name,
      id: request.id,
      url: request.url,
      headers: original,
      body: exportBody(request),
    },
    eventName: phase === "pre" ? "prerequest" : "test",
  });
  if (phase === "pre" && result.headers) {
    const headers = result.headers
      .map((h) => h.key + ": " + h.value)
      .join("\n");
    if (headers.length > 65536) throw Error("Script headers exceed 64 KB.");
    const vaultRefs = (text) =>
      JSON.stringify(text.match(/\{\{\s*vault:[^{}]+\}\}/g) || []);
    if (vaultRefs(headers) !== vaultRefs(request.headers || ""))
      throw Error("Scripts cannot change vault references.");
    result.request = { ...request, headers };
  }
  return result;
}
function output(data) {
  if (data?.error) throw Error(String(data.error).slice(0, 300));
  if (
    !data?.variables ||
    !Array.isArray(data.tests) ||
    !Array.isArray(data.logs)
  )
    throw Error("Invalid script output");
  const changes = Object.fromEntries(
    scopes.map((name) => [name, data.changes?.[name] || {}]),
  );
  const variables = [data.variables, ...Object.values(changes)].flatMap((obj) =>
    Object.entries(obj),
  );
  if (
    variables.length > 50 ||
    variables.some(
      ([k, v]) =>
        !/^[-a-zA-Z0-9_.]{1,100}$/.test(k) ||
        (v !== null && (typeof v !== "string" || v.length > 8192)),
    )
  )
    throw Error("Invalid variable name or size");
  if (
    data.next != null &&
    (typeof data.next !== "string" || data.next.length > 300)
  )
    throw Error("Invalid next request");
  if (
    data.headers &&
    (!Array.isArray(data.headers) ||
      data.headers.length > 200 ||
      data.headers.some(
        (h) =>
          typeof h.key !== "string" ||
          !/^[\w-]+$/.test(h.key) ||
          typeof h.value !== "string" ||
          /[\r\n]/.test(h.value),
      ))
  )
    throw Error("Invalid script headers");
  return {
    variables: { ...data.variables },
    changes,
    headers: data.headers,
    visualization:
      typeof data.visualization === "string" &&
      data.visualization.length <= 200000
        ? data.visualization
        : undefined,
    next: data.next,
    skip: data.skip === true,
    tests: data.tests.slice(0, 50).map((t) => ({
      pass: t.pass === true,
      skipped: t.skipped === true,
      name: String(t.name).slice(0, 128),
      error: String(t.error || "").slice(0, 256),
    })),
    logs: data.logs.slice(0, 50).map((line) => String(line).slice(0, 512)),
  };
}
export async function runScript(source, { network, ...context } = {}) {
  if (!source?.trim()) return blank();
  if (typeof document === "undefined")
    throw Error("Scripts run only in a browser");
  if (source.length > 20000) throw Error("Script exceeds 20,000 characters");
  const { default: libraries } =
    await import("../../sandbox-libs.generated.txt?raw");
  const iframe = document.createElement("iframe");
  iframe.hidden = true;
  iframe.sandbox = "allow-scripts";
  iframe.referrerPolicy = "no-referrer";
  iframe.src = "/relay-sandbox.html";
  const channel = new MessageChannel();
  const lifetime = new AbortController();
  const signal = network?.signal
    ? AbortSignal.any([network.signal, lifetime.signal])
    : lifetime.signal;
  const broker = scriptBroker({ items: network?.items || [], signal });
  let timer;
  try {
    const data = await new Promise((resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener(
        "abort",
        () => reject(Error("Script cancelled.")),
        { once: true },
      );
      const timeout = () => reject(Error("Script sandbox did not respond"));
      timer = setTimeout(timeout, 6000);
      channel.port1.onmessage = async ({ data }) => {
        if (data?.type !== "request") return resolve(data);
        clearTimeout(timer);
        timer = setTimeout(timeout, 33000);
        let reply;
        try {
          reply = { response: await broker(data) };
        } catch (e) {
          reply = {
            error: String(e.message || "Script request failed.").slice(0, 300),
          };
        }
        if (signal.aborted) return;
        clearTimeout(timer);
        timer = setTimeout(timeout, 6000);
        channel.port1.postMessage({ id: data.id, ...reply });
      };
      iframe.onload = () => {
        try {
          iframe.contentWindow.postMessage(
            { source, context, libraries },
            "*",
            [channel.port2],
          );
        } catch {
          reject(Error("Unable to start script"));
        }
      };
      document.body.append(iframe);
    });
    return output(data);
  } finally {
    lifetime.abort();
    clearTimeout(timer);
    channel.port1.close();
    iframe.remove();
  }
}
export async function executeFlow(steps, items, send, onUpdate, stopped) {
  const values = Object.create(null);
  for (let n = 0; n < steps.length; n++) {
    if (stopped()) return false;
    const step = steps[n],
      request = items.find((item) => item.id === step.id);
    try {
      if (!request) throw Error("Choose a request");
      onUpdate(n, "Running…");
      const result = await send(request, { ...values });
      if (!result?.pass) throw Error(result?.summary || "Cancelled");
      if (step.key.trim() || step.path.trim()) {
        const key = step.key.trim();
        if (!/^[-a-zA-Z0-9_.]{1,100}$/.test(key))
          throw Error("Enter a valid variable name");
        values[key] = captureValue(result.raw, step.path);
      }
      onUpdate(n, "Passed · " + result.summary);
    } catch (e) {
      onUpdate(n, "Stopped · " + e.message);
      return false;
    }
  }
  return true;
}
