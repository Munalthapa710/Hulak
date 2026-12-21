import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useState } from "react";
import { request } from "./Account.jsx";
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const allDays = dayNames.map((_, index) => index);
const dayLabel = (days = allDays) =>
  days.length === 7
    ? "Daily"
    : days
        .slice()
        .sort()
        .map((n) => dayNames[n])
        .join(", ");
const profiles = {
  steady: ["Steady", "All users start together."],
  ramp: ["Ramp up", "Start one more user every 300 ms."],
  step: ["Step", "Start a pair of users every 700 ms."],
  spike: [
    "Spike",
    "Start one user, then all remaining users one second later.",
  ],
};
export function CloudRuns({ user, login }) {
  const [data, D] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [notice, N] = useState(""),
    [settings, S] = useState({
      target: "demo",
      users: 2,
      iterations: 2,
      profile: "steady",
      expected: 200,
      limit: 3000,
      maxErrors: 0,
      timeoutMs: 5000,
      pauseMs: 0,
      days: allDays,
    });
  const count = settings.users * settings.iterations;
  const daily = settings.days.length === 7;
  async function act(action) {
    if (
      action === "run" &&
      !(await confirmDialog(
        "Run " +
          settings.users * settings.iterations +
          " GET requests from Vercel now?",
      ))
    )
      return;
    if (
      action === "schedule" &&
      !(await confirmDialog(
        "Schedule " +
          count +
          " GET requests on Vercel at 03:00–04:00 UTC (" +
          dayLabel(settings.days) +
          ")? This replaces your existing schedule and uses project resources.",
      ))
    )
      return;
    B(true);
    E("");
    N("");
    try {
      const next = await request(
        "/api/cloud",
        action === "paused"
          ? { action, paused: !data.schedule.paused }
          : action
            ? {
                ...settings,
                action,
                days: action === "schedule" ? settings.days : allDays,
              }
            : undefined,
      );
      D(next);
      if (!data)
        S((prev) =>
          next.schedule
            ? { ...prev, ...next.schedule.settings }
            : {
                ...prev,
                users: Math.min(prev.users, next.limits.users),
                iterations: Math.min(prev.iterations, next.limits.iterations),
              },
        );
      if (action)
        N(
          action === "schedule"
            ? daily
              ? "Daily schedule saved."
              : "Schedule saved."
            : action === "paused"
              ? next.schedule.paused
                ? "Schedule paused."
                : "Schedule resumed."
              : action === "remove"
                ? (data.schedule.settings.days || allDays).length === 7
                  ? "Daily schedule removed."
                  : "Schedule removed."
                : "Cloud run finished.",
        );
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (user) act();
  }, []);
  if (!user)
    return (
      <div className="relayPanel">
        <p>
          Sign in to run tests on Vercel, schedule daily checks and review your
          private reports.
        </p>
        <button className="primary" onClick={login}>
          Open account
        </button>
      </div>
    );
  function field(name) {
    return {
      value: settings[name],
      onChange: (e) =>
        S({
          ...settings,
          [name]: ["target", "profile"].includes(name)
            ? e.target.value
            : Number(e.target.value),
        }),
    };
  }
  function download(row) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(row, null, 2)], { type: "application/json" }),
    );
    a.download = "relay-cloud-" + row.started.slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="relayPanel">
      <p>
        Vercel runs concurrent GET requests without cookies, redirects or
        private variables. Choose the Hulak demo, one of your active GET mocks
        or an operator-approved endpoint.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <small role="status">{notice}</small>}
      {busy && <p role="status">Working…</p>}
      {data && (
        <>
          <label>
            Cloud target
            <select {...field("target")}>
              {data.targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="relayFields">
            <label>
              Cloud profile
              <select {...field("profile")}>
                {Object.entries(profiles).map(([value, [name]]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {Object.entries({
              users: "Concurrent users",
              iterations: "Requests each",
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                <select {...field(k)}>
                  {Array.from(
                    { length: data.limits[k] },
                    (_, index) => index + 1,
                  ).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Expected HTTP status
              <input type="number" min={200} max={599} {...field("expected")} />
            </label>
            <label>
              p95 budget (ms)
              <input type="number" min={1} max={5000} {...field("limit")} />
            </label>
            <label>
              Allowed errors (%)
              <input type="number" min={0} max={100} {...field("maxErrors")} />
            </label>
            <label>
              Per-request timeout (ms)
              <input
                type="number"
                min={100}
                max={5000}
                {...field("timeoutMs")}
              />
            </label>
            <label>
              Wait between requests (ms)
              <input type="number" min={0} max={1000} {...field("pauseMs")} />
            </label>
          </div>
          <small>
            {profiles[settings.profile][1]} {count} requests per run ·{" "}
            {data.remaining} of {data.limits.daily} manual runs left today (UTC)
            · 30 seconds between runs · 22 second run timeout
          </small>
          {count > data.limits.maxRequests && (
            <p role="alert">
              Reduce users or iterations to stay within{" "}
              {data.limits.maxRequests} requests.
            </p>
          )}
          <section>
            <b>Schedule · 03:00–04:00 UTC</b>
            <div className="graphPick">
              {Object.entries({
                Daily: allDays,
                Weekdays: [1, 2, 3, 4, 5],
                Weekends: [0, 6],
              }).map(([label, days]) => (
                <button
                  type="button"
                  key={label}
                  className="outline"
                  disabled={busy}
                  onClick={() => S({ ...settings, days })}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {dayNames.map((name, index) => {
                const checked = settings.days.includes(index);
                return (
                  <label
                    key={name}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ width: "auto" }}
                      checked={checked}
                      disabled={busy}
                      onChange={() =>
                        S({
                          ...settings,
                          days: checked
                            ? settings.days.filter((n) => n !== index)
                            : [...settings.days, index],
                        })
                      }
                    />
                    {name}
                  </label>
                );
              })}
            </div>
            {!settings.days.length && (
              <small>Select at least one day to schedule a run.</small>
            )}
          </section>
          <div className="graphPick">
            <button
              disabled={
                busy || !data.remaining || count > data.limits.maxRequests
              }
              className="primary"
              onClick={() => act("run")}
            >
              Run in cloud
            </button>
            <button
              disabled={
                busy ||
                !data.enabled ||
                !settings.days.length ||
                count > data.limits.maxRequests
              }
              className="outline"
              onClick={() => act("schedule")}
            >
              {data.schedule
                ? "Replace schedule"
                : daily
                  ? "Schedule daily"
                  : "Save schedule"}
            </button>
            <button disabled={busy} onClick={() => act()}>
              Refresh reports
            </button>
          </div>
          {!data.enabled && (
            <small>Scheduling needs CRON_SECRET in production.</small>
          )}
          {data.schedule && (
            <section>
              <b>
                {data.schedule.paused ? "Paused · " : ""}
                {dayLabel(data.schedule.settings.days)} · 03:00–04:00 UTC
              </b>
              <p>
                {data.targets.find(
                  (t) => t.id === data.schedule.settings.target,
                )?.name || "Target expired"}{" "}
                · {data.schedule.settings.users} users ×{" "}
                {data.schedule.settings.iterations} requests ·{" "}
                {data.schedule.settings.profile} · HTTP{" "}
                {data.schedule.settings.expected} · p95 ≤{" "}
                {data.schedule.settings.limit} ms
              </p>
              <button
                className="outline"
                disabled={busy}
                onClick={() => act("paused")}
              >
                {data.schedule.paused ? "Resume schedule" : "Pause schedule"}
              </button>
              <button
                disabled={busy}
                className="outline"
                onClick={() => act("remove")}
              >
                Remove schedule
              </button>
            </section>
          )}
          <section>
            <b>Recent runs · {data.history.length}</b>
            {!data.history.length && (
              <p>
                Completed runs will show latency, throughput and failures here.
              </p>
            )}
            {data.history.map((row) => (
              <section key={row.id}>
                <small>
                  {new Date(row.started).toLocaleString()} ·{" "}
                  {row.scheduled ? "Scheduled" : "Manual"} · {row.name}
                </small>
                <strong>
                  {row.summary?.pass === true
                    ? "PASS"
                    : row.summary?.pass === false
                      ? "FAIL"
                      : row.state}
                </strong>
                {row.summary && (
                  <>
                    <p>
                      {row.summary.count} requests · {row.summary.failures}{" "}
                      errors · {row.summary.requestsPerSecond.toFixed(2)} req/s
                    </p>
                    <small>
                      {row.settings.profile} · {row.settings.users} users ·{" "}
                      {row.summary.elapsedMs} ms ·{" "}
                      {row.summary.errorRate?.toFixed(1) ?? "—"}% errors
                    </small>
                    <div className="relayFields">
                      {["p50", "p95", "p99"].map((k) => (
                        <code key={k}>
                          {k} · {row.summary[k] ?? "—"} ms
                        </code>
                      ))}
                    </div>
                    <button onClick={() => download(row)}>
                      Download report
                    </button>
                  </>
                )}
              </section>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
