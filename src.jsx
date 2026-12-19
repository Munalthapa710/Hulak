import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Zap,
  Plus,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Search,
  History,
  Layers,
  Users,
  Save,
  Send,
  Copy,
  Download,
  Upload,
  X,
  Trash2,
  Globe,
  PanelLeft,
  SlidersHorizontal,
  Check,
  Lock,
  SquareTerminal,
  Clock3,
  ArrowDownToLine,
} from "lucide-react";
import {
  build,
  parse,
  make,
  methods,
  sensitive,
  toPostman,
  fromPostman,
} from "./core";
import "./style.css";
import { Account, Session, Invite } from "./Account";
const root = location.origin,
  sample = root + "/api/demo",
  users = "Users",
  projects = "Projects";
const defaults = [
  make("List users", users, "GET", sample + "?limit=3&page=1"),
  make("Get user by ID", users, "GET", sample + "?id=1"),
  make("Create user", users, "POST", sample, '{\n  "name": "Maya"\n}'),
  make("Update user", users, "PUT", sample + "?id=1", "{}"),
  make("Delete user", users, "DELETE", sample + "?id=1"),
  make("List projects", projects, "GET", sample + "?resource=projects"),
  make("Create project", projects, "POST", sample + "?resource=projects", "{}"),
];
const shared = location.hash.startsWith("#team/"),
  [, id, key] = location.hash.split("/"),
  personalKey = "relay-v1";
window.onhashchange = () => location.reload();
async function team(method = "GET", items, version, name) {
  const res = await fetch("/api/team?id=" + id, {
    method,
    headers: {
      ...(key ? { Authorization: "Bearer " + key } : {}),
      "Content-Type": "application/json",
    },
    body: items ? JSON.stringify({ doc: { items }, version, name }) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Sync failed");
  return data;
}
function App({ user }) {
  const storageKey = user ? personalKey + ":" + user.email : personalKey;
  const local = localStorage.getItem(storageKey);
  const initial = shared ? [] : local ? JSON.parse(local) : defaults;
  const [role, roleSet] = useState("viewer"),
    [teamName, nameSet] = useState("Team workspace");
  const [items, set] = useState(initial),
    [active, select] = useState(initial[0]?.id),
    [tab, T] = useState("Params"),
    [output, O] = useState("Body"),
    [filter, F] = useState(""),
    [history, H] = useState([]),
    [section, S] = useState("Collections"),
    [collapsed, C] = useState([projects]),
    [modal, M] = useState(""),
    [env, E] = useState("Local"),
    [vars, V] = useState({ Local: "", Development: "", Production: "" }),
    [auth, A] = useState({}),
    [responses, R] = useState({}),
    [busy, B] = useState(false),
    [notice, N] = useState(""),
    [mobile, L] = useState(false),
    [version, W] = useState(""),
    [viewer, Y] = useState(""),
    [dirty, D] = useState(false),
    [sync, Z] = useState("Connecting"),
    [saving, G] = useState(false);
  const timer = useRef(),
    abort = useRef(),
    file = useRef();
  const r = items.find((i) => i.id === active) || items[0],
    view = shared && role === "viewer",
    result = responses[r?.id];
  function toast(s) {
    N(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => N(""), 4800);
  }
  useEffect(() => {
    if (!shared || saving) return;
    let done = false,
      pending = false,
      again = false;
    async function read() {
      if (pending) {
        again = true;
        return;
      }
      pending = true;
      try {
        const data = await team();
        if (done) return;
        Y(data.viewer);
        roleSet(data.role);
        nameSet(data.name || "Team workspace");
        if (version !== data.version) {
          if (dirty) {
            Z("Conflict • reload");
            return;
          }
          set(data.doc.items);
          W(data.version);
          R({});
        }
        Z("Synced");
      } catch (e) {
        if (!done) Z(e.message);
      } finally {
        pending = false;
        if (again && !done) {
          again = false;
          read();
        }
      }
    }
    const controller = new AbortController();
    async function listen() {
      while (!done) {
        try {
          const res = await fetch("/api/team?action=stream&id=" + id, {
            headers: key ? { Authorization: "Bearer " + key } : {},
            signal: controller.signal,
          });
          if (!res.ok) {
            read();
            if ([401, 403, 404].includes(res.status)) return;
            throw Error();
          }
          const reader = res.body
            .pipeThrough(new TextDecoderStream())
            .getReader();
          let buf = "";
          while (!done) {
            const { value, done: end } = await reader.read();
            if (end) break;
            buf += value;
            const events = buf.split("\n\n");
            buf = events.pop();
            if (events.some((e) => e.startsWith("data:"))) read();
          }
        } catch {
          if (!done) {
            Z("Reconnecting");
            read();
          }
        }
        if (!done) await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
    listen();
    window.addEventListener("focus", read);
    return () => {
      done = true;
      controller.abort();
      window.removeEventListener("focus", read);
    };
  }, [version, dirty, saving]);
  useEffect(() => {
    if (!shared && !local) send(defaults[0]);
  }, []);
  useEffect(() => {
    function warn(e) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function update(next) {
    if (view || saving) return;
    set(next);
    D(true);
  }
  function change(ch) {
    update(items.map((i) => (i === r ? { ...r, ...ch } : i)));
  }
  function open(i) {
    select(i.id);
    T("Params");
    O("Body");
    L(false);
  }
  function add(group) {
    const i = make("New request", group);
    update([...items, i]);
    open(i);
    C(collapsed.filter((g) => g !== group));
    F("");
    S("Collections");
  }
  async function save(create = false) {
    try {
      if (view || saving) return;
      if (!items.every((i) => i.name.trim() && i.group.trim()))
        throw Error("Enter a request and collection name.");
      if (
        (shared || create) &&
        items.some((i) =>
          Object.entries(parse(i.headers)).some(
            ([k, v]) => sensitive(k) && !/^{{[^{}]+}}$/.test(v),
          ),
        )
      )
        throw Error(
          "Move sensitive headers into private variables before sharing.",
        );
      G(true);
      if (!shared) localStorage.setItem(storageKey, JSON.stringify(items));
      if (shared || create) {
        const data = await team(
          create ? "POST" : "PUT",
          items,
          version,
          teamName,
        );
        if (create) {
          D(false);
          location.replace(root + "/#team/" + data.id);
          return;
        }
        W(data.version);
        Z("Synced");
      }
      D(false);
      toast("Workspace saved");
    } catch (e) {
      toast(e.message);
    } finally {
      G(false);
    }
  }
  async function send(i) {
    if (busy) return;
    B(true);
    O("Body");
    const controller = new AbortController();
    abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const [url, opts] = build(i, parse(vars[env]), auth[i.id]);
      if (
        shared &&
        (auth[i.id] || JSON.stringify(i).includes("{{")) &&
        !confirm("Send private values to " + new URL(url).origin + "?")
      )
        return;
      const start = performance.now(),
        res = await fetch(url, { ...opts, signal: controller.signal });
      let raw = "",
        size = 0;
      if (res.body) {
        const reader = res.body.getReader(),
          decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 2000000) {
            await reader.cancel();
            throw Error("Response exceeds the 2 MB preview limit.");
          }
          raw += decoder.decode(value, { stream: true });
        }
        raw += decoder.decode();
      }
      const time = Math.round(performance.now() - start);
      let body = raw;
      try {
        body = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {}
      R((prev) => ({
        ...prev,
        [i.id]: {
          body,
          raw,
          time,
          size,
          status: res.status + " " + res.statusText,
          ok: res.ok,
          headers: [...res.headers].map((pair) => pair.join(": ")).join("\n"),
          test: i.expected
            ? Number(i.expected) === res.status
              ? "Passed"
              : "Failed"
            : "No assertion",
        },
      }));
      H((prev) => [{ ...i, time, status: res.status }, ...prev].slice(0, 50));
    } catch (e) {
      R((prev) => ({
        ...prev,
        [i.id]: {
          error: controller.signal.aborted
            ? "Cancelled or timed out"
            : e.message === "Failed to fetch"
              ? "Request blocked or unreachable. Check CORS, HTTPS and your network."
              : e.message,
        },
      }));
    } finally {
      clearTimeout(timeout);
      B(false);
    }
  }
  function copy(s) {
    navigator.clipboard.writeText(s).then(
      () => toast("Copied"),
      () => toast("Clipboard access blocked"),
    );
  }
  function download() {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(toPostman(items), null, 2)]),
      );
      a.download = "Relay.postman_collection.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e.message);
    }
  }
  async function upload(e) {
    try {
      const list = fromPostman(JSON.parse(await e.target.files[0].text()));
      update([...items, ...list]);
      open(list[0]);
      toast("Imported • check for secrets before saving");
    } catch {
      toast("Choose a Postman v2.1 JSON collection");
    }
    e.target.value = "";
  }
  if (!r)
    return (
      <center>
        {sync} <a href="/">Personal workspace</a>
      </center>
    );
  const query = r.url.split("?").slice(1).join("?").split("#")[0],
    pairs = [...new URLSearchParams(query)];
  function param(index, column, value) {
    const p = [...pairs];
    p[index] = p[index] || ["", ""];
    p[index][column] = value;
    const q = new URLSearchParams(p.filter(([k, v]) => k || v))
      .toString()
      .replaceAll("%7B", "{")
      .replaceAll("%7D", "}");
    change({
      url:
        r.url.split(/[?#]/)[0] +
        (q ? "?" + q : "") +
        (r.url.includes("#") ? "#" + r.url.split("#")[1] : ""),
    });
  }
  const groups = [...new Set(items.map((i) => i.group))];
  const code = result?.[output.toLowerCase()] || "";
  return (
    <>
      <header>
        <b className="brand">
          <i>
            <Zap fill="white" />
          </i>
          Relay
        </b>
        <button
          className="toggle"
          aria-label="Toggle collections"
          onClick={() => L(!mobile)}
        >
          <PanelLeft />
        </button>
        <button onClick={() => M("Workspace")}>
          <Layers />
          {shared ? "Team" : "Personal"} workspace <ChevronDown />
        </button>
        <span className="grow" />
        <small className="sync">{shared ? sync : "Local session"}</small>
        <button onClick={() => M("Environment")}>
          <Globe />
          {env}
          <ChevronDown />
        </button>
        <button
          className="account"
          aria-label={user ? "Account" : "Log in / Register"}
          onClick={() => M("Account")}
        >
          {user ? user.email[0].toUpperCase() : "Log in"}
        </button>
        <button className="share" onClick={() => M("Share")}>
          <Users />
          Share
        </button>
      </header>
      <main>
        <aside className={mobile ? "show" : ""}>
          <div className="switch">
            {["Collections", "History"].map((s, j) => (
              <button
                key={s}
                className={section === s ? "on" : ""}
                onClick={() => S(s)}
              >
                {j ? <History /> : <Layers />}
                {s}
              </button>
            ))}
          </div>
          <label className="search">
            <Search />
            <input
              placeholder="Search requests"
              value={filter}
              onChange={(e) => F(e.target.value)}
            />
          </label>
          <div className="row">
            <strong>{section}</strong>
            <span className="grow" />
            {!view && (
              <button
                title="New collection"
                onClick={() => {
                  const g = prompt("Collection name");
                  if (g?.trim()) add(g.trim());
                }}
              >
                <Plus />
              </button>
            )}
          </div>
          <div className="tree">
            {section === "History" ? (
              history.length ? (
                history.map((i, j) => (
                  <button key={j} onClick={() => open(i)}>
                    <em className={i.method}>{i.method}</em>
                    {i.name} · {i.status}
                  </button>
                ))
              ) : (
                <p>No requests sent yet.</p>
              )
            ) : (
              groups.map((g) => {
                const list = items.filter(
                  (i) =>
                    i.group === g &&
                    i.name.toLowerCase().includes(filter.toLowerCase()),
                );
                const closed = collapsed.includes(g) && !filter;
                return (
                  list.length > 0 && (
                    <section key={g}>
                      <div className="folder">
                        <button
                          onClick={() =>
                            C(
                              closed
                                ? collapsed.filter((x) => x !== g)
                                : [...collapsed, g],
                            )
                          }
                        >
                          {closed ? <ChevronRight /> : <ChevronDown />}
                          <FolderOpen />
                          {g}
                          <small>{list.length}</small>
                        </button>
                        {!view && (
                          <button title="Add request" onClick={() => add(g)}>
                            <Plus />
                          </button>
                        )}
                      </div>
                      {!closed &&
                        list.map((i) => (
                          <button
                            className={"entry " + (i === r ? "selected" : "")}
                            key={i.id}
                            onClick={() => open(i)}
                          >
                            <em className={i.method}>{i.method}</em>
                            {i.name}
                          </button>
                        ))}
                    </section>
                  )
                );
              })
            )}
          </div>
          <footer>
            <input
              hidden
              type="file"
              accept=".json"
              ref={file}
              onChange={upload}
            />
            {!view && (
              <button onClick={() => file.current.click()}>
                <Upload />
                Import
              </button>
            )}
            <button onClick={download}>
              <Download />
              Export
            </button>
          </footer>
        </aside>
        <article>
          <div className="crumb">
            <FolderOpen />
            {r.group}
            <ChevronRight />
            <input
              aria-label="Request name"
              disabled={view}
              value={r.name}
              onChange={(e) => change({ name: e.target.value })}
            />
            {dirty && <small>Unsaved</small>}
            {view ? (
              "View only"
            ) : (
              <>
                <button
                  title="Delete request"
                  disabled={items.length === 1}
                  onClick={() => {
                    if (confirm("Remove this request?"))
                      update(items.filter((i) => i !== r));
                  }}
                >
                  <Trash2 />
                </button>
                <button
                  className="outline"
                  disabled={saving}
                  onClick={() => save()}
                >
                  <Save />
                  Save
                </button>
              </>
            )}
          </div>
          <div className="bar">
            <div className="url">
              <select
                aria-label="HTTP method"
                disabled={view}
                className={r.method}
                value={r.method}
                onChange={(e) => change({ method: e.target.value })}
              >
                {methods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <input
                aria-label="Request URL"
                value={r.url}
                readOnly={view}
                placeholder="Enter an API URL"
                onKeyDown={(e) => e.key === "Enter" && send(r)}
                onChange={(e) => change({ url: e.target.value })}
              />
            </div>
            <button
              className="primary"
              onClick={() => (busy ? abort.current.abort() : send(r))}
            >
              {busy ? "Cancel" : "Send"}
              <Send />
            </button>
          </div>
          <div className="tabs">
            {["Params", "Headers", "Body", "Auth", "Tests", "Notes"].map(
              (s) => (
                <button
                  key={s}
                  className={tab === s ? "active" : ""}
                  onClick={() => T(s)}
                >
                  {s}
                  {s === "Params" && pairs.length > 0 && (
                    <small>{pairs.length}</small>
                  )}
                </button>
              ),
            )}
          </div>
          <div className="editor">
            {tab === "Params" ? (
              <>
                <h4>Query parameters</h4>
                <div className="grid">
                  <b>Key</b>
                  <b>Value</b>
                  <b />
                  {[...pairs, ["", ""]].map((p, j) => (
                    <React.Fragment key={j}>
                      {p.map((v, k) => (
                        <input
                          key={k}
                          aria-label={"Parameter " + j + " " + k}
                          readOnly={view}
                          value={v}
                          placeholder={k ? "Value" : "Key"}
                          onChange={(e) => param(j, k, e.target.value)}
                        />
                      ))}
                      <button
                        disabled={view || j === pairs.length}
                        title="Remove parameter"
                        onClick={() => {
                          pairs[j] = ["", ""];
                          param(j, 0, "");
                        }}
                      >
                        {j < pairs.length && <X />}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              </>
            ) : tab === "Auth" ? (
              <>
                <h4>Private authorization header • this session only</h4>
                <input
                  type="password"
                  placeholder="Bearer token or Basic credentials"
                  value={auth[r.id] || ""}
                  onChange={(e) => A({ ...auth, [r.id]: e.target.value })}
                />
              </>
            ) : tab === "Tests" ? (
              <>
                <h4>Expected HTTP status</h4>
                <input
                  readOnly={view}
                  placeholder="200"
                  value={r.expected}
                  onChange={(e) => change({ expected: e.target.value })}
                />
              </>
            ) : (
              <>
                <h4>
                  {
                    {
                      Body: "Raw body · defaults to JSON · ignored for GET and HEAD",
                      Headers:
                        "One header per line • use variables for secrets",
                      Notes: "Shared request notes",
                    }[tab]
                  }
                </h4>
                {["body", "headers", "note"]
                  .filter((k) => tab.toLowerCase().startsWith(k))
                  .map((k) => (
                    <textarea
                      key={k}
                      readOnly={view}
                      placeholder={
                        k === "headers"
                          ? "Accept: application/json"
                          : "Type here…"
                      }
                      value={r[k]}
                      onChange={(e) => change({ [k]: e.target.value })}
                    />
                  ))}
              </>
            )}
          </div>
          <div className="response">
            <div className="row">
              <strong>
                <SquareTerminal />
                Response
              </strong>
              <span className="grow" />
              {result && !result.error && (
                <>
                  <small className={result.ok ? "badge" : "bad"}>
                    {result.status}
                  </small>
                  <small>
                    <Clock3 />
                    {result.time} ms
                  </small>
                  <small>
                    <ArrowDownToLine />
                    {result.size} B
                  </small>
                </>
              )}
            </div>
            <div className="tabs">
              {["Body", "Headers", "Raw", "Test"].map((s) => (
                <button
                  key={s}
                  className={output === s ? "active" : ""}
                  onClick={() => O(s)}
                >
                  {s}
                </button>
              ))}
              <span className="grow" />
              <button
                title="Copy response"
                disabled={!code}
                onClick={() => copy(code)}
              >
                <Copy />
              </button>
            </div>
            <div className="code">
              {busy
                ? "Sending…"
                : result?.error ||
                  (!result
                    ? "Send a request to inspect the response."
                    : code
                      ? code.split("\n").map((line, n) => (
                          <div key={n}>
                            <span>{n + 1}</span>
                            {line
                              .split(
                                /("(?:[^"\\]|\\.)*"|\btrue\b|\bfalse\b|\bnull\b|\b\d+\b)/g,
                              )
                              .map((v, j, a) => (
                                <span
                                  key={j}
                                  className={
                                    j % 2
                                      ? a[j + 1]?.startsWith(":")
                                        ? "key"
                                        : v.startsWith('"')
                                          ? "str"
                                          : "num"
                                      : ""
                                  }
                                >
                                  {v}
                                </span>
                              ))}
                          </div>
                        ))
                      : "Empty response")}
            </div>
          </div>
        </article>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => e.target === e.currentTarget && M("")}
        >
          <div className="dialog" role="dialog">
            <div className="row">
              <strong>{modal}</strong>
              <span className="grow" />
              <button aria-label="Close" onClick={() => M("")}>
                <X />
              </button>
            </div>
            {modal === "Account" ? (
              <Account user={user} dialog />
            ) : modal === "Environment" ? (
              <>
                <p>
                  Private variables disappear on reload. Use one Key: value per
                  line and reference it as {"{{key}}"}.
                </p>
                <select
                  aria-label="Environment"
                  value={env}
                  onChange={(e) => E(e.target.value)}
                >
                  {Object.keys(vars).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <textarea
                  aria-label="Variables"
                  placeholder="base_url: https://example.com"
                  value={vars[env]}
                  onChange={(e) => V({ ...vars, [env]: e.target.value })}
                />
                <button className="primary" onClick={() => M("")}>
                  Done
                </button>
              </>
            ) : modal === "Workspace" ? (
              <>
                <p>
                  {shared
                    ? "Saved changes sync automatically. Review targets before sending."
                    : "Personal requests are saved in this browser."}
                </p>
                {shared && <a href="/">Open personal workspace</a>}
                <button onClick={() => M("Share")}>
                  <Users />
                  Team sharing
                </button>
              </>
            ) : shared && !key ? (
              <>
                <strong>{teamName}</strong>
                <p>Your access · {role}</p>
                {role === "owner" ? (
                  <Invite />
                ) : (
                  <p>Only the workspace owner can invite members.</p>
                )}
                <a href="/">Personal workspace</a>
              </>
            ) : shared ? (
              <>
                <p>
                  Anyone with a link has its permissions. Keep your editor link
                  safe. Use test data only.
                </p>
                {!view && (
                  <button
                    className="outline"
                    onClick={() => copy(location.href)}
                  >
                    <Copy />
                    Copy editor link
                  </button>
                )}
                <button
                  className="outline"
                  onClick={() =>
                    copy(root + "/#team/" + id + "/" + (viewer || key))
                  }
                >
                  <Lock />
                  Copy viewer link
                </button>
              </>
            ) : !user ? (
              <Account user={user} dialog />
            ) : (
              <>
                <label>
                  Workspace name
                  <input
                    className="outline"
                    aria-label="Workspace name"
                    maxLength={64}
                    value={teamName}
                    onChange={(e) => nameSet(e.target.value)}
                  />
                </label>
                <p>
                  Create a team copy of all collections, including URLs,
                  headers, bodies and notes. Remove secrets first. Auth, private
                  variables, responses and history stay here.
                </p>
                <button
                  className="primary"
                  disabled={saving}
                  onClick={() => save(true)}
                >
                  Create team workspace
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
    </>
  );
}
createRoot(document.getElementById("root")).render(<Session App={App} />);
