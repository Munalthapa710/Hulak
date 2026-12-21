import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  Star,
  ChevronRight,
  Copy,
  ArrowUpLeft,
  Wrench,
} from "lucide-react";
import "../styles/navigate.css";
export function matches(item, q) {
  const text = [item.name, item.method, item.group, item.url, item.status]
    .join(" ")
    .toLowerCase();
  return q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
export function Jump({ items, stars, tools, open, choose, close }) {
  const [q, Q] = useState(""),
    [index, I] = useState(0),
    box = useRef();
  const results = [
    ...items.filter((i) => stars.includes(i.id)),
    ...items.filter((i) => !stars.includes(i.id)),
    ...tools.map(([name, , group]) => ({ name, group, tool: true })),
  ].filter((i) => matches(i, q));
  const active = Math.min(index, results.length - 1);
  useEffect(() => {
    box.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [active, q]);
  function go(i) {
    if (!i) return;
    if (i.tool) choose(i.name);
    else {
      close();
      open(i);
    }
  }
  return (
    <div
      className="jump"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
        if (e.target.tagName !== "INPUT" || e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          go(results[active]);
        }
        if (["ArrowDown", "ArrowUp"].includes(e.key) && results.length) {
          e.preventDefault();
          I(
            (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
              results.length,
          );
        }
      }}
    >
      <label className="search">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-label="Find requests and tools"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="jumpResults"
          aria-activedescendant={active >= 0 ? "jump" + active : undefined}
          placeholder="Request, URL, method or tool…"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            I(0);
          }}
        />
      </label>
      <div ref={box} role="listbox" id="jumpResults" aria-label="Matches">
        {results.map((i, n) => (
          <button
            type="button"
            role="option"
            tabIndex={-1}
            id={"jump" + n}
            key={i.tool ? "tool:" + i.name : "req:" + i.id}
            aria-selected={n === active}
            onClick={() => go(i)}
          >
            {i.tool ? <Wrench /> : <em className={i.method}>{i.method}</em>}
            <span>
              {i.name}
              <small>{i.group}</small>
            </span>
            {!i.tool && stars.includes(i.id) && <Star fill="currentColor" />}
            <ChevronRight />
          </button>
        ))}
        {!results.length && <p>No matches. Try another name or method.</p>}
      </div>
      <small>↑ ↓ Navigate · Enter Open · Esc Close</small>
    </div>
  );
}
export function JsonExplorer({ raw, copy }) {
  const [path, P] = useState([]),
    [filter, F] = useState(""),
    [limit, L] = useState(80);
  const root = useMemo(() => {
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }, [raw]);
  if (root === undefined) return <p>Tree view requires a JSON response.</p>;
  const node = path.reduce((v, k) => v[k], root);
  const container = node !== null && typeof node === "object";
  const keys = container
    ? Object.keys(node).filter((k) =>
        k.toLowerCase().includes(filter.toLowerCase()),
      )
    : [];
  const pointer = (parts) =>
    parts
      .map((k) => "/" + k.replaceAll("~", "~0").replaceAll("/", "~1"))
      .join("");
  function go(parts) {
    P(parts);
    F("");
    L(80);
  }
  function controls(v, parts) {
    return (
      <>
        {!!parts.length && (
          <button
            title="Copy JSON Pointer"
            aria-label={"Copy path " + pointer(parts)}
            onClick={() => copy(pointer(parts))}
          >
            Path
          </button>
        )}
        <button
          title="Copy value"
          aria-label={"Copy value " + pointer(parts)}
          onClick={() => copy(typeof v === "string" ? v : JSON.stringify(v))}
        >
          <Copy />
        </button>
      </>
    );
  }
  return (
    <div className="jsonTree">
      <div className="row">
        <button disabled={!path.length} onClick={() => go(path.slice(0, -1))}>
          <ArrowUpLeft />
          Up
        </button>
        <button onClick={() => go([])}>Root</button>
        <code>{pointer(path) || "/"}</code>
        {controls(node, path)}
      </div>
      {container ? (
        <>
          <label className="search">
            <Search />
            <input
              placeholder="Filter keys at this level"
              value={filter}
              onChange={(e) => {
                F(e.target.value);
                L(80);
              }}
            />
            <small>{keys.length} fields</small>
          </label>
          {keys.slice(0, limit).map((k) => {
            const v = node[k],
              parts = [...path, k],
              nested = v !== null && typeof v === "object";
            return (
              <div className="row" key={k}>
                <button
                  className="jsonField"
                  disabled={!nested}
                  onClick={() => go(parts)}
                >
                  {nested && <ChevronRight />}
                  <code>{k || '""'}</code>
                  <span>
                    {nested
                      ? Array.isArray(v)
                        ? "Array [" + v.length + "]"
                        : "Object"
                      : JSON.stringify(v).slice(0, 200)}
                  </span>
                </button>
                {controls(v, parts)}
              </div>
            );
          })}
          {!keys.length && (
            <p>{filter ? "No matching keys." : "Empty container."}</p>
          )}
          {keys.length > limit && (
            <button onClick={() => L(limit + 80)}>Show more</button>
          )}
        </>
      ) : (
        <pre>{JSON.stringify(node)}</pre>
      )}
    </div>
  );
}
