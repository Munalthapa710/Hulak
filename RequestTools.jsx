import React, { useState } from "react";
import {
  Plus,
  X,
  Search,
  Download,
  Copy,
  WrapText,
  FileText,
} from "lucide-react";
import "./request-tools.css";
import { paramsFor, editQuery } from "./query-params.js";
export function Params({ r, view, change, pathParams }) {
  const pairs = paramsFor(r);
  const [bulk, B] = useState(null);
  function update(next) {
    change(editQuery(r, next));
  }
  function edit(j, props) {
    const next = [...pairs];
    next[j] = {
      key: "",
      value: "",
      description: "",
      enabled: true,
      ...next[j],
      ...props,
    };
    update(next);
  }
  return (
    <div className="paramsEditor">
      {pathParams.length > 0 && (
        <>
          <h4>Path parameters</h4>
          <div className="parameterTable pathTable">
            <div>
              <b>Key</b>
              <b>Value</b>
              <b>Description</b>
            </div>
            {pathParams.map((p) => (
              <div key={p.key}>
                <code title={":" + p.key}>:{p.key}</code>
                {["value", "description"].map((field) => (
                  <input
                    key={field}
                    aria-label={"Path parameter " + p.key + " " + field}
                    placeholder={field === "value" ? "Required" : "Optional"}
                    readOnly={view}
                    value={p[field]}
                    onChange={(e) =>
                      change({
                        pathParams: pathParams.map((row) =>
                          row.key === p.key
                            ? { ...row, [field]: e.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row">
        <h4>Query parameters</h4>
        <span className="grow" />
        {bulk === null ? (
          <button
            onClick={() =>
              B(
                pairs
                  .map((p) => (p.enabled ? "" : "//") + p.key + ":" + p.value)
                  .join("\n"),
              )
            }
          >
            Bulk edit
          </button>
        ) : (
          <>
            <button onClick={() => B(null)}>Cancel</button>
            {!view && (
              <button
                onClick={() => {
                  update(
                    bulk
                      .split("\n")
                      .filter(Boolean)
                      .map((line, i) => {
                        const enabled = !line.startsWith("//");
                        const [key, ...value] = line
                          .replace(/^\/\//, "")
                          .split(":");
                        return {
                          key: key.trim(),
                          value: value.join(":").trim(),
                          enabled,
                          description: pairs[i]?.description || "",
                        };
                      }),
                  );
                  B(null);
                }}
              >
                Apply
              </button>
            )}
          </>
        )}
      </div>
      {bulk !== null ? (
        <textarea
          aria-label="Bulk parameters"
          readOnly={view}
          value={bulk}
          onChange={(e) => B(e.target.value)}
          placeholder="key:value per line. Prefix disabled rows with //"
        />
      ) : (
        <div className="parameterTable">
          <div>
            <input
              type="checkbox"
              aria-label="All parameters"
              disabled={view || !pairs.length}
              checked={!!pairs.length && pairs.every((p) => p.enabled)}
              onChange={(e) =>
                update(pairs.map((p) => ({ ...p, enabled: e.target.checked })))
              }
            />
            <b>Key</b>
            <b>Value</b>
            <b>Description</b>
            <span />
          </div>
          {[
            ...pairs,
            { key: "", value: "", description: "", enabled: true },
          ].map((p, j) => (
            <div key={j} className={p.enabled ? "" : "muted"}>
              <input
                aria-label={"Enable parameter " + j}
                type="checkbox"
                checked={p.enabled}
                disabled={view || j === pairs.length}
                onChange={(e) => edit(j, { enabled: e.target.checked })}
              />
              {["key", "value", "description"].map((k, index) => (
                <input
                  aria-label={"Parameter " + j + " " + index}
                  key={k}
                  placeholder={k}
                  value={p[k]}
                  readOnly={view}
                  onChange={(e) => edit(j, { [k]: e.target.value })}
                />
              ))}
              <button
                title="Remove parameter"
                disabled={view || j === pairs.length}
                onClick={() => update(pairs.filter((_, i) => i !== j))}
              >
                {j < pairs.length && <X />}
              </button>
            </div>
          ))}
        </div>
      )}
      {!view && !pathParams.length && !pairs.length && bulk === null && (
        <small className="pathHint">
          Add a path parameter with a URL like <code>/users/:id</code>.
        </small>
      )}
    </div>
  );
}
export function RequestTabs({
  savedItems,
  items,
  r,
  tabs,
  setTabs,
  open,
  add,
  view,
  duplicate,
  docs,
}) {
  const ids = [...new Set([...tabs, r.id])].filter((id) =>
    items.some((i) => i.id === id),
  );
  return (
    <div className="requestTabs">
      <div className="tabScroll">
        {ids.map((id) => {
          const i = items.find((x) => x.id === id);
          return (
            <div key={id} className={id === r.id ? "current" : ""}>
              <button title={i.name} onClick={() => open(i)}>
                <em className={i.method}>{i.method}</em>
                <span>{i.name}</span>
                {!savedItems.includes(i) && (
                  <span
                    className="unsavedDot"
                    aria-label="Unsaved request"
                    title="Unsaved request"
                  />
                )}
              </button>
              {ids.length > 1 && (
                <button
                  title="Close tab"
                  onClick={() => {
                    const next = ids.filter((k) => k !== id);
                    if (id === r.id)
                      open(items.find((x) => x.id === next.at(-1)));
                    setTabs(next);
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!view && (
        <>
          <button
            aria-label="New request"
            title="New request"
            onClick={() => add(r.group)}
          >
            <Plus />
          </button>
          <button title="Duplicate request" onClick={duplicate}>
            <Copy />
          </button>
        </>
      )}
      <button title="Collection documentation" onClick={docs}>
        <FileText />
      </button>
    </div>
  );
}
export function downloadResponse(result) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(result.file);
  a.download = result.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function ResponseTable({ raw }) {
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState(null);
  const data = React.useMemo(() => {
    try {
      const json = JSON.parse(raw);
      const list = Array.isArray(json)
        ? json
        : (Object.values(json ?? {}).find(Array.isArray) ?? [json]);
      const rows = list
        .slice(0, 500)
        .map((row) =>
          row && typeof row === "object" && !Array.isArray(row)
            ? row
            : { value: row },
        );
      const columns = [...new Set(rows.flatMap(Object.keys))].slice(0, 32);
      return { rows, columns, total: list.length };
    } catch {
      return null;
    }
  }, [raw]);
  if (!data) return <p>Table view requires a JSON response.</p>;
  const cell = (row, key) =>
    !Object.hasOwn(row, key)
      ? ""
      : typeof row[key] === "string"
        ? row[key]
        : JSON.stringify(row[key]);
  const filtered = data.rows.filter(
    (row) =>
      !filter ||
      data.columns.some((key) =>
        cell(row, key).toLowerCase().includes(filter.toLowerCase()),
      ),
  );
  if (sort)
    filtered.sort(
      (a, b) =>
        cell(a, sort.key).localeCompare(cell(b, sort.key), undefined, {
          numeric: true,
        }) * sort.order,
    );
  return (
    <div className="responseTable">
      <div>
        <input
          aria-label="Filter response table"
          placeholder="Filter rows"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <small>
          {filtered.length} of {data.total} rows · up to 500 rows and 32 columns
        </small>
      </div>
      <table>
        <thead>
          <tr>
            {data.columns.map((key) => (
              <th key={key}>
                <button
                  onClick={() =>
                    setSort({ key, order: sort?.key === key ? -sort.order : 1 })
                  }
                >
                  {key}
                  {sort?.key === key ? (sort.order === 1 ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filtered.map((row, index) => (
            <tr key={index}>
              {data.columns.map((key) => (
                <td key={key}>{cell(row, key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function ResponseTools({ result, query, Q, wrap, W }) {
  return (
    <>
      <button
        title="Find in response"
        onClick={() => Q(query === null ? "" : null)}
      >
        <Search />
      </button>
      <button title="Wrap lines" aria-pressed={wrap} onClick={() => W(!wrap)}>
        <WrapText />
      </button>
      <button
        title="Download response"
        disabled={!result?.file?.size}
        onClick={() => downloadResponse(result)}
      >
        <Download />
      </button>
    </>
  );
}
export function Docs({ items, r, open, close }) {
  return (
    <div className="docs">
      <h3>{r.group}</h3>
      {items
        .filter((i) => i.group === r.group)
        .map((i) => (
          <section key={i.id}>
            <button
              onClick={() => {
                open(i);
                close();
              }}
            >
              <em className={i.method}>{i.method}</em>
              {i.name}
            </button>
            <code>{i.url}</code>
            <p>{i.note || "No notes yet"}</p>
            {i.expected && <small>Expected response · {i.expected}</small>}
          </section>
        ))}
    </div>
  );
}
