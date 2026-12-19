import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Play,
  Square,
  Upload,
  Download,
  X,
} from "lucide-react";
import {
  parseDataset,
  aggregate,
  serializeReport,
  executeRun,
  readOnly,
  MAX_CALLS,
  MAX_FILE,
  MAX_DELAY,
} from "./datasets.js";
import "./datasets.css";

function download(results, format) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([serializeReport(results, format)], {
      type: format === "csv" ? "text/csv;charset=utf-8" : "application/json",
    }),
  );
  link.download =
    "relay-run-" + new Date().toISOString().replaceAll(":", "-") + "." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function DataRunner({ items, group, send, abort, open, close, env }) {
  const list = items.filter((i) => i.group === group);
  const [order, setOrder] = useState(() => list.map((i) => i.id));
  const [selected, setSelected] = useState(() =>
    list.filter((i) => readOnly(i.method)).map((i) => i.id),
  );
  const [iterations, N] = useState(1),
    [delay, D] = useState("0"),
    [stopEarly, S] = useState(false);
  const [data, V] = useState(null),
    [reading, F] = useState(false),
    [error, E] = useState("");
  const [results, R] = useState([]),
    [running, B] = useState(false),
    [phase, P] = useState(""),
    [total, T] = useState(0);
  const active = useRef(null),
    input = useRef(null);
  useEffect(
    () => () => {
      if (active.current) {
        active.current.abort();
        abort.current?.abort();
      }
    },
    [abort],
  );
  const byId = new Map(list.map((i) => [i.id, i]));
  const sorted = [...new Set([...order, ...byId.keys()])]
    .filter((id) => byId.has(id))
    .map((id) => byId.get(id));
  const picked = sorted.filter((i) => selected.includes(i.id));
  const planned = picked.length * (data?.rows.length ?? iterations);
  const validDelay =
    delay !== "" &&
    Number.isInteger(Number(delay)) &&
    Number(delay) >= 0 &&
    Number(delay) <= MAX_DELAY;
  const stats = aggregate(results);
  const disabled = running || reading;
  function move(i, step) {
    const ids = sorted.map((r) => r.id);
    [ids[i], ids[i + step]] = [ids[i + step], ids[i]];
    setOrder(ids);
  }
  async function load(e) {
    const file = e.currentTarget.files[0];
    e.currentTarget.value = "";
    if (!file) return;
    E("");
    F(true);
    V(null);
    try {
      if (file.size > MAX_FILE) throw Error("Choose a file up to 1 MB.");
      const rows = parseDataset(await file.text(), file.name);
      V({
        name: file.name,
        rows,
        keys: [...new Set(rows.flatMap((r) => Object.keys(r)))],
      });
    } catch (e) {
      E(e.message);
    } finally {
      F(false);
    }
  }
  async function run() {
    if (
      active.current ||
      disabled ||
      !planned ||
      planned > MAX_CALLS ||
      !validDelay ||
      error
    )
      return;
    const writes = picked.filter((r) => !readOnly(r.method));
    if (
      writes.length &&
      !confirm(
        "Run " +
          planned +
          " requests, including " +
          writes.length * (data?.rows.length ?? iterations) +
          " that can change data?\n" +
          writes.map((r) => r.method + " " + r.name).join("\n"),
      )
    )
      return;
    const controller = new AbortController();
    active.current = controller;
    B(true);
    P("Running");
    T(planned);
    R([]);
    try {
      const status = await executeRun({
        requests: picked,
        rows: data?.rows || Array.from({ length: iterations }, () => ({})),
        delay: Number(delay),
        signal: controller.signal,
        send,
        onResult: (row) => R((prev) => [...prev, row]),
        stopOnFailure: stopEarly,
      });
      P(status);
    } catch (e) {
      E(e.message);
      P("Stopped");
    } finally {
      B(false);
      active.current = null;
    }
  }
  return (
    <div className="data-runner">
      <div className="run-heading">
        <strong>{group}</strong>
        <span>{env}</span>
        <span className="grow" />
        <button
          disabled={disabled}
          onClick={() => setSelected(list.map((i) => i.id))}
        >
          Select all
        </button>
        <button disabled={disabled} onClick={() => setSelected([])}>
          Clear
        </button>
      </div>
      <div className="run-order">
        {sorted.map((r, index) => (
          <div key={r.id}>
            <label>
              <input
                type="checkbox"
                disabled={disabled}
                checked={selected.includes(r.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, r.id]
                      : selected.filter((id) => id !== r.id),
                  )
                }
              />
              <em className={r.method}>{r.method}</em>
              <span>{r.name}</span>
            </label>
            <small>{r.expected ? "Expect " + r.expected : ""}</small>
            <button
              aria-label={"Move " + r.name + " up"}
              disabled={disabled || !index}
              onClick={() => move(index, -1)}
            >
              <ArrowUp />
            </button>
            <button
              aria-label={"Move " + r.name + " down"}
              disabled={disabled || index === sorted.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown />
            </button>
          </div>
        ))}
      </div>
      <div className="run-config">
        <input
          type="file"
          ref={input}
          aria-label="Iteration data file"
          hidden
          accept=".csv,.json"
          onChange={load}
        />
        <button
          disabled={disabled}
          className="outline"
          onClick={() => input.current.click()}
        >
          <Upload />
          {reading ? "Reading…" : data ? "Replace file" : "CSV or JSON"}
        </button>
        <label>
          Iterations
          <select
            aria-label="Iterations"
            disabled={disabled || !!data}
            value={data?.rows.length ?? iterations}
            onChange={(e) => N(Number(e.target.value))}
          >
            {(data ? [data.rows.length] : [1, 2, 3, 4, 5, 10]).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Delay (ms)
          <input
            aria-label="Delay (ms)"
            type="number"
            min={0}
            max={MAX_DELAY}
            step={1}
            disabled={disabled}
            value={delay}
            onChange={(e) => D(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={stopEarly}
            disabled={disabled}
            onChange={(e) => S(e.target.checked)}
          />
          Stop on failure
        </label>
      </div>
      {error ? (
        <div className="run-heading">
          <p role="alert">{error}</p>
          <button onClick={() => E("")}>Dismiss</button>
        </div>
      ) : data ? (
        <div className="run-file">
          <span>
            <b>
              {data.name} · {data.rows.length} rows
            </b>
            Variables: {data.keys.join(", ")}. Each row overrides matching
            workspace values. Check target origins before running.
          </span>
          <button
            aria-label="Remove data file"
            disabled={disabled}
            onClick={() => V(null)}
          >
            <X />
          </button>
        </div>
      ) : (
        <p>
          Optional CSV with a header row or JSON array of objects. Each row runs
          once, in order. Files stay in this tab. Only use trusted data.
        </p>
      )}
      {planned > MAX_CALLS && (
        <p role="alert">
          Select fewer requests or rows. The limit is {MAX_CALLS} requests per
          run.
        </p>
      )}
      {!validDelay && (
        <p role="alert">
          Delay must be a whole number from 0 to {MAX_DELAY} milliseconds.
        </p>
      )}
      {running ? (
        <button
          className="outline"
          onClick={() => {
            active.current?.abort();
            abort.current?.abort();
          }}
        >
          <Square />
          Stop run
        </button>
      ) : (
        <button
          className="primary"
          disabled={
            !!error || reading || !validDelay || !planned || planned > MAX_CALLS
          }
          onClick={run}
        >
          <Play />
          Run {planned} {planned === 1 ? "request" : "requests"}
        </button>
      )}
      {phase && (
        <>
          <div className="run-heading" aria-live="polite">
            <b>
              {phase} · {results.length}/{total}
            </b>
            <span>{stats.passed} passed</span>
            <span>{stats.failed} failed</span>
            <span>{stats.failedTests} failed checks</span>
            {stats.averageMs !== null && (
              <span>
                Avg {stats.averageMs} ms · Max {stats.maximumMs} ms
              </span>
            )}
          </div>
          <progress
            aria-label="Run progress"
            value={results.length}
            max={total}
          />
        </>
      )}
      {!!results.length && (
        <>
          <div className="run-order">
            {results.map((row, j) => (
              <button
                key={j}
                disabled={running || !byId.has(row.id)}
                onClick={() => {
                  open(byId.get(row.id));
                  close();
                }}
              >
                <b className={row.outcome === "PASS" ? "GET" : "bad"}>
                  {row.outcome}
                </b>
                <span>
                  {row.iteration}.{row.request} · {row.name}
                </span>
                <small>
                  {row.status ?? "—"} · {row.durationMs} ms
                </small>
              </button>
            ))}
          </div>
          <div className="run-heading">
            <small>Reports exclude names, URLs, data and bodies.</small>
            <span className="grow" />
            {["json", "csv"].map((f) => (
              <button
                key={f}
                disabled={running}
                aria-label={"Download " + f.toUpperCase() + " report"}
                onClick={() => download(results, f)}
              >
                <Download />
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
