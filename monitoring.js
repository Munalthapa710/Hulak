export function monitorURL(input) {
  if (!input || input.includes("{{"))
    throw Error("Enter a resolved public health URL.");
  const url = new URL(input);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error("Use an HTTP(S) URL without credentials or fragments.");
  return url.href;
}
export function summarize(samples) {
  const up = samples.filter((s) => s.pass).length;
  const ms = samples
    .filter((s) => s.status)
    .map((s) => s.ms)
    .sort((a, b) => a - b);
  return {
    uptime: samples.length
      ? Math.round((up * 1000) / samples.length) / 10
      : null,
    p95: ms.length ? ms[Math.ceil(ms.length * 0.95) - 1] : null,
  };
}
export async function checkEndpoint(config, signal) {
  const start = performance.now();
  try {
    const res = await fetch(monitorURL(config.url), {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    const ms = Math.round(performance.now() - start);
    await res.body?.cancel();
    return {
      at: Date.now(),
      status: res.status,
      ms,
      pass: res.status === config.status && ms <= config.limit,
    };
  } catch {
    return {
      at: Date.now(),
      status: 0,
      ms: Math.round(performance.now() - start),
      pass: false,
    };
  }
}
