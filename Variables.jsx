import React, { useState } from "react";
import { Trash2, Plus, Eye, EyeOff, Braces } from "lucide-react";
import {
  selectRows,
  protectedKey,
  checkRows,
  scopes,
  dynamic,
} from "./variables";
export function Variables({
  initialScope = "Global",
  rows,
  env,
  group,
  groups,
  shared,
  view,
  onSave,
  saving,
}) {
  const [scope, S] = useState(initialScope),
    [collection, C] = useState(group),
    [environment, E] = useState(env),
    [list, L] = useState(rows),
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
        {scopes.map((s) => (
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
            onClick={() => {
              const name = prompt("Environment name")?.trim();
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
          {k} ·{" "}
          {picked[k]?.scope ||
            (Object.hasOwn(dynamic, k) ? "Dynamic" : "Missing")}
        </button>
      ))}
    </div>
  );
}
