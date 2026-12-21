import { confirmDialog } from "../lib/dialogs.js";
import React, {
  useState,
  useRef,
  useLayoutEffect,
  useMemo,
  useEffect,
  useImperativeHandle,
} from "react";
import {
  FileUp,
  Trash2,
  X,
  Plus,
  Search,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  Replace,
  ReplaceAll,
  SlidersHorizontal,
} from "lucide-react";
import {
  bodyMatches,
  replaceBodyMatches,
  indentBody,
  breakBodyLine,
} from "../lib/raw-editor.js";
import { bodyModes, fieldRows, graphFields, rawTypes } from "../lib/body.js";
import { EditorMenu } from "./EditorMenus.jsx";
import { schemaValues } from "../lib/schema-values.js";
import "../styles/body.css";
import { headerRows, editHeaders, editHeaderText } from "../lib/request-fields.js";

const empty = () => ({ key: "", value: "", enabled: true, type: "text" });

function Upload({ file, index, save }) {
  const el = useRef();
  return (
    <div className="request-upload">
      <input
        ref={el}
        type="file"
        hidden
        aria-label={"Upload file " + (index + 1)}
        onChange={(e) => {
          const f = e.target.files[0];
          if (f) save(f);
          e.target.value = "";
        }}
      />
      <button
        title={file?.name || "Choose file"}
        onClick={() => el.current.click()}
      >
        <FileUp />
        <span>{file?.name || "Choose file"}</span>
      </button>
      {file && (
        <button aria-label="Clear file" onClick={() => save(undefined)}>
          <X />
        </button>
      )}
    </div>
  );
}

function HeaderEditor({ r, change, view }) {
  const [bulk, B] = useState(false);
  const lines = r.headers.split("\n").filter((s) => s.trim());
  const invalid = lines.some((l) => l.indexOf(":") < 0);
  const rows = headerRows(r);
  function save(next) {
    change(editHeaders(next));
  }
  return (
    <>
      <div className="request-toolbar">
        <strong>Request headers</strong>
        <small>
          {bulk ? "Enabled headers only" : "Use variables for secrets"}
        </small>
        <button disabled={invalid} onClick={() => B(!bulk)}>
          {bulk || invalid ? "Table" : "Bulk edit"}
        </button>
      </div>
      {bulk || invalid ? (
        <>
          <textarea
            aria-label="Request headers"
            readOnly={view}
            value={r.headers}
            placeholder="Accept: application/json"
            onChange={(e) => change(editHeaderText(r, e.target.value))}
          />
          {invalid && (
            <small role="alert">
              Use Key: value on each line to return to the table.
            </small>
          )}
        </>
      ) : (
        <div className="request-fields headerFields">
          <div className="request-field labels">
            <input
              aria-label="Enable all headers"
              type="checkbox"
              disabled={view || !rows.length}
              checked={!!rows.length && rows.every((row) => row.enabled)}
              onChange={(e) =>
                save(rows.map((row) => ({ ...row, enabled: e.target.checked })))
              }
            />
            <span>Key</span>
            <span>Value</span>
            <span>Description</span>
            <span />
          </div>
          {[...rows, ...(view ? [] : [{ ...empty(), description: "" }])].map(
            (v, i) => (
              <div
                className={"request-field" + (v.enabled ? "" : " inactive")}
                key={i}
              >
                <input
                  type="checkbox"
                  aria-label={"Enable header " + (i + 1)}
                  disabled={view || i === rows.length}
                  checked={v.enabled}
                  onChange={(e) =>
                    save(
                      rows.map((row, j) =>
                        i === j ? { ...row, enabled: e.target.checked } : row,
                      ),
                    )
                  }
                />
                {["key", "value", "description"].map((k) => (
                  <input
                    key={k}
                    aria-label={"Header " + k + " " + (i + 1)}
                    readOnly={view}
                    value={v[k]}
                    placeholder={
                      k === "key"
                        ? "Accept"
                        : k === "value"
                          ? "application/json"
                          : "Optional"
                    }
                    onChange={(e) => {
                      const next = [...rows];
                      next[i] = {
                        ...v,
                        [k]:
                          k === "key"
                            ? e.target.value.replaceAll(":", "")
                            : e.target.value,
                      };
                      save(next);
                    }}
                  />
                ))}
                <button
                  disabled={view || i === rows.length}
                  aria-label={"Remove header " + (i + 1)}
                  onClick={() => save(rows.filter((_, idx) => idx !== i))}
                >
                  {i < rows.length && <Trash2 />}
                </button>
              </div>
            ),
          )}
          {view && !rows.length && <p>No request headers</p>}
        </div>
      )}
    </>
  );
}

function GraphEditor({ body, change, view }) {
  let doc;
  try {
    doc = graphFields(body);
  } catch {
    return (
      <p role="alert">
        Invalid GraphQL data.{" "}
        {!view && (
          <button
            onClick={async () => {
              if (await confirmDialog("Clear invalid GraphQL data?"))
                change({ body: "" });
            }}
          >
            Reset GraphQL
          </button>
        )}
      </p>
    );
  }
  const edit = (key, value) =>
    change({ body: JSON.stringify({ ...doc, [key]: value }) });
  return (
    <div className="graphql-fields">
      <label>
        Query
        <textarea
          aria-label="GraphQL query"
          spellCheck={false}
          readOnly={view}
          value={doc.query}
          placeholder={"query User($id: ID!) {\n  user(id: $id) { name }\n}"}
          onChange={(e) => edit("query", e.target.value)}
        />
      </label>
      <label>
        Variables · JSON
        <textarea
          aria-label="GraphQL variables"
          spellCheck={false}
          readOnly={view}
          value={doc.variables}
          placeholder={'{ "id": "{{userId}}" }'}
          onChange={(e) => edit("variables", e.target.value)}
        />
      </label>
      <label>
        Operation name
        <input
          aria-label="GraphQL operation name"
          readOnly={view}
          placeholder="Optional"
          value={doc.operationName || ""}
          onChange={(e) => edit("operationName", e.target.value)}
        />
      </label>
    </div>
  );
}

// Tokenize incomplete JSON too. Keep punctuation and whitespace verbatim.
function highlightBody(text, mode) {
  if (mode === "text") return text;
  if (mode !== "json") {
    const pattern =
      mode === "javascript"
        ? /"[^"\n]*"|'[^'\n]*'|\b(?:const|var|let|function|return|if|else|true|false|null|new|async|await|\d+)\b/g
        : /<\/?[\w:.-]+|\b[\w:.-]+(?=\s*=)|"[^"\n]*"|'[^'\n]*'|\/?>/g;
    const nodes = [];
    let pos = 0;
    for (const m of text.matchAll(pattern)) {
      if (nodes.length > 12000) return text;
      nodes.push(
        text.slice(pos, m.index),
        <span
          key={m.index}
          className={/^["'\d]/.test(m[0]) ? "jsonValue" : "jsonKey"}
        >
          {m[0]}
        </span>,
      );
      pos = m.index + m[0].length;
    }
    return [...nodes, text.slice(pos)];
  }
  const tokens =
    /"(?:[^"\\\n]|\\[^\n])*"?|\{\{[^{}\n]*\}\}|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g;
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(tokens)) {
    // Avoid mounting thousands of spans for large generated payloads.
    if (parts.length > 12000) return text;
    const start = match.index;
    if (start > end) parts.push(text.slice(end, start));
    end = start + match[0].length;
    let next = end;
    while (next < text.length && /\s/.test(text[next])) next++;
    const key = match[0][0] === '"' && text[next] === ":";
    parts.push(
      <span key={start} className={key ? "jsonKey" : "jsonValue"}>
        {match[0]}
      </span>,
    );
  }
  parts.push(text.slice(end));
  return parts;
}

// Apply the current match across token boundaries without disturbing the
// source, syntax colors, gutter offsets or scroll synchronization.
function markBodyHit(nodes, start, width) {
  if (start == null) return nodes;
  let pos = 0;
  return React.Children.map(nodes, (node) => {
    const token = typeof node === "string" ? node : node.props.children;
    const from = Math.max(0, start - pos);
    const to = Math.min(token.length, start + width - pos);
    pos += token.length;
    if (from >= to) return node;
    const marked = (
      <>
        {token.slice(0, from)}
        <mark>{token.slice(from, to)}</mark>
        {token.slice(to)}
      </>
    );
    return typeof node === "string"
      ? marked
      : React.cloneElement(node, {}, marked);
  });
}

function editText(field, { from, to, insert, anchor, focus }) {
  field.focus({ preventScroll: true });
  field.setSelectionRange(from, to);
  // Chromium integrates insertText with the native textarea undo history.
  if (!document.execCommand?.("insertText", false, insert)) {
    field.setRangeText(insert, from, to, "end");
    field.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertReplacementText",
        data: insert,
      }),
    );
  }
  field.setSelectionRange(anchor, focus);
}

function RawBody({ children, mode, indent, ref }) {
  const input = useRef(null),
    mirror = useRef(null),
    gutter = useRef(null),
    finder = useRef(null),
    letTabExit = useRef(false);
  const [panel, setPanel] = useState("");
  const [needle, setNeedle] = useState(""),
    [replacement, setReplacement] = useState("");
  const [matchCase, toggleCase] = useState(false),
    [index, setIndex] = useState(0);
  const [problem, report] = useState("");
  const view = children.props.readOnly;
  const text = children.props.value.replace(/\r\n?/g, "\n");
  const highlighted = useMemo(() => highlightBody(text, mode), [text, mode]);
  const matches = useMemo(
    () => (panel ? bodyMatches(text, needle, matchCase) : []),
    [text, needle, matchCase, panel],
  );
  const current = Math.min(index, Math.max(0, matches.length - 1));
  const active = matches[current];
  const output = useMemo(
    () => markBodyHit(highlighted, active, needle.length),
    [highlighted, active, needle],
  );
  function open(replace = false) {
    const field = input.current;
    const selected = field.value.slice(
      field.selectionStart,
      field.selectionEnd,
    );
    if (selected && selected.length <= 1024 && !selected.includes("\n")) {
      setNeedle(selected);
      setIndex(
        Math.max(
          0,
          bodyMatches(text, selected, matchCase).indexOf(field.selectionStart),
        ),
      );
    }
    setPanel(replace && !view ? "replace" : "find");
    report("");
    finder.current?.select();
  }
  useImperativeHandle(ref, () => ({ open }));
  useLayoutEffect(() => {
    if (panel) finder.current?.select();
  }, [panel]);
  function close() {
    setPanel("");
    input.current.focus({ preventScroll: true });
    if (active != null)
      input.current.setSelectionRange(active, active + needle.length);
  }
  function move(direction) {
    if (matches.length)
      setIndex((current + direction + matches.length) % matches.length);
  }
  function replace(all) {
    if (view || active == null) return;
    try {
      const value = replaceBodyMatches(
        text,
        all ? matches : [active],
        needle.length,
        replacement,
      );
      const from = all ? 0 : active,
        to = all ? text.length : active + needle.length;
      const cursor = all ? 0 : from + replacement.length;
      editText(input.current, {
        from,
        to,
        insert: all ? value : replacement,
        anchor: cursor,
        focus: cursor,
      });
      const next = bodyMatches(value, needle, matchCase).findIndex(
        (pos) => pos >= cursor,
      );
      setIndex(Math.max(0, next));
      report("");
      finder.current?.focus({ preventScroll: true });
    } catch (error) {
      report(error.message);
    }
  }
  function keyboard(e) {
    if (e.nativeEvent.isComposing || e.defaultPrevented) return;
    const modifier = e.ctrlKey || e.metaKey;
    if (
      modifier &&
      !e.altKey &&
      !e.shiftKey &&
      ["KeyF", "KeyH"].includes(e.code)
    ) {
      e.preventDefault();
      e.stopPropagation();
      open(e.code === "KeyH");
      return;
    }
    if (e.key === "Escape") {
      if (panel) {
        e.preventDefault();
        close();
      } else letTabExit.current = true;
      return;
    }
    if (e.target !== input.current) {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (e.target.name === "replacement") replace(modifier);
        else if (e.target === finder.current) move(e.shiftKey ? -1 : 1);
        else e.target.click();
      }
      return;
    }
    const release = letTabExit.current;
    letTabExit.current = false;
    if (view || modifier || e.altKey || (release && e.key === "Tab")) return;
    const { selectionStart: start, selectionEnd: end } = input.current;
    if (e.key === "Tab") {
      e.preventDefault();
      const edit = indentBody(text, start, end, indent, e.shiftKey);
      if (edit.insert !== text.slice(edit.from, edit.to))
        editText(input.current, edit);
    } else if (e.key === "Enter" && !e.shiftKey && mode !== "text") {
      const edit = breakBodyLine(
        text,
        start,
        end,
        indent,
        mode === "json" || mode === "javascript",
      );
      if (edit.insert !== "\n") {
        e.preventDefault();
        editText(input.current, edit);
      }
    }
  }
  const lines = useMemo(() => {
    const count = text.split("\n").length;
    return Array.from({ length: count }, (_, i) => i + 1).join("\n");
  }, [text]);
  function sync() {
    const { scrollTop, scrollLeft, clientWidth, clientHeight } = input.current;
    mirror.current.style.width = clientWidth + "px";
    mirror.current.style.height = clientHeight + "px";
    gutter.current.style.height = clientHeight + "px";
    mirror.current.scrollTop = gutter.current.scrollTop = scrollTop;
    mirror.current.scrollLeft = scrollLeft;
  }
  useLayoutEffect(sync, [text]);
  useLayoutEffect(() => {
    if (active == null) return;
    const marker = mirror.current?.querySelector("mark");
    if (!marker) return;
    const field = input.current;
    if (
      marker.offsetTop < field.scrollTop ||
      marker.offsetTop + marker.offsetHeight >
        field.scrollTop + field.clientHeight
    )
      field.scrollTop = Math.max(0, marker.offsetTop - field.clientHeight / 2);
    if (
      marker.offsetLeft < field.scrollLeft ||
      marker.offsetLeft + marker.offsetWidth >
        field.scrollLeft + field.clientWidth
    )
      field.scrollLeft = Math.max(0, marker.offsetLeft - 24);
    sync();
  }, [active, panel, needle, text]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(sync);
    observer.observe(input.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      className={"jsonBody" + (panel ? " findingBody" : "")}
      onKeyDown={keyboard}
    >
      {panel && (
        <div
          className="bodyFind"
          role="search"
          aria-label="Request body search"
        >
          <div className="bodyFindRow">
            {!view && (
              <button
                aria-label="Toggle replace"
                title="Replace (Ctrl+H)"
                aria-expanded={panel === "replace"}
                onClick={() =>
                  setPanel(panel === "replace" ? "find" : "replace")
                }
              >
                <ChevronRight />
              </button>
            )}
            <input
              ref={finder}
              aria-label="Find in request body"
              placeholder="Find"
              value={needle}
              autoComplete="off"
              spellCheck={false}
              maxLength={1024}
              onChange={(e) => {
                setNeedle(e.target.value);
                setIndex(0);
                report("");
              }}
            />
            <button
              title="Match case"
              aria-label="Match case"
              aria-pressed={matchCase}
              onClick={() => {
                toggleCase(!matchCase);
                setIndex(0);
              }}
            >
              Aa
            </button>
            <span aria-live="polite">
              {matches.length
                ? current + 1 + " / " + matches.length
                : needle
                  ? "No results"
                  : "0 / 0"}
            </span>
            <button
              aria-label="Previous match"
              title="Previous (Shift+Enter)"
              disabled={!matches.length}
              onClick={() => move(-1)}
            >
              <ArrowUp />
            </button>
            <button
              aria-label="Next match"
              title="Next (Enter)"
              disabled={!matches.length}
              onClick={() => move(1)}
            >
              <ArrowDown />
            </button>
            <button
              aria-label="Close body search"
              title="Close (Esc)"
              onClick={close}
            >
              <X />
            </button>
          </div>
          {panel === "replace" && !view && (
            <div className="bodyFindRow bodyReplaceRow">
              <input
                name="replacement"
                aria-label="Replace with"
                placeholder="Replace"
                autoComplete="off"
                spellCheck={false}
                value={replacement}
                maxLength={8192}
                onChange={(e) => {
                  setReplacement(e.target.value);
                  report("");
                }}
              />
              <button
                aria-label="Replace match"
                title="Replace (Enter)"
                disabled={!matches.length}
                onClick={() => replace(false)}
              >
                <Replace />
              </button>
              <button
                aria-label="Replace all matches"
                title="Replace all (Ctrl+Enter)"
                disabled={!matches.length}
                onClick={() => replace(true)}
              >
                <ReplaceAll />
              </button>
            </div>
          )}
          {problem && <small role="alert">{problem}</small>}
        </div>
      )}
      <div className="jsonLines" ref={gutter} aria-hidden="true">
        {lines}
      </div>
      <div className="jsonSource">
        <div className="jsonMirror" ref={mirror} aria-hidden="true">
          {output}
          {text.endsWith("\n") && "\u200b"}
        </div>
        {React.cloneElement(children, {
          ref: input,
          onScroll: sync,
          "aria-keyshortcuts": "Control+f Meta+f Control+h",
          title:
            "Find (Ctrl+F) · Replace (Ctrl+H) · Indent (Tab) · Outdent (Shift+Tab) · Esc then Tab to leave",
          wrap: "off",
        })}
      </div>
    </div>
  );
}

function formatXML(source, indentUnit) {
  if (/<!DOCTYPE/i.test(source)) throw Error();
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.querySelector("parsererror")) throw Error();
  function indent(node, depth) {
    if (depth > 80 || node.getAttribute("xml:space") === "preserve") return;
    const nodes = Array.from(node.childNodes);
    if (
      !node.children.length ||
      nodes.some(
        (n) => n.nodeType === 4 || (n.nodeType === 3 && n.nodeValue.trim()),
      )
    )
      return;
    const pad = "\n" + indentUnit.repeat(depth);
    for (const child of nodes) {
      if (child.nodeType === 3) {
        child.remove();
        continue;
      }
      node.insertBefore(doc.createTextNode(pad + indentUnit), child);
      if (child.nodeType === 1) indent(child, depth + 1);
    }
    node.append(doc.createTextNode(pad));
  }
  indent(doc.documentElement, 0);
  const declaration = source.match(/^<\?xml\s[^?]*\?>/)?.[0];
  return (
    (declaration ? declaration + "\n" : "") +
    new XMLSerializer().serializeToString(doc)
  );
}

function SchemaCheck({ body, schema, setSchema, variables }) {
  const [message, report] = useState("");
  const job = useRef(null);
  const [resolve, setResolve] = useState(true);
  const resolved = schemaValues(variables);
  const signature = resolve ? JSON.stringify(resolved) : "";
  useEffect(() => {
    report("");
    return () => job.current?.();
  }, [schema, body, resolve, signature]);
  function validate() {
    job.current?.();
    const worker = new Worker(
      new URL("../lib/body-schema.worker.js", import.meta.url),
      { type: "module" },
    );
    const timer = setTimeout(() => finish("Validation timed out."), 3000);
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    function finish(text) {
      stop();
      report(text);
    }
    job.current = stop;
    worker.onmessage = (e) => finish(e.data);
    worker.onerror = () => finish("Unable to run the schema validator.");
    report("Checking…");
    worker.postMessage({ body, schema, values: resolve ? resolved : null });
  }
  return (
    <div className="bodySchema">
      <div>
        <strong>JSON Schema · draft 7</strong>
        <label title="Resolve ordinary variables and generate sample dynamic data. Scripts and private values are excluded.">
          <input
            type="checkbox"
            checked={resolve}
            onChange={(e) => setResolve(e.target.checked)}
          />
          Resolve variables
        </label>
        <button onClick={validate} disabled={!schema.trim()}>
          Validate body
        </button>
      </div>
      <textarea
        aria-label="JSON Schema"
        spellCheck={false}
        maxLength={100000}
        placeholder='{"type":"object","required":["name"]}'
        value={schema}
        onChange={(e) => setSchema(e.target.value)}
      />
      {message && <div role="status">{message}</div>}
    </div>
  );
}

function RequestBody({
  r,
  change,
  view,
  files = {},
  setFiles,
  schema = "",
  setSchema,
  variables,
}) {
  const [schemaOpen, showSchema] = useState(false);
  const editor = useRef(null);
  const [indent, setIndent] = useState(() => {
    try {
      const value = localStorage.getItem("relay.bodyIndent");
      if (["  ", "    ", "\t"].includes(value)) return value;
    } catch {}
    return "  ";
  });
  const [error, F] = useState("");
  const mode = r.bodyMode || "json",
    multipart = mode === "formdata",
    form = multipart || mode === "urlencoded";
  let rows = [],
    invalid = false;
  if (form)
    try {
      rows = fieldRows(r.body);
    } catch {
      invalid = true;
    }
  async function switchMode(next) {
    const keepRaw =
      (Object.hasOwn(rawTypes, mode) || mode === "none") &&
      (Object.hasOwn(rawTypes, next) || next === "none");
    const keepRows =
      form && ["formdata", "urlencoded"].includes(next) && !invalid;
    const loseFiles =
      rows.some((row) => row.type === "file") && next === "urlencoded";
    if (
      ((!keepRaw && !keepRows && r.body && r.body !== "[]") ||
        loseFiles ||
        Object.values(files).some(Boolean)) &&
      !(await confirmDialog(
        "Changing format will clear incompatible fields and file selections. Continue?",
      ))
    )
      return;
    F("");
    setFiles({});
    const body = keepRaw
      ? r.body
      : keepRows
        ? JSON.stringify(rows.filter((row) => row.type !== "file"))
        : "";
    change({ bodyMode: next, body });
  }
  function save(next) {
    change({ body: JSON.stringify(next) });
  }
  function update(i, props) {
    const next = [...rows];
    next[i] = { ...(rows[i] || empty()), ...props };
    save(next);
  }
  function remove(i) {
    const nextFiles = {};
    for (const [idx, file] of Object.entries(files))
      if (Number(idx) !== i)
        nextFiles[Number(idx) > i ? Number(idx) - 1 : idx] = file;
    setFiles(nextFiles);
    save(rows.filter((_, idx) => idx !== i));
  }
  function format() {
    try {
      change({
        body:
          mode === "xml"
            ? formatXML(r.body, indent)
            : JSON.stringify(JSON.parse(r.body), null, indent),
      });
      F("");
    } catch {
      F(
        mode === "xml"
          ? "Enter well-formed XML without a DOCTYPE."
          : "Enter valid JSON before formatting. Unquoted variables are resolved only on send.",
      );
    }
  }
  const raw = Object.hasOwn(rawTypes, mode);
  const lastRaw = useRef(raw ? mode : "json");
  useEffect(() => {
    if (raw) lastRaw.current = mode;
  }, [mode, raw]);
  return (
    <>
      <div className="request-toolbar bodyModes">
        <div className="bodyChoices" role="radiogroup" aria-label="Body format">
          {Object.entries({
            none: "none",
            formdata: "form-data",
            urlencoded: "x-www-form-urlencoded",
            raw: "raw",
            binary: "binary",
            graphql: "GraphQL",
          }).map(([id, label]) => (
            <label key={id}>
              <input
                type="radio"
                name="body-kind"
                disabled={view}
                checked={id === "raw" ? raw : mode === id}
                onChange={() => switchMode(id === "raw" ? lastRaw.current : id)}
              />
              {label}
            </label>
          ))}
        </div>
        {raw && (
          <select
            aria-label="Body type"
            value={mode}
            disabled={view}
            onChange={(e) => switchMode(e.target.value)}
          >
            {Object.keys(rawTypes).map((key) => (
              <option key={key} value={key}>
                {key === "text" ? "Text" : bodyModes[key]}
              </option>
            ))}
          </select>
        )}
        <small>
          {["GET", "HEAD"].includes(r.method)
            ? "Ignored for " + r.method
            : multipart || mode === "binary"
              ? "Files stay in this session"
              : ""}
        </small>
        {raw && (
          <EditorMenu label="Body editor options" className="bodyMenu">
            <button
              aria-label="Search request body"
              onClick={() => editor.current?.open()}
            >
              <Search /> Find <kbd>Ctrl F</kbd>
            </button>
            {!view && (
              <label>
                Indentation
                <select
                  className="bodyIndent"
                  aria-label="Body indentation"
                  value={indent}
                  onChange={(e) => {
                    setIndent(e.target.value);
                    try {
                      localStorage.setItem("relay.bodyIndent", e.target.value);
                    } catch {}
                    e.target.closest("[popover]").hidePopover();
                  }}
                >
                  <option value="  ">2 spaces</option>
                  <option value="    ">4 spaces</option>
                  <option value={"\t"}>Tabs</option>
                </select>
              </label>
            )}
          </EditorMenu>
        )}
        {mode === "json" && (
          <button
            className="bodySchemaButton"
            aria-expanded={schemaOpen}
            onClick={() => showSchema(!schemaOpen)}
          >
            <SlidersHorizontal />
            Schema
          </button>
        )}
        {["json", "xml"].includes(mode) && !view && (
          <button
            onClick={format}
            disabled={!r.body}
            title="Beautify (Ctrl+Alt+B)"
          >
            Beautify
          </button>
        )}
        {form && !view && !invalid && (
          <button onClick={() => save([...rows, empty()])}>
            <Plus />
            Field
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {schemaOpen && mode === "json" && (
        <SchemaCheck
          body={r.body}
          schema={schema}
          setSchema={setSchema}
          variables={variables}
        />
      )}
      {mode === "none" ? (
        <p>No body will be sent.</p>
      ) : mode === "graphql" ? (
        <GraphEditor body={r.body} change={change} view={view} />
      ) : mode === "binary" ? (
        <Upload
          index={0}
          file={files[0]}
          save={(file) => setFiles({ 0: file })}
        />
      ) : !form ? (
        <RawBody mode={mode} ref={editor} indent={indent}>
          <textarea
            aria-label="Request body"
            onKeyDown={(e) => {
              if (
                !view &&
                ["json", "xml"].includes(mode) &&
                e.altKey &&
                (e.ctrlKey || e.metaKey) &&
                e.code === "KeyB"
              ) {
                e.preventDefault();
                format();
              }
            }}
            spellCheck={false}
            readOnly={view}
            value={r.body}
            placeholder={
              mode === "json" ? '{ "name": "{{name}}" }' : "Enter text"
            }
            onChange={(e) => {
              change({ body: e.target.value });
              F("");
            }}
          />
        </RawBody>
      ) : invalid ? (
        <p role="alert">
          Invalid form fields.
          {!view && (
            <button
              onClick={async () => {
                if (await confirmDialog("Clear invalid form fields?")) {
                  save([]);
                  setFiles({});
                }
              }}
            >
              Reset form
            </button>
          )}
        </p>
      ) : (
        <div className="request-fields">
          <div
            className={
              "request-field labels " + (multipart ? "multipart" : "encoded")
            }
          >
            <span>On</span>
            <span>Key</span>
            {multipart && <span>Type</span>}
            <span>Value</span>
            <span />
          </div>
          {(rows.length || view ? rows : [empty()]).map((v, i) => (
            <div
              key={i}
              className={
                "request-field " + (multipart ? "multipart" : "encoded")
              }
            >
              <input
                aria-label={"Enable field " + (i + 1)}
                type="checkbox"
                disabled={view}
                checked={v.enabled}
                onChange={(e) => update(i, { enabled: e.target.checked })}
              />
              <input
                aria-label={"Field key " + (i + 1)}
                readOnly={view}
                placeholder="Key"
                value={v.key}
                onChange={(e) => update(i, { key: e.target.value })}
              />
              {multipart && (
                <select
                  aria-label={"Field type " + (i + 1)}
                  disabled={view}
                  value={v.type}
                  onChange={(e) => {
                    update(i, { type: e.target.value, value: "" });
                    setFiles({ ...files, [i]: undefined });
                  }}
                >
                  <option value="text">Text</option>
                  <option value="file">File</option>
                </select>
              )}
              {v.type === "file" ? (
                <Upload
                  index={i}
                  file={files[i]}
                  save={(file) => setFiles({ ...files, [i]: file })}
                />
              ) : (
                <input
                  aria-label={"Field value " + (i + 1)}
                  readOnly={view}
                  placeholder="Value"
                  value={v.value}
                  onChange={(e) => update(i, { value: e.target.value })}
                />
              )}
              <button
                disabled={view || !rows.length}
                aria-label={"Remove field " + (i + 1)}
                onClick={() => remove(i)}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
export function BodyEditor(props) {
  return props.tab === "Headers" ? (
    <HeaderEditor key={props.r.id} {...props} />
  ) : (
    <RequestBody key={props.r.id} {...props} />
  );
}
