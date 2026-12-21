import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock3,
  ArrowDownToLine,
  Copy,
  Filter,
  X,
  Search,
  Eraser,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { selectJson, selectXml, suggestPaths } from "../lib/response-filter.js";
import "../styles/response-inspector.css";

export function ResponseMetrics({ result }) {
  const first = result.firstByte;
  const size = new TextEncoder().encode(
    result.headers.replaceAll("\n", "\r\n"),
  ).length;
  return (
    <>
      <div className="metric">
        <button aria-label="Response timing">
          <Clock3 />
          {result.time} ms
        </button>
        <div className="metricCard" role="tooltip">
          <strong>Response time · {result.time} ms</strong>
          {["DNS", "TCP", "TLS"].map(
            (stage) =>
              result.timings?.[stage] != null && (
                <span key={stage}>
                  {stage}
                  <b>{result.timings[stage]} ms</b>
                </span>
              ),
          )}
          {first != null && (
            <>
              <span>
                Waiting for headers <b>{first} ms</b>
              </span>
              <meter min="0" max={Math.max(1, result.time)} value={first} />
              <span>
                Body and decoding <b>{result.time - first} ms</b>
              </span>
              <meter
                min="0"
                max={Math.max(1, result.time)}
                value={result.time - first}
              />
            </>
          )}
        </div>
      </div>
      <div className="metric">
        <button aria-label="Response size">
          <ArrowDownToLine />
          {result.size} B
        </button>
        <div className="metricCard" role="tooltip">
          <strong>Response size</strong>
          <span>
            Decoded body <b>{result.size.toLocaleString()} B</b>
          </span>
          <span>
            Visible header text <b>{size.toLocaleString()} B</b>
          </span>
        </div>
      </div>
    </>
  );
}

// Only recreate a small set of formatting elements. The parsed nodes,
// attributes, URLs and styles never enter the live document.
const allowed = new Set(
  "p div span strong em b i h1 h2 h3 h4 h5 h6 ul ol li pre code blockquote br hr table thead tbody tr th td".split(
    " ",
  ),
);
const omit = new Set(
  "script style iframe link base meta svg math object embed noscript template head".split(
    " ",
  ),
);
function htmlPreview(raw) {
  if (raw.length > 300000) return "HTML preview is limited to 300 KB.";
  const template = document.createElement("template");
  template.innerHTML = raw;
  let count = 0;
  function visit(node, depth) {
    if (depth > 40 || ++count > 5000)
      throw Error("HTML preview is too complex.");
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || omit.has(node.localName)) return null;
    const tag = allowed.has(node.localName) ? node.localName : React.Fragment;
    return React.createElement(
      tag,
      { key: count },
      ...Array.from(node.childNodes, (n) => visit(n, depth + 1)),
    );
  }
  try {
    return Array.from(template.content.childNodes, (n) => visit(n, 0));
  } catch (error) {
    return error.message;
  }
}

function ImagePreview({ file }) {
  const canvas = useRef(null);
  const [error, fail] = useState("");
  useEffect(() => {
    let done = false;
    fail("");
    createImageBitmap(file)
      .then((bitmap) => {
        try {
          if (done) return;
          const scale = Math.min(
            1,
            2048 / Math.max(bitmap.width, bitmap.height),
          );
          const el = canvas.current;
          el.width = Math.max(1, Math.round(bitmap.width * scale));
          el.height = Math.max(1, Math.round(bitmap.height * scale));
          el.getContext("2d").drawImage(bitmap, 0, 0, el.width, el.height);
        } finally {
          bitmap.close();
        }
      })
      .catch(() => {
        if (!done) fail("Unable to decode this image.");
      });
    return () => {
      done = true;
    };
  }, [file]);
  return error || <canvas ref={canvas} aria-label="Response image" />;
}

export function ResponsePreview({ result }) {
  const rendered = useMemo(() => {
    if (result.mime === "text/html")
      return <div className="safeMarkup">{htmlPreview(result.raw)}</div>;
    if (/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(result.mime))
      return <ImagePreview file={result.file} />;
    if (result.hex)
      return "Preview unavailable for this binary type. Use Body for a hex view.";
    return <pre>{result.body}</pre>;
  }, [result]);
  return <div className="responsePreview">{rendered}</div>;
}

// Filters belong to the specific response, including history snapshots.
// A weak key avoids retaining responses or saving private queries on disk.
const previousFilters = new WeakMap();

function showMatches(matches) {
  if (!matches.length) return "No matches";
  // Recursive paths can return overlapping subtrees many times. Limit the
  // rendered size before pretty-printing, including the cost of indentation.
  let budget = 4000000;
  const depth = new WeakMap();
  return JSON.stringify(
    matches.length === 1 ? matches[0] : matches,
    function (key, value) {
      const level = (depth.get(this) ?? -1) + 1;
      if (value && typeof value === "object") depth.set(value, level);
      budget -=
        key.length +
        level * 2 +
        8 +
        (typeof value === "string" ? value.length : 0);
      if (budget < 0 || level > 160)
        throw Error("Too much output. Narrow the filter.");
      return value;
    },
    2,
  );
}

function matchPositions(text, query) {
  if (!query) return [];
  const regex = new RegExp(query.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&"), "gi");
  const hits = [];
  for (const hit of text.matchAll(regex)) {
    hits.push(hit.index);
    if (hits.length >= 1000) break;
  }
  return hits;
}

export function ResponseFilter({ result, copy, close }) {
  const html = result.mime === "text/html";
  const xml = html || result.mime?.includes("xml");
  const [path, edit] = useState(
    () => previousFilters.get(result) ?? (xml ? "/*" : "$"),
  );
  const [applied, setApplied] = useState(path);
  const [complete, showOptions] = useState(false);
  const [selected, select] = useState(0);
  const [find, search] = useState(null);
  const [hit, choose] = useState(0);
  const input = useRef(null),
    active = useRef(null),
    searchInput = useRef(null);
  useEffect(() => {
    previousFilters.set(result, path);
    const timer = setTimeout(() => setApplied(path), 150);
    return () => clearTimeout(timer);
  }, [path, result]);
  const { text, error, count } = useMemo(() => {
    if (!applied.trim()) return { text: result.body ?? result.raw };
    try {
      const matches = xml
        ? selectXml(result.raw, applied, html)
        : selectJson(result.raw, applied);
      return { text: showMatches(matches), count: matches.length };
    } catch (err) {
      return { error: err.message, text: "" };
    }
  }, [applied, result, xml, html]);
  const options = useMemo(
    () =>
      complete && !xml && path === applied
        ? suggestPaths(result.raw, path)
        : [],
    [complete, xml, path, applied, result],
  );
  const hits = useMemo(() => matchPositions(text, find), [find, text]);
  const index = hit < hits.length ? hit : 0;
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest" });
  }, [hits, index]);
  function apply(value) {
    edit(value);
    setApplied(value);
    showOptions(false);
    choose(0);
    input.current.focus();
  }
  function next(delta) {
    if (hits.length) choose((index + hits.length + delta) % hits.length);
  }
  const pending = path !== applied;
  const warning = pending
    ? ""
    : error || (count === 0 ? "No matching values." : "");
  const mode = xml ? "XPath" : "JSONPath";
  return (
    <div
      className="pathFilter"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
          e.preventDefault();
          search(find ?? "");
          searchInput.current?.select();
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(path);
        }}
      >
        <span className={"filterSymbol" + (applied.trim() ? " enabled" : "")}>
          <Filter />
        </span>
        <div className="filterField">
          <input
            autoFocus
            ref={input}
            value={path}
            autoComplete="off"
            spellCheck={false}
            aria-label={mode}
            aria-invalid={!pending && !!error}
            role="combobox"
            aria-expanded={!!options.length}
            aria-controls={options.length ? "pathSuggestions" : undefined}
            aria-activedescendant={
              options.length ? "suggestPath" + selected : undefined
            }
            className={warning ? (error ? "invalidPath" : "emptyPath") : ""}
            title={warning || mode}
            placeholder={xml ? "//item" : "$.data[*].name"}
            onBlur={() => showOptions(false)}
            onFocus={() => showOptions(true)}
            onChange={(e) => {
              edit(e.target.value);
              select(0);
              showOptions(true);
              choose(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (options.length) showOptions(false);
                else close();
              } else if (
                options.length &&
                ["ArrowUp", "ArrowDown", "Enter", "Tab"].includes(e.key) &&
                !e.shiftKey
              ) {
                e.preventDefault();
                if (e.key === "Tab" || e.key === "Enter")
                  apply(options[selected] || options[0]);
                else
                  select(
                    (selected +
                      options.length +
                      (e.key === "ArrowDown" ? 1 : -1)) %
                      options.length,
                  );
              }
            }}
          />
          {path && (
            <button
              type="button"
              className="resetPath"
              aria-label="Clear filter"
              title="Clear filter"
              onClick={() => apply("")}
            >
              <Eraser />
            </button>
          )}
          {!!options.length && (
            <div
              className="pathSuggestions"
              id="pathSuggestions"
              role="listbox"
              aria-label="Suggested paths"
              onMouseDown={(e) => e.preventDefault()}
            >
              {options.map((value, i) => (
                <button
                  id={"suggestPath" + i}
                  type="button"
                  role="option"
                  key={value}
                  tabIndex={-1}
                  aria-selected={i === selected}
                  onClick={() => apply(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className="applyPath">Apply</button>
        <button
          type="button"
          aria-label="Find in filtered response"
          title="Find (Ctrl+F)"
          aria-pressed={find !== null}
          onClick={() => search(find === null ? "" : null)}
        >
          <Search />
        </button>
        <button
          type="button"
          aria-label="Copy filtered response"
          title="Copy filtered response"
          disabled={pending || !!error || count === 0}
          onClick={() => copy(text)}
        >
          <Copy />
        </button>
        <button
          type="button"
          aria-label="Close filter"
          title="Close filter"
          onClick={close}
        >
          <X />
        </button>
      </form>
      {find !== null && (
        <div className="filterFind">
          <input
            ref={searchInput}
            autoFocus
            value={find}
            aria-label="Search filtered text"
            placeholder="Find in results"
            maxLength={200}
            onChange={(e) => {
              search(e.target.value);
              choose(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                search(null);
                input.current.focus();
              }
              if (e.key === "Enter") {
                e.preventDefault();
                next(e.shiftKey ? -1 : 1);
              }
            }}
          />
          <small>
            {hits.length ? index + 1 : 0} of {hits.length}
            {hits.length === 1000 ? "+" : ""}
          </small>
          <button
            type="button"
            disabled={!hits.length}
            aria-label="Previous match"
            onClick={() => next(-1)}
          >
            <ChevronUp />
          </button>
          <button
            type="button"
            disabled={!hits.length}
            aria-label="Next match"
            onClick={() => next(1)}
          >
            <ChevronDown />
          </button>
          <button
            type="button"
            aria-label="Close search"
            onClick={() => {
              search(null);
              input.current.focus();
            }}
          >
            <X />
          </button>
        </div>
      )}
      <div className="filterState" aria-live="polite">
        <span>{mode}</span>
        {pending ? (
          "Filtering…"
        ) : error ? (
          <span role="alert">{error}</span>
        ) : count === undefined ? (
          "Full response"
        ) : (
          <span className={count === 0 ? "emptyCount" : ""}>
            {count} {count === 1 ? "match" : "matches"}
          </span>
        )}
      </div>
      {!error && (
        <pre tabIndex={0}>
          {hits.map((start, i) => (
            <React.Fragment key={start}>
              {text.slice(i ? hits[i - 1] + find.length : 0, start)}
              <mark
                ref={i === index ? active : null}
                className={i === index ? "selectedHit" : ""}
              >
                {text.slice(start, start + find.length)}
              </mark>
            </React.Fragment>
          ))}
          {text.slice(hits.length ? hits.at(-1) + find.length : 0)}
        </pre>
      )}
    </div>
  );
}
