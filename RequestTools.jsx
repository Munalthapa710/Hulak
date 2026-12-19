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
export function paramsFor(r) {
  if (Array.isArray(r.params)) return r.params;
  return [
    ...new URLSearchParams(r.url.split("#")[0].split("?").slice(1).join("?")),
  ].map(([key, value]) => ({ key, value, enabled: true, description: "" }));
}
export function Params({ r, view, change }) {
  const pairs = paramsFor(r);
  const [bulk, B] = useState(null);
  function update(next) {
    const start = r.url.split(/[?#]/)[0];
    const hash = r.url.includes("#") ? r.url.slice(r.url.indexOf("#")) : "";
    const q = new URLSearchParams(
      next
        .filter((p) => p.enabled && (p.key || p.value))
        .map((p) => [p.key, p.value]),
    )
      .toString()
      .replaceAll("%7B", "{")
      .replaceAll("%7D", "}")
      .replaceAll("%24", "$");
    change({ url: start + (q ? "?" + q : "") + hash, params: next });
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
    </div>
  );
}
export function RequestTabs({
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
        disabled={!result?.raw}
        onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob([result.raw], { type: "text/plain" }),
          );
          a.download = "response.txt";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }}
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
