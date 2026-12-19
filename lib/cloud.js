import { check, hash, read, write, token } from "./storage.js";
import { metrics, probe } from "../performance-run.js";
const host = "https://relay-api-lab-7c26.vercel.app";
const queue = "cloud/schedules.json";
const day = () => new Date().toISOString().slice(0, 10);
const file = (owner) => "cloud/results/" + owner + ".json";
export async function targets(owner) {
  const records = [{ id: "demo", name: "Relay demo", url: host + "/api/demo" }];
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
export function config(body) {
  const { target, users, iterations, expected, limit, profile } = body;
  for (const [value, min, max] of [
    [users, 1, 4],
    [iterations, 1, 4],
    [expected, 200, 599],
    [limit, 1, 5000],
  ])
    check(
      Number.isInteger(value) && value >= min && value <= max,
      400,
      "Invalid cloud settings.",
    );
  check(["steady", "ramp"].includes(profile), 400, "Invalid profile.");
  return { target, users, iterations, expected, limit, profile, maxErrors: 0 };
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
  return {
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
export async function execute(
  owner,
  settings,
  scheduled = false,
  signal = AbortSignal.timeout(22000),
) {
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
        doc.count < 10 && !(doc.next > Date.now()),
        429,
        "Wait 30 seconds between runs. Limit 10 manual runs per UTC day.",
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
    if (settings.profile === "ramp" && n)
      await new Promise((resolve) => setTimeout(resolve, n * 300));
    for (let i = 0; i < settings.iterations && !signal.aborted; i++) {
      const before = performance.now();
      let result;
      try {
        result = await probe(target.url, signal);
      } catch {
        result = { status: 0, error: "Timeout or network failure" };
      }
      samples.push({
        ...result,
        user: n + 1,
        iteration: i + 1,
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
  const owners = Object.keys(jobs).filter((k) => jobs[k].last !== today);
  async function worker() {
    while (owners.length && !deadline.aborted) {
      const owner = owners.shift(),
        job = jobs[owner];
      try {
        await mutate(queue, (all) => {
          const current = all[owner];
          check(
            current &&
              current.created === job.created &&
              current.last !== today,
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
