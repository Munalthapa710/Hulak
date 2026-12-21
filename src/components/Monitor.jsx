import React, { useState, useEffect } from "react";
import { monitorURL, checkEndpoint, summarize } from "../lib/monitoring.js";
import { Download, Activity } from "lucide-react";
export function useMonitor() {
  const [config, set] = useState(null),
    [samples, record] = useState([]);
  useEffect(() => {
    if (!config) return;
    const c = new AbortController();
    let timer;
    async function poll() {
      const sample = await checkEndpoint(config, c.signal);
      if (c.signal.aborted) return;
      record((prev) => [sample, ...prev].slice(0, 120));
      timer = setTimeout(poll, config.interval * 1000);
    }
    poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [config]);
  return {
    config,
    samples,
    start(c) {
      record([]);
      set(c);
    },
    stop() {
      set(null);
    },
  };
}
export function Monitor({ monitor, r }) {
  const { config, start, stop, samples } = monitor;
  const [error, E] = useState("");
  const { uptime, p95 } = summarize(samples);
  const initial =
    r.method === "GET" && !r.url.includes("{{") ? r.url.split(/[?#]/)[0] : "";
  return (
    <div className="relayPanel">
      <p>
        Check a public GET endpoint while Hulak is open. Checks omit cookies and
        credentials. Browser background throttling and CORS can affect results.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const f = Object.fromEntries(new FormData(e.currentTarget));
            const url = monitorURL(f.url);
            start({
              url,
              status: +f.status,
              limit: +f.limit,
              interval: +f.interval,
            });
            E("");
          } catch (e) {
            E(e.message);
          }
        }}
      >
        <label>
          Health URL
          <input
            name="url"
            type="url"
            required
            defaultValue={config?.url || initial}
            disabled={!!config}
            placeholder="https://example.com/health"
          />
        </label>
        <div className="relayFields">
          <label>
            Interval
            <select
              name="interval"
              defaultValue={config?.interval || 60}
              disabled={!!config}
            >
              {[10, 30, 60, 300, 900].map((n) => (
                <option key={n} value={n}>
                  {n} s
                </option>
              ))}
            </select>
          </label>
          <label>
            Expected status
            <input
              name="status"
              type="number"
              required
              min="100"
              max="599"
              defaultValue={config?.status || 200}
              disabled={!!config}
            />
          </label>
          <label>
            Max time (ms)
            <input
              name="limit"
              type="number"
              min="1"
              max="15000"
              required
              defaultValue={config?.limit || 3000}
              disabled={!!config}
            />
          </label>
        </div>
        {config ? (
          <button type="button" key="stop" className="outline" onClick={stop}>
            Stop monitoring
          </button>
        ) : (
          <button key="start" className="primary">
            <Activity />
            Start monitoring
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {samples.length > 0 && (
        <>
          <strong>
            {uptime}% passed · p95 {p95 ?? "—"} ms · {samples.length} checks
          </strong>
          <div className="relayBars">
            {[...samples].reverse().map((s) => (
              <i
                key={s.at}
                title={s.status + " · " + s.ms + " ms"}
                style={{
                  background: s.pass ? "#078264" : "#d23b47",
                  height: Math.min(52, 12 + s.ms / 40),
                }}
              />
            ))}
          </div>
          <div className="relayLog">
            {samples.map((s) => (
              <div key={s.at} className="row">
                <b className={s.pass ? "GET" : "bad"}>
                  {s.pass ? "PASS" : "FAIL"}
                </b>
                {new Date(s.at).toLocaleTimeString()}
                <span className="grow" />
                {s.status || "Network / CORS"} · {s.ms} ms
              </div>
            ))}
          </div>
        </>
      )}
      <details>
        <summary>Run with the browser closed</summary>
        <p>
          Download the Node.js 24 monitor and keep it running on your machine.
          Replace the example with a trusted health URL. Logs are written to the
          terminal.
        </p>
        <code>
          node relay-monitor.mjs https://example.com/health 60 200 3000
        </code>
        <a href="/relay-monitor.mjs" download>
          <Download /> Download monitor
        </a>
      </details>
    </div>
  );
}
