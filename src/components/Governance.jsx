import React, { useState } from "react";
import { rules, auditSpec, checked } from "../lib/governance.js";
export function Governance({ spec }) {
  const [enabled, S] = useState(Object.keys(rules)),
    [baseline, B] = useState(null),
    [error, E] = useState("");
  let list = [],
    issue;
  try {
    list = auditSpec(spec, baseline?.doc, enabled);
  } catch (e) {
    issue = e.message;
  }
  return (
    <details className="policy">
      <summary>
        API governance ·{" "}
        {issue ? "Review specification" : list.length + " findings"}
      </summary>
      <p>
        Local checks for the current document. Compare a previous contract to
        flag removed routes, lost success codes and new required inputs.
      </p>
      <div className="spec-line">
        {Object.entries(rules).map(([id, name]) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={enabled.includes(id)}
              onChange={(e) =>
                S(
                  e.target.checked
                    ? [...enabled, id]
                    : enabled.filter((v) => v !== id),
                )
              }
            />
            {name}
          </label>
        ))}
      </div>
      <div className="spec-line">
        <label>
          Compare baseline
          <input
            type="file"
            accept=".yaml,.yml,.json"
            onChange={async (e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (!f) return;
              B(null);
              E("");
              try {
                if (f.size > 500000) throw Error("Choose a file under 500 KB.");
                B({ doc: checked(await f.text()), name: f.name });
              } catch (e) {
                E(e.message);
              }
            }}
          />
        </label>
        {baseline && (
          <button onClick={() => B(null)}>Remove {baseline.name}</button>
        )}
      </div>
      {(error || issue) && <p role="alert">{error || issue}</p>}
      {list.length > 0 && (
        <div className="spec-issues">
          {list.slice(0, 100).map((x, i) => (
            <p key={i} className={x.rule === "breaking" ? "bad" : ""}>
              {x.rule === "breaking" ? "Breaking change · " : ""}
              {x.at} · {x.message}
            </p>
          ))}
        </div>
      )}
      <small>
        Run all checks in CI with npm run lint:api -- current.yaml previous.yaml
      </small>
    </details>
  );
}
