import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Play, Trash2 } from "lucide-react";
import { executeFlow } from "../lib/scripting.js";
import "../styles/scripting.css";
const fresh = (id) => ({ id, key: "", path: "" });
export function Flows({ items, send, env }) {
  const storage = "relay-flow:" + items[0]?.id;
  const [steps, set] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(storage));
      if (
        Array.isArray(v) &&
        v.length &&
        v.length <= 50 &&
        v.every(
          (s) =>
            typeof s?.id === "string" &&
            typeof s.key === "string" &&
            typeof s.path === "string",
        )
      )
        return v;
    } catch {}
    return items.slice(0, 2).map((i) => fresh(i.id));
  });
  const [running, run] = useState(false),
    [out, display] = useState([]);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  function update(next) {
    set(next);
    display([]);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch {}
  }
  function replace(i, edits) {
    update(steps.map((s, j) => (i === j ? { ...s, ...edits } : s)));
  }
  function move(i, n) {
    const copy = steps.slice();
    [copy[i], copy[n]] = [copy[n], copy[i]];
    update(copy);
  }
  async function start() {
    if (
      !await confirmDialog(
        "Run " +
          steps.length +
          " requests in order using " +
          env +
          "? Check destinations and write operations before continuing.",
      )
    )
      return;
    stop.current = false;
    run(true);
    display([]);
    try {
      await executeFlow(
        steps,
        items,
        send,
        (i, msg) =>
          display((prev) => {
            const next = prev.slice();
            next[i] = msg;
            return next;
          }),
        () => stop.current,
      );
    } finally {
      run(false);
    }
  }
  return (
    <div className="relay-flow">
      <p>
        Steps are saved in this browser. Extract a value such as data[0].id into
        userId and use {"{{userId}}"} in a later request. Values exist only
        during this run.
      </p>
      <div className="relay-script-row">
        <button
          disabled={running || steps.length >= 50}
          onClick={() => update([...steps, fresh(items[0].id)])}
        >
          <Plus />
          Add step
        </button>
        <span className="grow" />
        {running ? (
          <button
            className="outline"
            onClick={() => {
              stop.current = true;
            }}
          >
            Stop after step
          </button>
        ) : (
          <button className="primary" disabled={!steps.length} onClick={start}>
            <Play />
            Run flow
          </button>
        )}
      </div>
      {steps.map((s, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ArrowDown className="relay-connector" />}
          <fieldset disabled={running}>
            <legend>Step {i + 1}</legend>
            <div className="relay-script-row">
              <select
                aria-label={"Request for step " + (i + 1)}
                value={s.id}
                onChange={(e) => replace(i, { id: e.target.value })}
              >
                {!items.some((item) => item.id === s.id) && (
                  <option value={s.id}>Choose a request</option>
                )}
                {items.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.method} · {item.group} / {item.name}
                  </option>
                ))}
              </select>
              <button
                aria-label="Move up"
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label="Move down"
                disabled={i === steps.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </button>
              <button
                aria-label="Remove step"
                disabled={steps.length === 1}
                onClick={() => update(steps.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            </div>
            <div className="relay-script-row">
              <label>
                JSON path
                <input
                  className="outline"
                  placeholder="data[0].id"
                  value={s.path}
                  onChange={(e) => replace(i, { path: e.target.value })}
                />
              </label>
              <label>
                Save as
                <input
                  className="outline"
                  placeholder="userId"
                  value={s.key}
                  onChange={(e) => replace(i, { key: e.target.value })}
                />
              </label>
            </div>
            {out[i] && (
              <p
                aria-live="polite"
                className={out[i].startsWith("Stopped") ? "bad" : "GET"}
              >
                {out[i]}
              </p>
            )}
          </fieldset>
        </React.Fragment>
      ))}
    </div>
  );
}
