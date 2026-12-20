import { confirmDialog } from "./dialogs.js";
import React, { useState } from "react";
import { field, sourceFor, isArmed, armScript } from "./scripting.js";
import "./scripting.css";
const snippets = {
  pre: 'pm.variables.set("requestId", crypto.randomUUID());',
  post: 'pm.test("Successful response", () => {\n  pm.response.to.have.status(200);\n});',
};
export function Scripts({ r, change, view, copy }) {
  const [phase, set] = useState("pre");
  const [, refresh] = useState(0);
  const source = sourceFor(r, phase);
  const enabled = isArmed(r, phase);
  function edit(value) {
    armScript(r, phase, false);
    change({ [field(phase)]: value });
  }
  return (
    <div className="relay-script">
      <div className="relay-script-row">
        <div className="switch">
          {["pre", "post"].map((p) => (
            <button
              key={p}
              className={phase === p ? "on" : ""}
              onClick={() => set(p)}
            >
              {p === "pre" ? "Pre-request" : "Post-response"}
            </button>
          ))}
        </div>
        {!view && (
          <button
            onClick={() =>
              edit(source + (source ? "\n" : "") + snippets[phase])
            }
          >
            Insert example
          </button>
        )}
        {!view && phase === "post" && (
          <button
            onClick={() =>
              edit(
                source +
                  (source ? "\n" : "") +
                  'const payload = pm.response.json();\npm.visualizer.set("<table>{{#each rows}}<tr><td>{{@index}}</td><td>{{this.name}}</td></tr>{{/each}}</table>", {rows: Array.isArray(payload) ? payload : payload.data || [payload]});',
              )
            }
          >
            Insert visualizer
          </button>
        )}
        <button
          className={enabled ? "outline" : "primary"}
          disabled={!source.trim()}
          onClick={async () => {
            if (
              !enabled &&
              !(await confirmDialog(
                "Allow this script once on the next send within five minutes? It can read current variables" +
                  (phase === "post" ? " and the response" : "") +
                  " and change session variables, outgoing headers or the order of a run. Only run code you trust.",
              ))
            )
              return;
            armScript(r, phase, !enabled);
            refresh((v) => v + 1);
          }}
        >
          {enabled ? "Disarm" : "Enable once"}
        </button>
      </div>
      <textarea
        value={source}
        readOnly={view}
        aria-label={
          phase === "pre" ? "Pre-request script" : "Post-response script"
        }
        placeholder={snippets[phase]}
        spellCheck={false}
        maxLength={20000}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="relay-script-row">
        <button className="outline" onClick={() => copy(r.id)}>
          Copy request ID
        </button>
        <button
          onClick={() =>
            copy("await pm.execution.runRequest(" + JSON.stringify(r.id) + ");")
          }
        >
          Copy runRequest snippet
        </button>
      </div>
      <p>
        Review before enabling. Saved scripts are visible to teammates. Use Chai
        assertions, JSON Schema, pm.test, pm.iterationData and pm.info. Use
        pm.variables for the current run and pm.environment,
        pm.collectionVariables or pm.globals for private session changes.
        Pre-request scripts can edit headers or skip a send. Approve a script
        once here or review scripts for one collection run. The runner can opt
        into bounded repeats. Each pm.sendRequest or pm.execution.runRequest
        needs separate approval. Saved requests use their ID and omit inherited
        authorization and child scripts. Only bundled packages are available.
      </p>
    </div>
  );
}
