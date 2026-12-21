import React, { useRef, useState } from "react";
import { Package, Code2, Ellipsis } from "lucide-react";
import { field, sourceFor, armScript } from "../lib/scripting.js";
import "../styles/scripting.css";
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
  const lines = useRef(null);
  const toolbar = useRef(null);
  React.useEffect(() => {
    function dismiss(event) {
      for (const menu of toolbar.current?.querySelectorAll("details[open]") ?? []) {
        if (!menu.contains(event.target)) menu.open = false;
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  const source = sourceFor(r, phase);
  function edit(value) {
    armScript(r, phase, false);
    change({ [field(phase)]: value });
  }
  return (
    <div className="relay-script">
      <nav className="scriptPhases" aria-label="Script phase">
        {["pre", "post"].map((p) => (
          <button
            key={p}
            type="button"
            aria-label={p === "pre" ? "Pre-request" : "Post-response"}
            aria-pressed={phase === p}
            className={phase === p ? "selected" : ""}
            onClick={() => {
              if (lines.current) lines.current.style.transform = "";
              set(p);
            }}
          >
            {p === "pre" ? "Before request" : "After response"}
            {!!sourceFor(r, p).trim() && <i aria-label="Contains script" />}
          </button>
        ))}
      </nav>
      <div className="scriptMain">
        <div className="scriptCode">
          <div className="scriptLines" aria-hidden="true"><div ref={lines}>
            {Array.from({ length: source.split("\n").length }, (_, i) => <div key={i}>{i + 1}</div>)}
          </div></div>
          <textarea
            key={phase}
            value={source}
            readOnly={view}
            aria-label={phase === "pre" ? "Pre-request script" : "Post-response script"}
            placeholder={snippets[phase]}
            spellCheck={false}
            wrap="off"
            maxLength={20000}
            onScroll={(e) => { if (lines.current) lines.current.style.transform = `translateY(${-e.currentTarget.scrollTop}px)`; }}
            onChange={(e) => edit(e.target.value)}
          />
        </div>
        <div
          className="scriptToolbar"
          ref={toolbar}
          onKeyDown={(event) => {
            const menu = event.target.closest("details[open]");
            if (event.key === "Escape" && menu) {
              event.stopPropagation();
              menu.open = false;
              menu.querySelector("summary").focus();
            }
          }}
          onClick={(event) => {
            const menu = event.target.closest("button")?.closest("details");
            if (menu) {
              menu.open = false;
              menu.querySelector("summary").focus();
            }
          }}
        >
          <details className="scriptMenu">
            <summary><Package aria-hidden="true" /> Packages</summary>
            <div className="scriptMenuPanel scriptHelp">
              <strong>Available packages</strong>
              <p>Use pm.require with lodash, moment, uuid, chai, semver, yaml, papaparse, fast-xml-parser, buffer and events.</p>
              <p>Offline helpers include path, querystring, timers, URL, URLSearchParams, assert, atob, btoa, XML and CSV parsing. Scripts cannot install packages.</p>
            </div>
          </details>
          {!view && <label className="scriptSnippets"><Code2 aria-hidden="true" />
            <select aria-label="Insert script snippet" value="" onChange={(e) => {
              const code = e.target.value;
              if (code) edit(source + (source ? "\n" : "") + code);
            }}>
              <option value="" disabled>Snippets</option>
              {Object.entries({ ...phaseRecipes[phase], ...recipes }).map(([label, code]) => <option key={label} value={code}>{label}</option>)}
            </select>
          </label>}
          <details className="scriptMenu">
            <summary aria-label="More script actions"><Ellipsis aria-hidden="true" /></summary>
            <div className="scriptMenuPanel scriptActions">
              {!view && <button onClick={() => edit(source + (source ? "\n" : "") + snippets[phase])}>Insert example</button>}
              {!view && phase === "post" && <button onClick={() => edit(source + (source ? "\n" : "") + 'const payload = pm.response.json();\npm.visualizer.set("<table>{{#each rows}}<tr><td>{{@index}}</td><td>{{this.name}}</td></tr>{{/each}}</table>", {rows: Array.isArray(payload) ? payload : payload.data || [payload]});')}>Insert visualizer</button>}
              <button onClick={() => copy(r.id)}>Copy request ID</button>
              <button onClick={() => copy("await pm.execution.runRequest(" + JSON.stringify(r.id) + ");")}>Copy runRequest snippet</button>
              <p>Review scripts before sending. Saved and shared scripts require confirmation. Secondary requests require separate approval.</p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
