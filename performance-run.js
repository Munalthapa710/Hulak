const loopback = ["localhost", "127.0.0.1", "[::1]"];
export function performanceURL(input, origin) {
  const url = new URL(input);
  const local =
    loopback.includes(url.hostname) &&
    ["/demo", "/health", "/healthz", "/api/demo"].includes(url.pathname);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !(local || (url.origin === origin && url.pathname === "/api/demo"))
  )
    throw Error(
      "Use Relay’s /api/demo or a loopback /demo, /api/demo, /health or /healthz URL without credentials, queries or fragments.",
    );
  return url.href;
}

export function metrics(samples, settings, elapsedMs, state) {
  const times = samples
    .filter((x) => x.status)
    .map((x) => x.ms)
    .sort((a, b) => a - b);
  const percentile = (p) => times[Math.ceil(times.length * p) - 1] ?? null;
  const failures = samples.filter((s) => s.status !== settings.expected).length;
  const count = samples.length;
  const errorRate = count ? (failures * 100) / count : null;
  const p95 = percentile(0.95);
  return {
    count,
    failures,
    errorRate,
    elapsedMs,
    requestsPerSecond: elapsedMs > 0 ? (count * 1000) / elapsedMs : 0,
    p50: percentile(0.5),
    p95,
    p99: percentile(0.99),
    pass:
      state === "Complete"
        ? p95 !== null &&
          p95 <= settings.limit &&
          errorRate <= settings.maxErrors
        : null,
  };
}

export function pause(ms, signal) {
  if (signal.aborted || ms === 0) return;
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

export async function probe(url, signal, timeoutMs = 5000) {
  const response = await fetch(url, {
    method: "GET",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  });
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 262144) {
          await reader.cancel();
          return { status: 0, error: "Response over 256 KB" };
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
  return { status: response.status };
}

export async function runPerformance(
  input,
  signal,
  update,
  origin = location.origin,
) {
  const url = performanceURL(input.url, origin);
  const { users, iterations, profile, expected, limit, maxErrors } = input;
  const settings = { users, iterations, profile, expected, limit, maxErrors };
  for (const [key, min, max] of [
    ["users", 1, 4],
    ["iterations", 1, 10],
    ["expected", 200, 599],
    ["limit", 1, 5000],
    ["maxErrors", 0, 100],
  ]) {
    if (
      !Number.isInteger(settings[key]) ||
      settings[key] < min ||
      settings[key] > max
    )
      throw Error("Invalid " + key + " setting.");
  }
  if (!["steady", "ramp"].includes(profile))
    throw Error("Unknown load profile.");
  const started = new Date().toISOString(),
    start = performance.now(),
    samples = [];
  const report = (state) => ({
    started,
    state,
    settings,
    samples: [...samples],
    summary: metrics(
      samples,
      settings,
      Math.max(1, Math.round(performance.now() - start)),
      state,
    ),
  });
  update(report("Running"));
  async function worker(index) {
    if (profile === "ramp") await pause(index * 500, signal);
    for (let i = 0; i < iterations && !signal.aborted; i++) {
      if (i > 0) await pause(500, signal);
      if (signal.aborted) return;
      const before = performance.now();
      let outcome;
      try {
        outcome = await probe(url, signal);
      } catch (e) {
        outcome = {
          status: 0,
          error: e.name === "TimeoutError" ? "Timeout" : "Network or CORS",
        };
      }
      if (signal.aborted) return;
      samples.push({
        user: index + 1,
        iteration: i + 1,
        offsetMs: Math.round(before - start),
        ms: Math.round(performance.now() - before),
        ...outcome,
      });
      update(report("Running"));
    }
  }
  await Promise.all(Array.from({ length: users }, (_, i) => worker(i)));
  return report(signal.aborted ? "Cancelled" : "Complete");
}
