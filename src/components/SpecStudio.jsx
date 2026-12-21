import { confirmDialog } from "../lib/dialogs.js";
import React, { useState, useMemo, useRef } from "react";
import { Governance } from "./Governance.jsx";
import { Download, Upload, Save, FileCode2 } from "lucide-react";
import { fromOpenApi } from "../lib/openapi.js";
import {
  parseSpec,
  formatSpec,
  inspectSpec,
  generateSpec,
  validateResponse,
} from "../lib/spec-studio.js";
import "../styles/spec-studio.css";

const example = `openapi: 3.1.0
info:
  title: Example API
  version: 1.0.0
paths:
  /users:
    get:
      operationId: listUsers
      summary: List users
      responses:
        '200':
          description: User list
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    type: array
                    items:
                      type: object
                      required: [id]
                      properties:
                        id: {type: integer}
`;

export function SpecStudio({ items, r, result, onImport, view, storageKey }) {
  const key = storageKey + ":openapi-draft";
  const [saved, save] = useState(() => localStorage.getItem(key));
  const [source, edit] = useState(saved ?? example);
  const [selected, choose] = useState(0);
  const [note, N] = useState(""),
    [error, E] = useState("");
  const [shape, S] = useState(false);
  const file = useRef();
  const { spec, errors, warnings, operations, schemas } = useMemo(() => {
    try {
      const spec = parseSpec(source);
      return { spec, ...inspectSpec(spec) };
    } catch (e) {
      return { errors: [e.message], warnings: [], operations: [], schemas: [] };
    }
  }, [source]);
  const current = schemas[selected];
  function clean() {
    N("");
    E("");
  }
  function replace(value) {
    clean();
    edit(value);
    choose(0);
  }
  async function handle(fn) {
    clean();
    try {
      await fn();
    } catch (e) {
      E(e.message);
    }
  }
  async function discard() {
    return (
      source === (saved ?? example) ||
      await confirmDialog("Replace your unsaved specification edits?")
    );
  }
  function download(format) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([formatSpec(spec, format)], {
        type: format === "JSON" ? "application/json" : "application/yaml",
      }),
    );
    link.download = "openapi." + format.toLowerCase();
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function upload(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !(await discard())) return;
    if (f.size > 500000) {
      E("Choose a file under 500 KB.");
      return;
    }
    try {
      replace(await f.text());
    } catch {
      E("Could not open this file.");
    }
  }
  function check() {
    const out = validateResponse(spec, current.schema, result.raw);
    const actual = parseInt(result.status);
    const statusOK =
      current.status === "default" ||
      String(actual) === current.status ||
      current.status === Math.floor(actual / 100) + "XX";
    if (!statusOK)
      out.errors.unshift(
        "HTTP " + actual + " does not match " + current.status + ".",
      );
    if (out.pass && statusOK) N("Response passed all supported checks.");
    else
      E(
        [
          ...out.errors.slice(0, 8),
          ...(out.unsupported.length
            ? [
                "Incomplete validation. Unsupported keywords include " +
                  out.unsupported.join(", "),
              ]
            : []),
        ].join("\n"),
      );
  }
  const hasResponse = typeof result?.raw === "string" && !result.error;
  return (
    <section className="relay-spec">
      <div className="spec-line">
        <input
          ref={file}
          hidden
          type="file"
          accept=".yaml,.yml,.json"
          onChange={upload}
        />
        <button onClick={() => file.current.click()}>
          <Upload />
          Open file
        </button>
        <button
          onClick={() =>
            handle(async () => {
              if (!(await discard())) return;
              const doc = generateSpec(
                items,
                r,
                shape && hasResponse ? result : null,
              );
              replace(formatSpec(doc, "YAML"));
              N(
                "Generated from " +
                  r.group +
                  ". Matching methods and paths were merged. Only field shapes are included.",
              );
            })
          }
        >
          <FileCode2 />
          From collection
        </button>
        <label>
          <input
            type="checkbox"
            disabled={!hasResponse}
            checked={shape}
            onChange={(e) => S(e.target.checked)}
          />
          Infer response shape
        </label>
        <span className="grow" />
        <button
          onClick={() =>
            handle(() => {
              localStorage.setItem(key, source);
              save(source);
              N("Saved in this browser for this workspace.");
            })
          }
        >
          <Save />
          Save draft
        </button>
      </div>
      <p>
        Only Save draft stores editor text in your browser. Remove secrets
        before saving, importing or downloading. External references are
        blocked.
      </p>
      <div className="spec-line">
        <small>
          {operations.length} operations · {errors.length} errors ·{" "}
          {warnings.length} warnings
        </small>
        <span className="grow" />
        {["YAML", "JSON"].map((f) => (
          <React.Fragment key={f}>
            <button
              disabled={!spec}
              onClick={() => handle(() => replace(formatSpec(spec, f)))}
            >
              Format {f}
            </button>
            <button
              aria-label={"Download " + f}
              title={"Download " + f}
              disabled={!spec}
              onClick={() => handle(() => download(f))}
            >
              <Download />
            </button>
          </React.Fragment>
        ))}
      </div>
      <textarea
        aria-label="OpenAPI editor"
        spellCheck={false}
        autoComplete="off"
        value={source}
        onChange={(e) => replace(e.target.value)}
        maxLength={500000}
      />
      {spec && !errors.length && <Governance spec={spec} />}
      {!!(errors.length || warnings.length) && (
        <div className="spec-issues">
          {[...errors, ...warnings].slice(0, 25).map((message, i) => (
            <p key={i} className={i < errors.length ? "bad" : ""}>
              {i < errors.length ? "Error" : "Warning"} · {message}
            </p>
          ))}
        </div>
      )}
      <div className="spec-line">
        <select
          aria-label="Response schema"
          disabled={!schemas.length}
          value={selected}
          onChange={(e) => {
            clean();
            choose(Number(e.target.value));
          }}
        >
          {!schemas.length && <option>No JSON response schema</option>}
          {schemas.map((s, i) => (
            <option key={i} value={i}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          className="outline"
          disabled={!hasResponse || !current || !!errors.length}
          onClick={() => handle(check)}
        >
          Validate response
        </button>
        <span className="grow" />
        {!view && (
          <button
            className="primary"
            disabled={!!errors.length || !operations.length}
            onClick={() =>
              handle(() => {
                const list = fromOpenApi(spec);
                onImport(list);
                N("Added " + list.length + " requests.");
              })
            }
          >
            Create requests
          </button>
        )}
      </div>
      <p>
        {hasResponse
          ? "Compare the latest response for " +
            r.name +
            " to a selected schema."
          : "Send a request first to validate its response."}{" "}
        Checks cover status, types, required fields, arrays, bounds and enums.
        Unsupported rules are reported.
      </p>
      {note && <p aria-live="polite">{note}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
