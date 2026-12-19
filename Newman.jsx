import React, { useState } from "react";
export function Newman({ download, copy }) {
  const [report, R] = useState(null),
    [error, E] = useState("");
  const cmd =
    "npx newman@6.2.3 run Relay.postman_collection.json --timeout 60000 --no-insecure-file-read --reporters cli,json --reporter-json-export relay-results.json";
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    R(null);
    E("");
    try {
      if (file.size > 10000000) throw Error();
      const { run } = JSON.parse(await file.text());
      if (
        !Array.isArray(run.executions) ||
        !Array.isArray(run.failures) ||
        !run.stats?.assertions
      )
        throw Error();
      R({
        count: run.executions.length,
        failed: run.failures.length,
        assertions: Number(run.stats.assertions.total),
        rows: run.executions
          .slice(0, 200)
          .map((x, i) => ({
            name: String(x.item?.name || "Request " + (i + 1)),
            status: Number(x.response?.code) || "No response",
            ms: Number(x.response?.responseTime) || 0,
            failed: x.assertions?.filter((v) => v.error).length || 0,
          })),
      });
    } catch {
      E("Choose a Newman JSON report under 10 MB.");
    }
  }
  return (
    <div className="relayPanel">
      <p>
        Run the exported workspace with Postman's Newman runtime on your
        machine. Review every script, URL and payload first. Newman can make
        network requests and read local data. Relay never runs the command
        automatically.
      </p>
      <button className="outline" onClick={download}>
        Export workspace for Newman
      </button>
      <p>
        From the download folder with Node.js installed, run the following
        command. Supply a reviewed environment file with the -e option if
        needed. Private variables, Vault, authorization settings and Relay-only
        checks are excluded.
      </p>
      <code>{cmd}</code>
      <button onClick={() => copy(cmd)}>Copy Newman command</button>
      <label>
        Open Newman results
        <input type="file" accept=".json" onChange={load} />
      </label>
      <small>
        Reports can contain secrets. Only a summary is displayed locally. Do not
        share the raw file.
      </small>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <b>
            {report.count} requests · {report.assertions} assertions ·{" "}
            {report.failed} failures
          </b>
          <div className="relayLog">
            {report.rows.map((v, i) => (
              <div key={i} className="row">
                <span>{v.name}</span>
                <span className="grow" />
                <span>
                  {v.status} · {v.ms} ms · {v.failed} failed checks
                </span>
              </div>
            ))}
          </div>
          {report.count > 200 && <small>Showing the first 200 results.</small>}
        </>
      )}
    </div>
  );
}
