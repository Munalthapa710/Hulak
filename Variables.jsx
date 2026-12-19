import React, { useState, useRef } from "react";
import { Trash2, Plus, Eye, EyeOff, Play, Copy, Braces } from "lucide-react";
import {
  selectRows,
  protectedKey,
  checkRows,
  scopes,
  curl,
  dynamic,
} from "./variables";
export function Variables({
  rows,
  env,
  group,
  groups,
  shared,
  view,
  onSave,
  saving,
}) {
  const [scope, S] = useState("Global"),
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
export function References({ r, env, rows, open }) {
  const refs = [
    ...new Set(
      Array.from(
        [r.url, r.headers, r.body].join(" ").matchAll(/{{\s*([^{}]+?)\s*}}/g),
        (m) => m[1],
      ),
    ),
  ];
  const picked = selectRows(rows, r.group, env);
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
export function Runner({ items, group, send, abort, open, close, env }) {
  const list = items.filter((i) => i.group === group);
  const [picked, P] = useState(
      list
        .filter((i) => ["GET", "HEAD", "OPTIONS"].includes(i.method))
        .map((i) => i.id),
    ),
    [runs, N] = useState(1),
    [results, R] = useState([]),
    [running, B] = useState(false);
  const stop = useRef(false);
  const selected = list.filter((i) => picked.includes(i.id));
  async function run() {
    if (
      selected.some((i) => !["GET", "HEAD", "OPTIONS"].includes(i.method)) &&
      !confirm(
        "This run includes requests that can change data. Send " +
          selected.length * runs +
          " requests?",
      )
    )
      return;
    stop.current = false;
    B(true);
    R([]);
    try {
      for (let j = 1; j <= runs; j++)
        for (const i of selected) {
          if (stop.current) return;
          const result = await send(i);
          R((prev) => [...prev, { i, j, result }]);
          if (!result || result.cancelled) return;
        }
    } finally {
      B(false);
    }
  }
  return (
    <>
      <div className="row">
        <strong>
          {group} · {env}
        </strong>
        <span className="grow" />
        <label>
          Iterations{" "}
          <select
            aria-label="Iterations"
            disabled={running}
            value={runs}
            onChange={(e) => N(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="runList">
        {list.map((i) => (
          <label key={i.id}>
            <input
              disabled={running}
              type="checkbox"
              checked={picked.includes(i.id)}
              onChange={(e) =>
                P(
                  e.target.checked
                    ? [...picked, i.id]
                    : picked.filter((x) => x !== i.id),
                )
              }
            />
            <em className={i.method}>{i.method}</em>
            {i.name}
            <small>{i.expected ? "Expect " + i.expected : ""}</small>
          </label>
        ))}
      </div>
      <p>
        Requests run in order. Set an expected status in Tests or use the
        default 2xx check.
      </p>
      {running ? (
        <button
          className="outline"
          onClick={() => {
            stop.current = true;
            abort.current?.abort();
          }}
        >
          Stop run
        </button>
      ) : (
        <button disabled={!selected.length} className="primary" onClick={run}>
          <Play />
          Run {selected.length * runs} requests
        </button>
      )}
      {results.length > 0 && (
        <div className="runList">
          {results.map(({ i, j, result }, idx) => (
            <button
              key={idx}
              disabled={running}
              onClick={() => {
                open(i);
                close();
              }}
            >
              <b className={result?.pass ? "GET" : "bad"}>
                {result?.pass ? "PASS" : "FAIL"}
              </b>
              {j} · {i.name} <small>{result?.summary || "Cancelled"}</small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function Snippet({ r, copy }) {
  return (
    <>
      <p>
        Shell template for Bash. Replace variable references before running.
        Private auth and variable values are excluded. Check literal URLs and
        bodies for secrets.
      </p>
      <textarea readOnly aria-label="cURL template" value={curl(r)} />
      <button className="primary" onClick={() => copy(curl(r))}>
        <Copy />
        Copy cURL
      </button>
    </>
  );
}
