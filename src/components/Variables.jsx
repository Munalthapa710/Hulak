import { promptDialog } from "../lib/dialogs.js";
import React, { useRef, useState } from "react";
import {
  Trash2,
  Plus,
  Eye,
  EyeOff,
  Braces,
  Upload,
  Download,
} from "lucide-react";
import { exportVariables, importVariables } from "../lib/variable-files.js";
import {
  selectRows,
  protectedKey,
  checkRows,
  scopes,
  dynamic,
} from "../lib/variables";
export function Variables({
  initialScope = "Global",
  imported,
  policies,
  rows,
  env,
  group,
  groups,
  shared,
  view,
  onSave,
  saving,
}) {
  const file = useRef(null);
  const [scope, S] = useState(imported?.scope || initialScope),
    [collection, C] = useState(group),
    [environment, E] = useState(imported?.target || env),
    [list, L] = useState(imported?.list || rows),
    [notice, N] = useState(imported?.notice || ""),
    [error, F] = useState(""),
    [show, H] = useState(false);
  const target = {
    Global: "",
    Collection: collection,
    Environment: environment,
  }[scope];
  const options = [
    ...new Set([
      "Local",
      "Development",
      "Staging",
      "Production",
      env,
      environment,
      ...list.filter((v) => v.scope === "Environment").map((v) => v.target),
    ]),
  ];
  const update = (j, props) =>
    L(list.map((r, i) => (i === j ? { ...r, ...props } : r)));
  const active = list
    .map((v, i) => [v, i])
    .filter(([v]) => v.scope === scope && v.target === target);
  async function load(e) {
    const selected = e.target.files[0];
    e.target.value = "";
    if (!selected) return;
    F("");
    try {
      const result = importVariables(
        JSON.parse(await selected.text()),
        list,
        policies,
      );
      L(result.list);
      S(result.scope);
      if (result.target) E(result.target);
      N(result.notice);
    } catch (err) {
      F(err instanceof SyntaxError ? "Choose a valid JSON file." : err.message);
    }
  }
  function download() {
    F("");
    try {
      const { data, skipped } = exportVariables(list, scope, target, policies);
      if (!data.values.length)
        throw Error(
          "No public values to export. Secrets and session values are excluded.",
        );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      a.download =
        (target || "Globals").replace(/[^\w .-]/g, "_") +
        ".postman_" +
        data._postman_variable_scope +
        ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      N(
        "Exported " +
          data.values.length +
          " variables. " +
          skipped +
          " private or duplicate entries skipped.",
      );
    } catch (err) {
      F(err.message);
    }
  }
  function add() {
    L([
      ...list,
      {
        scope,
        target,
        key: "",
        value: "",
        enabled: true,
        shared: false,
        private: false,
      },
    ]);
  }
  return (
    <>
      <div className="switch">
        {scopes
          .filter((s) => groups.length || s !== "Collection")
          .map((s) => (
            <button
              key={s}
              className={scope === s ? "on" : ""}
              onClick={() => S(s)}
            >
              {s}
            </button>
          ))}
      </div>
      <div className="row varOptions">
        <strong>{scope === "Global" ? "All collections" : scope}</strong>
        {scope === "Collection" && (
          <select
            aria-label="Collection"
            value={collection}
            onChange={(e) => C(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        )}
        {scope === "Environment" && (
          <button
            onClick={async () => {
              const name = (await promptDialog("Environment name"))?.trim();
              if (name) E(name);
            }}
          >
            <Plus />
            New
          </button>
        )}
        <span className="grow" />
        <label>
          Active environment{" "}
          <select
            aria-label="Environment"
            value={environment}
            onChange={(e) => E(e.target.value)}
          >
            {options.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="row variableIO">
        <input
          type="file"
          accept=".json"
          hidden
          ref={file}
          onChange={load}
          aria-label="Postman variable file"
        />
        <button onClick={() => file.current.click()}>
          <Upload /> Import environment or globals
        </button>
        {scope !== "Collection" && (
          <button
            disabled={!active.length}
            onClick={download}
            title="Excludes private and session values"
          >
            <Download /> Export{" "}
            {scope === "Environment" ? "environment" : "globals"}
          </button>
        )}
      </div>
      {notice && <p aria-live="polite">{notice}</p>}
      <div className="varTable">
        <div className="variableRow head">
          <span>On</span>
          <span>Variable</span>
          <span>Value</span>
          <span>Storage</span>
          <span />
        </div>
        {active.map(([v, j]) => {
          const locked = view && v.shared;
          const secret = protectedKey(v.key) || v.private;
          return (
            <div className="variableRow" key={j}>
              <input
                type="checkbox"
                aria-label={"Enable " + v.key}
                disabled={locked}
                checked={v.enabled}
                onChange={(e) => update(j, { enabled: e.target.checked })}
              />
              <input
                aria-label="Variable name"
                readOnly={locked}
                placeholder="baseurl"
                value={v.key}
                onChange={(e) =>
                  update(j, {
                    key: e.target.value,
                    shared: v.shared && !protectedKey(e.target.value),
                  })
                }
              />
              <input
                aria-label="Variable value"
                readOnly={locked}
                type={secret && !show ? "password" : "text"}
                placeholder="https://api.example.com"
                value={v.value}
                onChange={(e) => update(j, { value: e.target.value })}
              />
              <select
                disabled={locked || protectedKey(v.key)}
                aria-label="Variable storage"
                value={secret ? "Session" : v.shared ? "Team" : "Browser"}
                onChange={(e) =>
                  update(j, {
                    shared: e.target.value === "Team",
                    private: e.target.value === "Session",
                  })
                }
              >
                <option>Browser</option>
                <option>Session</option>
                {shared && <option>Team</option>}
              </select>
              <button
                aria-label={"Remove " + v.key}
                disabled={locked}
                onClick={() => L(list.filter((_, i) => i !== j))}
              >
                <Trash2 />
              </button>
            </div>
          );
        })}
        <button onClick={add}>
          <Plus />
          Add variable
        </button>
      </div>
      <p>
        Use <code>{"{{baseurl}}/users"}</code> in a request. Environment
        overrides Collection, then Global. Browser values stay on this device.
        Session values disappear on reload.
        {shared
          ? " Team values are visible to every member. Saving team values also saves request edits."
          : ""}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button onClick={() => H(!show)}>
          {show ? <EyeOff /> : <Eye />}
          {show ? "Hide" : "Show"} secrets
        </button>
        <span className="grow" />
        <button
          className="primary"
          disabled={saving}
          onClick={async () => {
            try {
              const clean = list
                .filter((v) => v.key || v.value)
                .map((v) => ({
                  ...v,
                  key: v.key.trim(),
                  private: v.private || protectedKey(v.key),
                }));
              checkRows(clean);
              await onSave(clean, environment);
            } catch (e) {
              F(e.message);
            }
          }}
        >
          Save variables
        </button>
      </div>
    </>
  );
}
export function References({ r, env, rows, open, pathParams, folder = {} }) {
  const refs = [
    ...new Set(
      Array.from(
        [r.url, r.headers, r.body, ...pathParams.map((p) => p.value)]
          .join(" ")
          .matchAll(/{{\s*([^{}]+?)\s*}}/g),
        (m) => m[1],
      ),
    ),
  ];
  const picked = selectRows(rows, r.group, env);
  for (const key of Object.keys(folder))
    if (picked[key]?.scope !== "Environment") picked[key] = { scope: "Folder" };
  return (
    <div className="references">
      <button onClick={open}>
        <Braces />
        Variables
      </button>
      {refs.map((k) => (
        <button
          key={k}
          onClick={open}
          className={
            picked[k] || Object.hasOwn(dynamic, k) ? "found" : "missing"
          }
        >
          {k}
        </button>
      ))}
    </div>
  );
}
