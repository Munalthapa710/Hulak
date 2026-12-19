import React, { useState } from "react";
import { field, sourceFor, isArmed, armScript } from "./scripting.js";
import "./scripting.css";
const snippets = {
  pre: 'pm.variables.set("requestId", crypto.randomUUID());',
  post: 'pm.test("Successful response", () => {\n  pm.response.to.have.status(200);\n});',
};
export function Scripts({ r, change, view }) {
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
        <button
          className={enabled ? "outline" : "primary"}
          disabled={!source.trim()}
          onClick={() => {
            if (
              !enabled &&
              !confirm(
                "Allow this script once on the next send within five minutes? It can read current variables" +
                  (phase === "post" ? " and the response" : "") +
                  " and change variable values. Only run code you trust.",
              )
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
      <p>
        Review before enabling. Saved scripts are visible to teammates. Use
        pm.variables.get/set, pm.response.json(), pm.test and pm.expect. Runner
        scripts can read pm.iterationData.get("id") and pm.info.iteration. Each
        approval covers one send only. Network access is blocked. Limit 1.5
        seconds.
      </p>
    </div>
  );
}
