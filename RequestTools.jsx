import React, { useState } from "react";
import {
  Plus,
  X,
  Search,
  Download,
  Copy,
  WrapText,
  FileText,
  Pin,
  PinOff,
  RotateCcw,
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
  const [pinned, pin] = useState([]);
  const [closed, remember] = useState([]);
  const [menu, show] = useState(null);
  const current = items.find((i) => i.id === menu?.id);
  const recent = closed.find(
    (id) => !ids.includes(id) && items.some((item) => item.id === id),
  );
  function closeIds(list) {
    const next = ids.filter((id) => !list.includes(id));
    if (!next.length) return;
    if (!next.includes(r.id))
      open(
        next.includes(current?.id)
          ? current
          : items.find((i) => i.id === next.at(-1)),
      );
    setTabs(next);
    remember((prev) => [...new Set([...list, ...prev])].slice(0, 30));
    pin((prev) => prev.filter((id) => !list.includes(id)));
  }
  function restore() {
    if (!recent) return;
    open(items.find((i) => i.id === recent));
    remember((prev) => prev.filter((id) => id !== recent));
  }
  React.useEffect(() => {
    if (!menu) return;
    function dismiss(e) {
      if (e.type === "keydown" && e.key !== "Escape") return;
      if (e.type === "pointerdown" && e.target.closest(".requestTabMenu"))
        return;
      show(null);
    }
    window.addEventListener("pointerdown", dismiss);
    window.addEventListener("keydown", dismiss);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, [menu]);
  const ordered = [
    ...ids.filter((id) => pinned.includes(id)),
    ...ids.filter((id) => !pinned.includes(id)),
  ];
  const others = ordered.filter(
    (id) => id !== current?.id && !pinned.includes(id),
  );
  const right = ordered
    .slice(ordered.indexOf(current?.id) + 1)
    .filter((id) => !pinned.includes(id));
  function showAt(e, id) {
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    show({
      id,
      x: Math.max(4, Math.min(e.clientX || box.left, window.innerWidth - 214)),
      y: Math.max(
        4,
        Math.min(e.clientY || box.bottom, window.innerHeight - 232),
      ),
    });
  }
  return (
    <div className="requestTabs">
      <div className="tabScroll">
        {ordered.map((id) => {
          const i = items.find((x) => x.id === id);
          return (
            <div
              key={id}
              className={id === r.id ? "current" : ""}
              onContextMenu={(e) => showAt(e, id)}
              onAuxClick={(e) => {
                if (e.button === 1 && !pinned.includes(id)) closeIds([id]);
              }}
            >
              <button
                title={i.name}
                aria-haspopup="menu"
                onClick={() => open(i)}
                onKeyDown={(e) => {
                  if (e.shiftKey && e.key === "F10") showAt(e, id);
                }}
              >
                {pinned.includes(id) && <Pin aria-label="Pinned" />}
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
              {ids.length > 1 && !pinned.includes(id) && (
                <button title="Close tab" onClick={() => closeIds([id])}>
                  <X />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {menu && current && (
        <div
          role="menu"
          aria-label="Request tab actions"
          className="requestTabMenu"
          style={{ left: menu.x, top: menu.y }}
          onClick={() => show(null)}
        >
          <button
            autoFocus
            role="menuitem"
            onClick={() =>
              pin(
                pinned.includes(current.id)
                  ? pinned.filter((id) => id !== current.id)
                  : [...pinned, current.id],
              )
            }
          >
            {pinned.includes(current.id) ? (
              <>
                <PinOff /> Unpin tab
              </>
            ) : (
              <>
                <Pin /> Pin tab
              </>
            )}
          </button>
          <button
            role="menuitem"
            disabled={ids.length === 1 || pinned.includes(current.id)}
            onClick={() => closeIds([current.id])}
          >
            Close tab
          </button>
          <button
            role="menuitem"
            disabled={!others.length}
            onClick={() => closeIds(others)}
          >
            Close other tabs
          </button>
          <button
            role="menuitem"
            disabled={!right.length}
            onClick={() => closeIds(right)}
          >
            Close tabs to the right
          </button>
          <button role="menuitem" disabled={!recent} onClick={restore}>
            <RotateCcw /> Reopen closed tab
          </button>
        </div>
      )}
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
