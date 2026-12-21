import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Braces, Plus, Trash2, X } from "lucide-react";
import { captureValue, kinds } from "../lib/assertions.js";
import "../styles/assertions.css";

export function Assertions({ r, change, view }) {
  const rules = Array.isArray(r.assertions) ? r.assertions.slice(0, 32) : [];
  const save = (assertions) => change({ assertions });
  const update = (idx, edits) =>
    save(rules.map((row, i) => (idx === i ? { ...row, ...edits } : row)));
  return (
    <div className="check-editor">
      <div className="check-heading">
        <label>
          HTTP status{" "}
          <input
            aria-label="Expected HTTP status"
            readOnly={view}
            inputMode="numeric"
            maxLength={3}
            value={r.expected}
            placeholder="2xx"
            onChange={(e) => change({ expected: e.target.value })}
          />
        </label>
        {!view && (
          <button
            disabled={rules.length >= 32}
            onClick={() =>
              save([...rules, { kind: "time", path: "", value: "1000" }])
            }
          >
            <Plus /> Add check
          </button>
        )}
      </div>
      {rules.map((rule, i) => {
        const row = rule || {};
        const path = ["json", "exists"].includes(row.kind);
        const header = ["header", "headerEquals", "present"].includes(row.kind);
        const field = (k, placeholder) => (
          <input
            readOnly={view}
            aria-label={placeholder + " " + (i + 1)}
            value={typeof row[k] === "string" ? row[k] : ""}
            onChange={(e) => update(i, { [k]: e.target.value })}
            placeholder={placeholder}
          />
        );
        return (
          <div className="check-row" key={i}>
            <select
              aria-label={"Check " + (i + 1)}
              disabled={view}
              value={row.kind}
              onChange={(e) =>
                update(i, {
                  kind: e.target.value,
                  path: "",
                  value: e.target.value === "time" ? "1000" : "",
                })
              }
            >
              {Object.entries(kinds).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            {(path || header) &&
              field("path", path ? "data[0].id" : "Content-Type")}
            {!["exists", "present"].includes(row.kind) &&
              field(
                "value",
                row.kind === "time" ? "Milliseconds" : "Expected value",
              )}
            {!view && (
              <button
                aria-label={"Remove check " + (i + 1)}
                onClick={() => save(rules.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            )}
          </div>
        );
      })}
      <p>
        Checks run on Send and in the collection runner. Leave status blank for
        any 2xx code. Saved checks are visible to your team.
      </p>
    </div>
  );
}

export function Capture({ result, onCapture }) {
  const dialog = useRef(null);
  const [error, setError] = useState("");
  const raw = useRef("");
  function show() {
    raw.current = result.raw;
    setError("");
    dialog.current.showModal();
  }
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = form.get("key").trim();
    try {
      if (!/^[-a-zA-Z0-9_.]{1,100}$/.test(name))
        throw Error(
          "Use a variable name with letters, numbers, underscores, dots or hyphens",
        );
      const value = captureValue(raw.current, form.get("path"));
      onCapture(name, value);
      dialog.current.close();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <>
      <button
        title="Save response as variable"
        aria-label="Save response as variable"
        disabled={typeof result?.raw !== "string" || !!result.error}
        onClick={show}
      >
        <Braces />
      </button>
      {createPortal(
        <dialog
          aria-label="Save response as variable"
          className="capture-response"
          ref={dialog}
          onClose={() => {
            raw.current = "";
            dialog.current.querySelector("form").reset();
          }}
        >
          <form onSubmit={save}>
            <div className="row">
              <strong>Save response as variable</strong>
              <span className="grow" />
              <button
                type="button"
                aria-label="Close capture"
                onClick={() => dialog.current.close()}
              >
                <X />
              </button>
            </div>
            <label>
              Variable name
              <input
                required
                autoComplete="off"
                name="key"
                className="outline"
                placeholder="userId"
                maxLength={100}
              />
            </label>
            <label>
              JSON path (optional)
              <input
                autoComplete="off"
                name="path"
                className="outline"
                placeholder="data[0].id"
              />
            </label>
            <p>
              Leave the path blank for the full response. The value is private
              to this session and replaces any session value with the same name.
            </p>
            {error && <p role="alert">{error}</p>}
            <button className="primary">Save variable</button>
          </form>
        </dialog>,
        document.body,
      )}
    </>
  );
}
