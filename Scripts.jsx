import { confirmDialog } from "./dialogs.js";
import React, { useState } from "react";
import { field, sourceFor, isArmed, armScript } from "./scripting.js";
import "./scripting.css";
const snippets = {
  pre: 'pm.variables.set("requestId", crypto.randomUUID());',
  post: 'pm.test("Successful response", () => {\n  pm.response.to.have.status(200);\n});',
};
const recipes = {
  "Generate test data":
    'pm.variables.set("name", pm.variables.replaceIn("{{$randomFullName}}"));',
  "Set an environment variable": 'pm.environment.set("value", "example");',
  "Set a collection variable":
    'pm.collectionVariables.set("value", "example");',
  "Load a package":
    'const lodash = pm.require("npm:lodash@^4");\nconsole.log(lodash.sum([2, 3]));',
  "Inspect request path": 'console.log(pm.execution.location.join(" / "));',
  "Send another request":
    'const next = await pm.execution.runRequest("request-id");\npm.test("Second request succeeds", () => next.to.be.success);',
  "Stop a collection run": "pm.execution.setNextRequest(null);",
};
const phaseRecipes = {
  pre: {
    "Add a header":
      'pm.request.headers.upsert({key:"X-Trace", value:pm.variables.replaceIn("{{$guid}}")});',
    "Skip a request":
      'if (pm.variables.get("skip") === "true") pm.execution.skipRequest();',
  },
  post: {
    "Response time":
      'pm.test("Under 500 ms", () => pm.expect(pm.response.responseTime).to.be.below(500));',
    "JSON value":
      'pm.test("Has an ID", () => pm.response.to.have.jsonBody("id"));',
    "JSON schema":
      'pm.test("JSON object", () => pm.response.to.have.jsonSchema({type:"object"}));',
    "Response header":
      'pm.test("JSON content", () => pm.response.to.have.header("Content-Type", /json/i));',
    "Capture an ID": 'pm.collectionVariables.set("id", pm.response.json().id);',
  },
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
          <select
            aria-label="Insert script snippet"
            value=""
            onChange={(e) => {
              const code = e.target.value;
              if (code) edit(source + (source ? "\n" : "") + code);
            }}
          >
            <option value="" disabled>
              Snippets
            </option>
            {Object.entries({ ...phaseRecipes[phase], ...recipes }).map(
              ([label, code]) => (
                <option key={label} value={code}>
                  {label}
                </option>
              ),
            )}
          </select>
        )}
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
        needs separate approval, up to ten per phase. Saved requests use their
        ID and omit inherited authorization and child scripts.
      </p>
      <details>
        <summary>Available packages</summary>
        <p>
          Use pm.require with npm names and compatible version ranges for
          lodash, moment, uuid, chai, semver, yaml, papaparse, fast-xml-parser,
          buffer and events.
        </p>
        <p>
          Offline helpers include path, querystring, timers, URL and
          URLSearchParams from url, assert, atob, btoa, XML parsing with xml2js
          and synchronous CSV parsing. Scripts cannot install packages.
        </p>
      </details>
    </div>
  );
}
