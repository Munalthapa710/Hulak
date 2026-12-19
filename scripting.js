import { captureValue } from "./assertions.js";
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
  return runScript(sourceFor(r, phase), {
    ...context,
    request: { method: r.method, name: r.name, id: r.id },
    eventName: phase === "pre" ? "prerequest" : "test",
  });
}
function output(data) {
  if (data?.error) throw Error(String(data.error).slice(0, 300));
  if (
    !data?.variables ||
    !Array.isArray(data.tests) ||
    !Array.isArray(data.logs)
  )
    throw Error("Invalid script output");
  const variables = Object.entries(data.variables);
  if (
    variables.length > 50 ||
    variables.some(
      ([k, v]) =>
        !/^[-a-zA-Z0-9_.]{1,100}$/.test(k) ||
        typeof v !== "string" ||
        v.length > 8192,
    )
  )
    throw Error("Invalid variable name or size");
  return {
    variables: Object.fromEntries(variables),
    tests: data.tests.slice(0, 50).map((t) => ({
      pass: t.pass === true,
      name: String(t.name).slice(0, 128),
      error: String(t.error || "").slice(0, 256),
    })),
    logs: data.logs.slice(0, 50).map((line) => String(line).slice(0, 512)),
  };
}
export async function runScript(source, context = {}) {
  if (!source?.trim()) return blank();
  if (typeof document === "undefined")
    throw Error("Scripts run only in a browser");
  if (source.length > 20000) throw Error("Script exceeds 20,000 characters");
  const iframe = document.createElement("iframe");
  iframe.hidden = true;
  iframe.sandbox = "allow-scripts";
  iframe.referrerPolicy = "no-referrer";
  iframe.src = "/relay-sandbox.html";
  const channel = new MessageChannel();
  let timer;
  try {
    const data = await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(Error("Script sandbox did not respond")),
        6000,
      );
      channel.port1.onmessage = (e) => resolve(e.data);
      iframe.onload = () => {
        try {
          iframe.contentWindow.postMessage({ source, context }, "*", [
            channel.port2,
          ]);
        } catch {
          reject(Error("Unable to start script"));
        }
      };
      document.body.append(iframe);
    });
    return output(data);
  } finally {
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
