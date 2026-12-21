import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useRef, useState } from "react";
import { Gauge, Download, Square } from "lucide-react";
import { runPerformance, performanceURL } from "../lib/performance-run.js";
import "../styles/performance-run.css";

function target(r) {
  if (r?.method === "GET") {
    try {
      return performanceURL(r.url.split(/[?#]/)[0], location.origin);
    } catch {}
  }
  return location.origin + "/api/demo";
}
function save(report) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  a.download = "relay-performance.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Performance({ r }) {
  const controller = useRef(null);
  const [report, show] = useState(null),
    [error, setError] = useState("");
  useEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
    },
    [],
  );
  const busy = report?.state === "Running",
    stats = report?.summary;
  async function run(e) {
    e.preventDefault();
    if (controller.current) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const c = new AbortController();
    controller.current = c;
    show(null);
    setError("");
    try {
      const url = performanceURL(fields.url, location.origin);
      const settings = {
        url,
        profile: fields.profile,
        users: +fields.users,
        iterations: +fields.iterations,
        expected: +fields.expected,
        limit: +fields.limit,
        maxErrors: +fields.maxErrors,
      };
      if (
        !await confirmDialog(
          "Start " +
            settings.users * settings.iterations +
            " GET requests to " +
            url +
            "? Only test endpoints you are authorized to use.",
        )
      )
        return;
      const result = await runPerformance(settings, c.signal, show);
      if (controller.current === c) show(result);
    } catch (e) {
      if (controller.current === c) setError(e.message);
    } finally {
      controller.current = null;
    }
  }
  const peak = Math.max(1, ...(report?.samples.map((x) => x.ms) || []));
  return (
    <div className="relayPanel relayPerf">
      <p>
        Measure parallel GET requests from this browser. Use Hulak’s demo or a
        loopback server you control. Credentials and redirects are disabled.
        Closing this tool stops the run.
      </p>
      <form onSubmit={run}>
        <fieldset disabled={busy}>
          <label>
            Test URL
            <input name="url" type="url" required defaultValue={target(r)} />
          </label>
          <small>
            Allowed loopback paths include /demo, /api/demo, /health and
            /healthz. No query strings.
          </small>
          <div className="relayFields">
            <label>
              Load profile
              <select name="profile">
                <option value="steady">Steady</option>
                <option value="ramp">Ramp up</option>
              </select>
            </label>
            <label>
              Virtual users
              <input
                type="number"
                name="users"
                min="1"
                max="4"
                defaultValue="2"
                required
              />
            </label>
            <label>
              Requests per user
              <input
                type="number"
                name="iterations"
                min="1"
                max="10"
                defaultValue="3"
                required
              />
            </label>
            <label>
              Expected status
              <input
                type="number"
                name="expected"
                min="200"
                max="599"
                defaultValue="200"
                required
              />
            </label>
            <label>
              Max p95 (ms)
              <input
                type="number"
                name="limit"
                min="1"
                max="5000"
                defaultValue="1000"
                required
              />
            </label>
            <label>
              Max errors (%)
              <input
                type="number"
                name="maxErrors"
                min="0"
                max="100"
                defaultValue="0"
                required
              />
            </label>
          </div>
        </fieldset>
        <small>
          Up to 4 users × 10 requests. Each user pauses 500 ms between requests.
          Ramp up starts one user every 500 ms.
        </small>
        {busy ? (
          <button
            type="button"
            key="stop"
            className="outline"
            onClick={() => controller.current?.abort()}
          >
            <Square />
            Stop test
          </button>
        ) : (
          <button key="start" className="primary">
            <Gauge />
            Start test
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <section>
          <div className="row" aria-live="polite">
            <strong
              className={stats.pass === false ? "bad" : stats.pass ? "GET" : ""}
            >
              {stats.pass === null
                ? report.state
                : stats.pass
                  ? "PASS"
                  : "FAIL"}
            </strong>
            {stats.count} / {report.settings.users * report.settings.iterations}{" "}
            requests · {stats.failures} errors
            <span className="grow" />
            {!busy && (
              <button onClick={() => save(report)}>
                <Download />
                Export JSON
              </button>
            )}
          </div>
          <progress
            aria-label="Test progress"
            max={report.settings.users * report.settings.iterations}
            value={stats.count}
          />
          <div className="perfMetrics">
            {["p50", "p95", "p99"].map((k) => (
              <div key={k}>
                {k}
                <b>{stats[k] === null ? "—" : stats[k] + " ms"}</b>
              </div>
            ))}
            <div>
              Req/s<b>{stats.requestsPerSecond.toFixed(1)}</b>
            </div>
            <div>
              Errors
              <b>
                {stats.errorRate === null
                  ? "—"
                  : stats.errorRate.toFixed(1) + "%"}
              </b>
            </div>
          </div>
          <p>
            Target p95 ≤ {report.settings.limit} ms · Errors ≤{" "}
            {report.settings.maxErrors}% · HTTP {report.settings.expected}.
            Percentiles use completed responses. Network failures, timeouts
            after 5 s and responses over 256 KB count as errors.
          </p>
          <div className="relayLog">
            {report.samples.map((s, i) => (
              <div className="row" key={i}>
                <span>
                  User {s.user} · #{s.iteration}
                </span>
                <span className="perfTrack">
                  <i
                    style={{
                      width: Math.max(1, (s.ms / peak) * 100) + "%",
                      background:
                        s.status === report.settings.expected
                          ? "#078264"
                          : "#d23b47",
                    }}
                  />
                </span>
                <b>{s.status || s.error}</b>
                <span>{s.ms} ms</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
