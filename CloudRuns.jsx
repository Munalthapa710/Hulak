import { confirmDialog } from "./dialogs.js";
import React, { useEffect, useState } from "react";
import { request } from "./Account.jsx";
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
    });
  async function act(action) {
    if (
      action === "run" &&
      !await confirmDialog(
        "Run " +
          settings.users * settings.iterations +
          " GET requests from Vercel now?",
      )
    )
      return;
    if (
      action === "schedule" &&
      !await confirmDialog(
        "Run this test daily on Vercel until removed? This replaces your existing schedule and uses project resources.",
      )
    )
      return;
    B(true);
    E("");
    N("");
    try {
      const next = await request(
        "/api/cloud",
        action ? { action, ...settings } : undefined,
      );
      D(next);
      if (!data && next.schedule) S(next.schedule.settings);
      if (action)
        N(
          action === "schedule"
            ? "Daily schedule saved."
            : action === "remove"
              ? "Daily schedule removed."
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
        private variables. Choose the Relay demo, one of your active GET mocks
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
                <option value="steady">Steady</option>
                <option value="ramp">Ramp up</option>
              </select>
            </label>
            {Object.entries({
              users: "Concurrent users",
              iterations: "Requests each",
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                <select {...field(k)}>
                  {[1, 2, 3, 4].map((n) => (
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
          </div>
          <small>
            {settings.users * settings.iterations} requests per run · 10 manual
            runs per UTC day · 30 seconds between runs
          </small>
          <div className="graphPick">
            <button
              disabled={busy}
              className="primary"
              onClick={() => act("run")}
            >
              Run in cloud
            </button>
            <button
              disabled={busy || !data.enabled}
              className="outline"
              onClick={() => act("schedule")}
            >
              {data.schedule ? "Replace schedule" : "Schedule daily"}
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
              <b>Daily · 03:00–04:00 UTC</b>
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
