import React, { useState } from "react";
import { Download } from "lucide-react";
import { monitorWorkflow } from "../lib/schedule.js";

function download(text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/yaml" }));
  a.download = "relay-health.yml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Schedule({ r }) {
  const [frequency, F] = useState("daily"),
    [expected, E] = useState(
      /^([2-5]\d\d)$/.test(r?.expected) ? r.expected : "200",
    ),
    [limit, L] = useState("3000");
  let yaml = "",
    error = "";
  try {
    yaml = monitorWorkflow({
      frequency,
      expected: Number(expected),
      limit: Number(limit),
    });
  } catch (e) {
    error = e.message;
  }
  return (
    <div className="relayPanel">
      <p>
        Generate a GitHub Actions workflow for one HTTPS GET per run.
        Downloading files does not activate a schedule. The target comes from a
        repository secret. Request URLs, headers and bodies stay out of the
        export.
      </p>
      <div className="relayFields">
        <label>
          Schedule (UTC)
          <select value={frequency} onChange={(e) => F(e.target.value)}>
            <option value="hourly">Hourly at minute 17</option>
            <option value="daily">Daily at 09:17</option>
            <option value="weekly">Monday at 09:17</option>
          </select>
        </label>
        <label>
          Expected HTTP status
          <input
            type="number"
            min="200"
            max="599"
            value={expected}
            onChange={(e) => E(e.target.value)}
            required
          />
        </label>
        <label>
          Max response time (ms)
          <input
            type="number"
            min="1"
            max="15000"
            value={limit}
            onChange={(e) => L(e.target.value)}
            required
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button
          className="primary"
          disabled={!yaml}
          onClick={() => download(yaml)}
        >
          <Download />
          Download workflow
        </button>
        <a href="/relay-monitor.mjs" download>
          <Download />
          Download monitor script
        </a>
      </div>
      <section>
        <strong>Set up in a trusted repository</strong>
        <ol
          style={{
            lineHeight: 1.65,
            overflowWrap: "anywhere",
            paddingLeft: 20,
          }}
        >
          <li>
            Save <b style={{ display: "inline" }}>relay-monitor.mjs</b> at the
            repository root and{" "}
            <b style={{ display: "inline" }}>
              .github/workflows/relay-health.yml
            </b>{" "}
            in the workflows directory.
          </li>
          <li>
            In Settings → Secrets and variables → Actions, create a repository
            secret named <b style={{ display: "inline" }}>RELAY_HEALTH_URL</b>.
            Enter an authorized public HTTPS health URL without credentials,
            query or fragment.
          </li>
          <li>
            Review both files and commit to the default branch with Actions
            enabled. Select Actions → Relay health check → Run workflow to test
            manually.
          </li>
        </ol>
        <p>
          GitHub controls scheduling and runner usage. Runs can be delayed and
          may use billed minutes. A failed status or slow response marks the job
          as failed. View results and manage notifications on GitHub.
        </p>
      </section>
      {yaml && (
        <details>
          <summary>Preview workflow</summary>
          <code>{yaml}</code>
        </details>
      )}
    </div>
  );
}
