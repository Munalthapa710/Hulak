// Relay health monitor. Run with Node.js 24 or newer.
import { pathToFileURL } from "node:url";
export function target(value) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error(
      "Use an HTTP(S) health endpoint without credentials or fragments.",
    );
  return url.href;
}
export async function probe(value, expected = 200, limit = 3000, signal) {
  const url = target(value);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    });
    const ms = Math.round(performance.now() - start);
    await res.body?.cancel();
    return {
      at: new Date().toISOString(),
      status: res.status,
      ms,
      pass: res.status === expected && ms <= limit,
    };
  } catch {
    return {
      at: new Date().toISOString(),
      status: 0,
      ms: Math.round(performance.now() - start),
      pass: false,
    };
  }
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [value, seconds = "60", expected = "200", limit = "3000"] = process.argv
    .slice(2)
    .filter((arg) => arg !== "--once");
  if (
    !value ||
    !Number.isInteger(+seconds) ||
    +seconds < 10 ||
    +seconds > 86400 ||
    !Number.isInteger(+expected) ||
    +expected < 100 ||
    +expected > 599 ||
    !(+limit > 0)
  )
    throw Error(
      "Usage: node relay-monitor.mjs URL [seconds >= 10] [status] [max-ms]",
    );
  const url = target(value);
  const poll = async () => {
    const r = await probe(url, +expected, +limit);
    console.log(JSON.stringify(r));
    if (!r.pass) console.error("Health check failed");
    if (!process.argv.includes("--once")) setTimeout(poll, +seconds * 1000);
    else process.exitCode = r.pass ? 0 : 1;
  };
  await poll();
}
