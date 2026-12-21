import { check, hash, read, write, token } from "./storage.js";
import { metrics, probe, pause } from "../src/lib/performance-run.js";
import { siteOrigin as host } from "./site.js";
const queue = "cloud/schedules.json";
const day = () => new Date().toISOString().slice(0, 10);
const file = (owner) => "cloud/results/" + owner + ".json";
export async function targets(owner) {
  const records = [{ id: "demo", name: "Hulak demo", url: host + "/api/demo" }];
  for (const m of (await read("mock-index/" + owner + ".json"))?.data || []) {
    if (
      m.expires > Date.now() &&
      m.method === "GET" &&
      /^[a-f0-9]{64}$/.test(m.id)
    )
      records.push({
        id: m.id,
        name: "Mock · " + m.name,
        url: host + "/api/mock?id=" + m.id,
        expires: m.expires,
      });
  }
  // Deployment-operator configuration only. Never accept a host from the client.
  if (
    process.env.RELAY_LOAD_OWNER?.trim() &&
    hash(process.env.RELAY_LOAD_OWNER.trim().toLowerCase()) === owner &&
    process.env.RELAY_LOAD_URL
  ) {
    const url = new URL(process.env.RELAY_LOAD_URL);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      records.push({
        id: hash(url.href),
        name: "Approved · " + url.host,
        url: url.href,
      });
  }
  return records;
}
const everyDay = [0, 1, 2, 3, 4, 5, 6];
export function cloudLimits() {
  function budget(name, fallback, ceiling) {
    const n = Number(process.env["RELAY_CLOUD_" + name]);
    return Number.isInteger(n) && n >= 1 && n <= ceiling ? n : fallback;
  }
  return {
    users: budget("MAX_USERS", 4, 8),
    iterations: budget("MAX_ITERATIONS", 4, 10),
    daily: budget("DAILY_RUNS", 10, 20),
    maxRequests: 40,
  };
}
export function config(body) {
  const limits = cloudLimits();
  const {
    target,
    users,
    iterations,
    expected,
    limit,
    profile,
    maxErrors = 0,
    timeoutMs = 5000,
    pauseMs = 0,
    days = everyDay,
  } = body;
  for (const [value, min, max] of [
    [users, 1, limits.users],
    [iterations, 1, limits.iterations],
    [expected, 200, 599],
    [limit, 1, 5000],
    [maxErrors, 0, 100],
    [timeoutMs, 100, 5000],
    [pauseMs, 0, 1000],
  ])
    check(
      Number.isInteger(value) && value >= min && value <= max,
      400,
      "Invalid cloud settings.",
    );
  check(
    users * iterations <= limits.maxRequests,
    400,
    "Use up to " + limits.maxRequests + " requests per cloud run.",
  );
  check(
    ["steady", "ramp", "spike", "step"].includes(profile),
    400,
    "Invalid profile.",
  );
  check(
    Array.isArray(days) &&
      days.length > 0 &&
      days.length <= 7 &&
      new Set(days).size === days.length &&
      days.every((d) => everyDay.includes(d)),
    400,
    "Select one or more unique weekdays.",
  );
  return {
    target,
    users,
    iterations,
    expected,
    limit,
    profile,
    maxErrors,
    timeoutMs,
    pauseMs,
    days: [...days].sort(),
  };
}
export function cloudDelay(profile, index) {
  if (profile === "ramp") return index * 300;
  if (profile === "step") return Math.floor(index / 2) * 700;
  if (profile === "spike") return index === 0 ? 0 : 1000;
  return 0;
}
export async function mutate(path, fn) {
  for (let i = 0; i < 5; i++) {
    const record = await read(path),
      data = record?.data || {};
    fn(data);
    try {
      await write(path, data, record?.etag);
      return data;
    } catch (e) {
      if (e.status !== 409 || i === 4) throw e;
    }
  }
}
export async function dashboard(owner) {
  const [options, all, results] = await Promise.all([
    targets(owner),
    read(queue),
    read(file(owner)),
  ]);
  const job = all?.data[owner];
  const limits = cloudLimits();
  return {
    limits,
    remaining: Math.max(
      0,
      limits.daily -
        (results?.data.date === day() ? results.data.count || 0 : 0),
    ),
    targets: options.map(({ url, ...v }) => v),
    schedule: job || null,
    enabled: !!process.env.CRON_SECRET,
    history: results?.data.history || [],
  };
}
export async function schedule(owner, settings) {
  if (settings) {
    check(process.env.CRON_SECRET, 503, "Scheduler is not configured.");
    check(
      (await targets(owner)).some((t) => t.id === settings.target),
      400,
      "Choose an available target.",
    );
  }
  await mutate(queue, (jobs) => {
    if (!settings) {
      delete jobs[owner];
      return;
    }
    check(
      jobs[owner] || Object.keys(jobs).length < 6,
      409,
      "No free scheduler slots.",
    );
    jobs[owner] = {
      settings,
      created: Date.now(),
      last: jobs[owner]?.last || null,
    };
  });
}
export async function setPaused(owner, paused) {
  check(typeof paused === "boolean", 400, "Choose pause or resume.");
  if (!paused)
    check(process.env.CRON_SECRET, 503, "Scheduler is not configured.");
  await mutate(queue, (jobs) => {
    check(jobs[owner], 404, "No schedule found.");
    if (!paused) config(jobs[owner].settings);
    jobs[owner].paused = paused;
  });
}
export async function execute(
  owner,
  settings,
  scheduled = false,
  signal = AbortSignal.timeout(22000),
) {
  // Revalidate stored jobs if the deployment operator lowered a budget.
  settings = config(settings);
  const limits = cloudLimits();
  const target = (await targets(owner)).find((t) => t.id === settings.target);
  check(target, 400, "Target unavailable or expired.");
  const id = token(),
    started = new Date().toISOString();
  await mutate(file(owner), (doc) => {
    if (!scheduled) {
      if (doc.date !== day()) {
        doc.date = day();
        doc.count = 0;
      }
      check(
        doc.count < limits.daily && !(doc.next > Date.now()),
        429,
        "Wait 30 seconds between runs. Limit " +
          limits.daily +
          " manual runs per UTC day.",
      );
      doc.count++;
      doc.next = Date.now() + 30000;
    }
    doc.history = [
      { id, started, scheduled, settings, name: target.name, state: "Running" },
      ...(doc.history || []),
    ].slice(0, 20);
  });
  const samples = [],
    start = performance.now();
  async function worker(n) {
    await pause(cloudDelay(settings.profile, n), signal);
    for (let i = 0; i < settings.iterations && !signal.aborted; i++) {
      if (i > 0) await pause(settings.pauseMs, signal);
      if (signal.aborted) break;
      const before = performance.now();
      let result;
      try {
        result = await probe(target.url, signal, settings.timeoutMs);
      } catch {
        result = { status: 0, error: "Timeout or network failure" };
      }
      samples.push({
        ...result,
        user: n + 1,
        iteration: i + 1,
        offsetMs: Math.round(before - start),
        ms: Math.round(performance.now() - before),
      });
    }
  }
  await Promise.all(
    Array.from({ length: settings.users }, (_, i) => worker(i)),
  );
  const state = signal.aborted ? "Timed out" : "Complete";
  const summary = metrics(
    samples,
    settings,
    Math.max(1, Math.round(performance.now() - start)),
    state,
  );
  await mutate(file(owner), (doc) => {
    const row = doc.history.find((r) => r.id === id);
    if (row) Object.assign(row, { state, summary, samples });
  });
  return summary;
}
export async function tick() {
  const today = day(),
    deadline = AbortSignal.timeout(46000);
  const jobs = (await read(queue))?.data || {};
  let completed = 0,
    failed = 0;
  const weekday = new Date(today).getUTCDay();
  const due = (job) =>
    job &&
    !job.paused &&
    job.last !== today &&
    (job.settings.days || everyDay).includes(weekday);
  const owners = Object.keys(jobs).filter((k) => due(jobs[k]));
  async function worker() {
    while (owners.length && !deadline.aborted) {
      const owner = owners.shift(),
        job = jobs[owner];
      try {
        await mutate(queue, (all) => {
          const current = all[owner];
          check(
            due(current) && current.created === job.created,
            409,
            "Already claimed.",
          );
          current.last = today;
        });
        await execute(
          owner,
          job.settings,
          true,
          AbortSignal.any([deadline, AbortSignal.timeout(22000)]),
        );
        completed++;
      } catch (e) {
        if (e.status === 400)
          await mutate(queue, (all) => {
            if (all[owner]?.created === job.created) delete all[owner];
          });
        if (e.status !== 409) failed++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { completed, failed };
}
