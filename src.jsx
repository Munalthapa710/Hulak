import { Vault, useVault } from "./Vault.jsx";
const GraphStudio = React.lazy(() => import("./GraphStudio.jsx"));
const RpcStudio = React.lazy(() =>
  import("./GrpcTool.jsx").then((m) => ({ default: m.GrpcTool })),
);
import { Reviews } from "./Reviews.jsx";
import { Performance } from "./Performance.jsx";
import { Schedule } from "./Schedule.jsx";
import { buildVaultRequest } from "./vault.js";
import { Channels } from "./Channels.jsx";
import { TeamPanel } from "./TeamPanel.jsx";
const SpecStudio = React.lazy(() =>
  import("./SpecStudio.jsx").then((m) => ({ default: m.SpecStudio })),
);
import { CodeSamples as Snippet } from "./CodeSamples.jsx";
import { DataRunner as Runner } from "./DataRunner.jsx";
import { MessageSquare, Star } from "lucide-react";
import { Jump, JsonExplorer, matches } from "./Navigate.jsx";
import { Wrench } from "lucide-react";
import { DesktopTool } from "./DesktopTool.jsx";
import { agentFetch } from "./desktop.js";
import { Scripts } from "./Scripts.jsx";
import {
  runArmedScript,
  scriptContext,
  applyScriptChanges,
} from "./scripting.js";
import { CloudRuns } from "./CloudRuns.jsx";
import { Newman } from "./Newman.jsx";
import { Flows } from "./Flows.jsx";
import { OAuthTool } from "./AdvancedAuth.jsx";
import { SocketTool } from "./SocketTool.jsx";
import {
  ToolGrid,
  Mocks,
  Assistant,
  tools as workTools,
} from "./Workbench.jsx";
import { Monitor, useMonitor } from "./Monitor.jsx";
import { Options } from "./Options.jsx";
import { selectRows, dynamic } from "./variables.js";
import { BodyEditor } from "./BodyEditor.jsx";
import { AuthEditor } from "./AuthEditor.jsx";
import { hasAuthorization } from "./authorization.js";
import { Assertions, Capture } from "./Assertions.jsx";
import { runAssertions } from "./assertions.js";
import {
  RequestTabs,
  Params,
  paramsFor,
  ResponseTools,
  Docs,
} from "./RequestTools.jsx";
import { CurlImport } from "./CurlImport.jsx";
import { fromOpenApi } from "./openapi.js";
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
  parse,
  make,
  methods,
  sensitive,
  toPostman,
  fromPostman,
} from "./core";
import "./style.css";
import { Variables, References } from "./Variables.jsx";
import { values, importedRows, protectedKey } from "./variables.js";
import { Play, CodeXml } from "lucide-react";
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
defaults.forEach((item, index) => {
  item.id = "relay-demo-" + index;
});
const shared = location.hash.startsWith("#team/"),
  [, id, key] = location.hash.split("/"),
  personalKey = "relay-v1";
window.onhashchange = () => location.reload();
async function team(method = "GET", items, version, name, variables) {
  const res = await fetch("/api/team?id=" + id, {
    method,
    headers: {
      ...(key ? { Authorization: "Bearer " + key } : {}),
      "Content-Type": "application/json",
    },
    body: items
      ? JSON.stringify({ doc: { items, variables }, version, name })
      : undefined,
  });
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(Error(data.error || "Sync failed"), {
      status: res.status,
    });
  return data;
}
function App({ user }) {
  const [agent, setAgent] = useState(null),
    monitor = useMonitor();
  const liveTool = (modalName) =>
    modalName === "Collection runner" || modalName === "Flows";

  const storageKey = user ? personalKey + ":" + user.email : personalKey;
  const local = localStorage.getItem(storageKey);
  const varKey = storageKey + ":variables:" + (shared ? id : "personal");
  const [vault, setVault] = useVault(varKey),
    [social, setSocial] = useState(null);
  const [privateRows, personal] = useState(() =>
    JSON.parse(localStorage.getItem(varKey) || "[]"),
  );
  const [teamRows, publicRows] = useState([]);
  const rows = [...teamRows, ...privateRows];
  function persist(list) {
    localStorage.setItem(
      varKey,
      JSON.stringify(list.filter((v) => !v.private && !protectedKey(v.key))),
    );
  }
  async function applyVariables(list, environment) {
    const own = list.filter((v) => !v.shared),
      published = list.filter((v) => v.shared);
    if (shared && JSON.stringify(published) !== JSON.stringify(teamRows)) {
      if (view) throw Error("View only");
      if (!(await save(false, published)))
        throw Error("Could not save team variables. Review workspace changes.");
      publicRows(published);
    }
    persist(own);
    personal(own);
    E(environment);
    localStorage.setItem(varKey + ":env", environment);
    M("");
    toast("Variables saved");
  }
  const initial = shared ? [] : local ? JSON.parse(local) : defaults;
  const starKey = varKey + ":favorites";
  const [stars, mark] = useState(() => {
      try {
        const ids = JSON.parse(localStorage.getItem(starKey));
        return Array.isArray(ids) ? ids : [];
      } catch {
        return [];
      }
    }),
    [onlyStars, filterStars] = useState(false);
  function toggleStar(id) {
    const next = stars.includes(id)
      ? stars.filter((x) => x !== id)
      : [...stars, id];
    mark(next);
    try {
      localStorage.setItem(starKey, JSON.stringify(next));
    } catch {
      toast("Favorites will last for this session only");
    }
  }
  const [settings, Settings] = useState({ timeout: 30, redirect: true }),
    [examples, Examples] = useState({});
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
    [env, E] = useState(() => localStorage.getItem(varKey + ":env") || "Local"),
    [auth, A] = useState({}),
    [collectionAuth, CA] = useState({}),
    [files, setFiles] = useState({}),
    [tabs, setTabs] = useState(initial.slice(0, 1).map((x) => x.id)),
    [query, Q] = useState(null),
    [wrap, Wp] = useState(false),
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
    if (!shared || saving || modal === "Variables" || liveTool(modal)) return;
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
        setSocial(data.social);
        Y(data.viewer);
        roleSet(data.role);
        nameSet(data.name || "Team workspace");
        if (version !== data.version) {
          if (dirty) {
            Z("Conflict • reload");
            return;
          }
          set(data.doc.items);
          publicRows(
            (data.doc.variables || []).map((v) => ({
              ...v,
              shared: true,
              private: false,
            })),
          );
          W(data.version);
          R({});
          setFiles({});
        }
        Z("Synced");
      } catch (e) {
        if (!done) {
          Z(e.message);
          if ([401, 403, 404].includes(e.status)) {
            abort.current?.abort();
            M("");
            set([]);
            R({});
            publicRows([]);
            setFiles({});
            setSocial(null);
            roleSet("viewer");
            W("");
          }
        }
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
  }, [version, dirty, saving, modal === "Variables", liveTool(modal)]);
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
    setTabs((prev) => [...new Set([...prev, r?.id, i.id].filter(Boolean))]);
    Q(null);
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
    filterStars(false);
    S("Collections");
  }
  async function save(create = false, published = teamRows) {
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
          published,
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
      return true;
    } catch (e) {
      toast(e.message);
    } finally {
      G(false);
    }
  }
  async function send(i, extraVars = {}, iteration = {}) {
    if (busy) return;
    B(true);
    O("Body");
    const controller = new AbortController();
    abort.current = controller;
    const timeout = setTimeout(
      () => controller.abort(),
      settings.timeout * 1000,
    );
    try {
      const ctx = scriptContext(rows, i.group, env, extraVars, iteration);
      ctx.network = { items, signal: controller.signal };
      const pre = await runArmedScript(i, "pre", ctx);
      const outgoing = pre.request || i;
      const scriptVars = applyScriptChanges(ctx, pre);
      if (pre.skip) {
        if (ctx.changes.length) personal((prev) => ctx.save(prev));
        R((prev) => ({ ...prev, [i.id]: { error: "Skipped by script" } }));
        return {
          skipped: true,
          pass: true,
          next: pre.next,
          summary: "Skipped by script",
        };
      }
      const [url, opts, usesVault, redact] = buildVaultRequest(
        vault,
        outgoing,
        scriptVars,
        auth[i.id],
        collectionAuth[i.group],
        files[i.id],
      );
      if (
        shared &&
        (agent ||
          hasAuthorization(auth[i.id], collectionAuth[i.group]) ||
          Object.keys(files[i.id] || {}).length ||
          JSON.stringify(outgoing).includes("{{")) &&
        !confirm("Send private values to " + new URL(url).origin + "?")
      )
        return;
      const start = performance.now(),
        res = await agentFetch(agent, url, {
          ...opts,
          redirect: !usesVault && settings.redirect ? "follow" : "error",
          signal: controller.signal,
        });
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
      raw = redact(raw);
      const safeHeaders = new Headers(
        [...res.headers].map(([k, v]) => [k, redact(v)]),
      );
      let body = raw;
      try {
        body = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {}
      const outcome = runAssertions(i, {
        status: res.status,
        time,
        raw,
        headers: safeHeaders,
      });
      const after = await runArmedScript(i, "post", {
        ...ctx,
        request: outgoing,
        response: {
          statusText: res.statusText,
          status: res.status,
          time,
          raw,
          headers: Object.fromEntries(safeHeaders),
        },
      });
      const checks = [...pre.tests, ...after.tests];
      const logs = [...pre.logs, ...after.logs];
      if (checks.some((x) => !x.pass)) outcome.pass = false;
      outcome.summary = [
        outcome.summary,
        ...checks.map(
          (x) =>
            (x.skipped ? "SKIP " : x.pass ? "PASS " : "FAIL ") +
            x.name +
            (x.error ? " · " + x.error : ""),
        ),
        ...logs.map((x) => "Log · " + x),
      ].join("\n");
      applyScriptChanges(ctx, after);
      if (ctx.changes.length) {
        personal((prev) => ctx.save(prev));
        toast("Script values updated for this session");
      }
      R((prev) => ({
        ...prev,
        [i.id]: {
          body,
          raw,
          time,
          size,
          status: res.status + " " + res.statusText,
          ok: res.ok,
          headers: [...safeHeaders].map((pair) => pair.join(": ")).join("\n"),
          test: outcome.summary,
          pass: outcome.pass,
        },
      }));
      const { id, name, method, group } = i;
      H((prev) =>
        [
          { id, name, method, group, url: i.url, time, status: res.status },
          ...prev,
        ].slice(0, 50),
      );
      return {
        pass: outcome.pass,
        next: after.next === undefined ? pre.next : after.next,
        time,
        failedTests: outcome.summary
          .split("\n")
          .filter((l) => l.startsWith("FAIL")).length,
        summary: res.status + " · " + time + " ms",
        raw,
        status: res.status,
      };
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
      return {
        pass: false,
        cancelled: controller.signal.aborted,
        summary: controller.signal.aborted ? "Cancelled" : e.message,
      };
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
    if (
      items.some((r) => r.preScript || r.postScript) &&
      !confirm(
        "Export includes script source. Check it for secrets before sharing. Other clients may execute these scripts automatically. Continue?",
      )
    )
      return;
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
      const data = JSON.parse(await e.target.files[0].text());
      const list = data.openapi ? fromOpenApi(data) : fromPostman(data, items);
      const updated = [...privateRows];
      for (const row of importedRows(data, list))
        if (
          !updated.some(
            (v) =>
              v.scope === row.scope &&
              v.key === row.key &&
              v.target === row.target,
          )
        )
          updated.push(row);
      persist(updated);
      personal(updated);
      update([...items, ...list]);
      open(list[0]);
      toast("Imported • check for secrets before saving");
    } catch (e) {
      toast(
        e.message?.startsWith("Duplicate request ID")
          ? e.message
          : "Choose Postman v2.1 or OpenAPI 3 JSON",
      );
    }
    e.target.value = "";
  }
  useEffect(() => {
    function shortcut(e) {
      if (!r || modal || !(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        M("Quick search");
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!busy) send(r);
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!view) save();
      } else if (e.key.toLowerCase() === "d" && !view) {
        e.preventDefault();
        duplicate();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function duplicate() {
    const next = { ...r, id: crypto.randomUUID(), name: r.name + " copy" };
    update([...items, next]);
    open(next);
  }
  function capture(name, value) {
    const next = privateRows.filter(
      (x) => !(x.scope === "Environment" && x.target === env && x.key === name),
    );
    next.push({
      scope: "Environment",
      target: env,
      key: name,
      value,
      enabled: true,
      private: true,
      shared: false,
    });
    persist(next);
    personal(next);
    toast("Saved {{" + name + "}} for this session");
  }
  if (!r)
    return (
      <center>
        {sync} <a href="/">Personal workspace</a>
      </center>
    );
  const pairs = paramsFor(r).filter((x) => x.enabled);
  const groups = [...new Set(items.map((i) => i.group))];
  const filtered = items.filter(
    (i) => (!onlyStars || stars.includes(i.id)) && matches(i, filter),
  );
  const recent = history.filter((i) => matches(i, filter));
  function choose(name) {
    if (name === "Scripts") {
      T("Scripts");
      M("");
    } else M(name);
  }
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
        <button
          className="quickJump"
          aria-label="Quick search"
          title="Find requests and tools (Ctrl or Cmd + K)"
          onClick={() => M("Quick search")}
        >
          <Search />
          <span>Ctrl K</span>
        </button>
        <small className="sync">{shared ? sync : "Local session"}</small>
        <button
          aria-label="Tools"
          title="Advanced tools"
          className={"workBtn " + (monitor.config || agent ? "live" : "")}
          onClick={() => M("Tools")}
        >
          <Wrench />
          <span>
            {agent
              ? "Agent connected"
              : monitor.config
                ? "Monitoring"
                : "Tools"}
          </span>
        </button>
        <button
          title="Variables and environments"
          onClick={() => M("Variables")}
        >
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
                onClick={() => {
                  S(s);
                  F("");
                }}
              >
                {j ? <History /> : <Layers />}
                {s}
              </button>
            ))}
          </div>
          <button
            className="mobileJump"
            onClick={() => {
              L(false);
              M("Quick search");
            }}
          >
            <Search />
            Quick search
          </button>
          <label className="search">
            <Search />
            <input
              placeholder={
                section === "History"
                  ? "Search history or status"
                  : "Search requests"
              }
              value={filter}
              onChange={(e) => F(e.target.value)}
            />
          </label>
          <div className="row">
            <strong>{section}</strong>
            <span className="grow" />
            {section === "History" ? (
              <button disabled={!history.length} onClick={() => H([])}>
                Clear history
              </button>
            ) : (
              <button
                className="pinFilter"
                title="Favorites only"
                aria-label="Favorites only"
                aria-pressed={onlyStars}
                onClick={() => filterStars(!onlyStars)}
              >
                <Star fill={onlyStars ? "currentColor" : "none"} />
              </button>
            )}
            {!view && section === "Collections" && (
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
              recent.length ? (
                recent.map((i, j) => (
                  <button
                    key={j}
                    disabled={!items.some((item) => item.id === i.id)}
                    onClick={() => open(i)}
                  >
                    <em className={i.method}>{i.method}</em>
                    {i.name} · {i.status}
                  </button>
                ))
              ) : (
                <p>
                  {history.length
                    ? "No matching history."
                    : "No requests sent yet."}
                </p>
              )
            ) : !filtered.length ? (
              <p>
                {onlyStars
                  ? "No matching favorites. Use the star next to a request."
                  : "No matching requests."}
              </p>
            ) : (
              groups.map((g) => {
                const list = filtered.filter((i) => i.group === g);
                const closed = collapsed.includes(g) && !filter && !onlyStars;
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
                          <div className="requestRow" key={i.id}>
                            <button
                              className={"entry " + (i === r ? "selected" : "")}
                              onClick={() => open(i)}
                            >
                              <em className={i.method}>{i.method}</em>
                              <span>{i.name}</span>
                            </button>
                            <button
                              className="pin"
                              aria-label={"Favorite " + i.name}
                              aria-pressed={stars.includes(i.id)}
                              onClick={() => toggleStar(i.id)}
                            >
                              <Star
                                fill={
                                  stars.includes(i.id) ? "currentColor" : "none"
                                }
                              />
                            </button>
                          </div>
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
              <button onClick={() => M("Import")}>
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
          <RequestTabs
            {...{ items, r, tabs, setTabs, open, add, view, duplicate }}
            docs={() => M("Documentation")}
          />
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
            {shared && !key && user && social && (
              <button
                aria-label="Team discussion"
                title="Comments, versions and activity"
                onClick={() => M("Collaboration")}
              >
                <MessageSquare />
                {
                  social.comments.filter(
                    (c) => c.requestId === r.id && !c.resolved,
                  ).length
                }
              </button>
            )}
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
                autoComplete="off"
                list="relay-vars"
                value={r.url}
                readOnly={view}
                placeholder="Enter an API URL"
                onKeyDown={(e) =>
                  e.key === "Enter" && !e.ctrlKey && !e.metaKey && send(r)
                }
                onChange={(e) =>
                  change({ url: e.target.value, params: undefined })
                }
              />
              <datalist id="relay-vars">
                {[
                  ...Object.keys(selectRows(rows, r.group, env)),
                  ...Object.keys(dynamic),
                ].map((k) => (
                  <option
                    key={k}
                    value={r.url.replace(/\{\{[^{}]*$/, "") + "{{" + k + "}}"}
                  />
                ))}
              </datalist>
            </div>
            <button
              className="primary"
              onClick={() => (busy ? abort.current.abort() : send(r))}
            >
              {busy ? "Cancel" : "Send"}
              <Send />
            </button>
          </div>
          <div className="tools">
            <References
              r={r}
              rows={rows}
              env={env}
              open={() => M("Variables")}
            />
            <button
              title="Request settings, examples and log"
              aria-label="Request settings"
              onClick={() => M("Request settings")}
            >
              <SlidersHorizontal />
            </button>
            <button onClick={() => M("cURL")}>
              <CodeXml />
              cURL
            </button>
            <button disabled={busy} onClick={() => M("Collection runner")}>
              <Play />
              Run collection
            </button>
          </div>
          <div className="tabs">
            {[
              "Params",
              "Headers",
              "Body",
              "Auth",
              "Tests",
              "Scripts",
              "Notes",
            ].map((s) => (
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
            ))}
          </div>
          <div className="editor">
            {tab === "Params" ? (
              <Params key={r.id} {...{ r, view, change }} />
            ) : ["Body", "Headers"].includes(tab) ? (
              <BodyEditor
                key={r.id + tab}
                {...{ r, view, change, tab }}
                files={files[r.id] || {}}
                setFiles={(next) =>
                  setFiles((prev) => ({ ...prev, [r.id]: next }))
                }
              />
            ) : tab === "Auth" ? (
              <>
                <button className="outline" onClick={() => M("OAuth 2.0")}>
                  OAuth 2.0 · PKCE
                </button>
                <AuthEditor
                  key={r.id}
                  auth={auth[r.id]}
                  setAuth={(value) => A((prev) => ({ ...prev, [r.id]: value }))}
                  collectionAuth={collectionAuth[r.group]}
                  setCollectionAuth={(value) =>
                    CA((prev) => ({ ...prev, [r.group]: value }))
                  }
                  group={r.group}
                />
              </>
            ) : tab === "Scripts" ? (
              <Scripts key={r.id} {...{ r, change, view, copy }} />
            ) : tab === "Tests" ? (
              <Assertions {...{ r, change, view }} />
            ) : (
              <>
                <h4>Shared request notes</h4>
                <textarea
                  readOnly={view}
                  value={r.note}
                  onChange={(e) => change({ note: e.target.value })}
                />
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
              {["Body", "Tree", "Headers", "Raw", "Test"].map((s) => (
                <button
                  key={s}
                  className={output === s ? "active" : ""}
                  onClick={() => O(s)}
                >
                  {s}
                </button>
              ))}
              <span className="grow" />
              {output !== "Tree" && (
                <ResponseTools {...{ result, query, Q, wrap }} W={Wp} />
              )}
              <Capture result={result} onCapture={capture} />
              <button
                title="Copy response"
                disabled={!code}
                onClick={() => copy(code)}
              >
                <Copy />
              </button>
            </div>
            {output !== "Tree" && query !== null && (
              <div className="row findResponse">
                <Search />
                <input
                  autoFocus
                  placeholder="Filter response lines"
                  value={query}
                  onChange={(e) => Q(e.target.value)}
                />
                <button onClick={() => Q(null)}>
                  <X />
                </button>
              </div>
            )}
            {output === "Tree" && result && !result.error && !busy ? (
              <JsonExplorer key={r.id} raw={result.raw} copy={copy} />
            ) : (
              <div className={"code " + (wrap ? "wrapped" : "")}>
                {busy
                  ? "Sending…"
                  : result?.error ||
                    (!result
                      ? "Send a request to inspect the response."
                      : code
                        ? code.split("\n").map((line, n) =>
                            query &&
                            !line
                              .toLowerCase()
                              .includes(query.toLowerCase()) ? null : (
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
                            ),
                          )
                        : "Empty response")}
              </div>
            )}
          </div>
        </article>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) =>
            e.target === e.currentTarget && !(liveTool(modal) && busy) && M("")
          }
        >
          <div
            className={
              [
                "Tools",
                "Quick search",
                "Collaboration",
                "Members",
                ...workTools.map((t) => t[0]),
                "Variables",
                "Collection runner",
                "cURL",
                "Documentation",
                "Request settings",
                "Import",
              ].includes(modal)
                ? "dialog wide"
                : "dialog"
            }
            role="dialog"
          >
            <div className="row">
              <strong>{modal}</strong>
              <span className="grow" />
              <button
                aria-label="Close"
                disabled={liveTool(modal) && busy}
                onClick={() => M("")}
              >
                <X />
              </button>
            </div>
            {modal === "Quick search" ? (
              <Jump
                {...{ items, stars, open, choose }}
                close={() => M("")}
                tools={[
                  ...workTools,
                  ...[
                    "Variables",
                    "Collection runner",
                    "Documentation",
                    "Request settings",
                    "cURL",
                  ].map((name) => [name, null, "Workspace"]),
                ]}
              />
            ) : modal === "Tools" ? (
              <ToolGrid choose={choose} />
            ) : modal === "Pull requests" ? (
              shared && !key && user ? (
                <Reviews
                  {...{ id, role, user, items, version, dirty, social }}
                />
              ) : (
                <>
                  <p>
                    Open an account-based team workspace to fork a collection
                    and review changes.
                  </p>
                  <button
                    className="outline"
                    onClick={() => M(user ? "Account" : "Share")}
                  >
                    {user ? "Open account" : "Team sharing"}
                  </button>
                </>
              )
            ) : modal === "Newman" ? (
              <Newman {...{ copy, download }} />
            ) : modal === "Cloud runs" ? (
              <CloudRuns user={user} login={() => M("Account")} />
            ) : modal === "Performance" ? (
              <Performance r={r} />
            ) : modal === "Scheduled checks" ? (
              <Schedule r={r} />
            ) : modal === "GraphQL Studio" ? (
              <React.Suspense fallback={<p>Loading schema editor…</p>}>
                <GraphStudio
                  r={r}
                  result={result}
                  view={view || saving}
                  add={(item) => {
                    if (view || saving) return;
                    update([...items, item]);
                    open(item);
                    T("Body");
                    M("");
                  }}
                />
              </React.Suspense>
            ) : modal === "Vault" ? (
              <Vault storageKey={varKey} {...{ vault, setVault }} />
            ) : modal === "Spec Studio" ? (
              <React.Suspense fallback={<p>Loading specification editor…</p>}>
                <SpecStudio
                  {...{ items, r, result, view }}
                  storageKey={varKey}
                  onImport={(list) => {
                    if (!view && list.length) {
                      update([...items, ...list]);
                      open(list[0]);
                      M("");
                    }
                  }}
                />
              </React.Suspense>
            ) : modal === "gRPC-Web" ? (
              <React.Suspense fallback={<p>Loading protocol editor…</p>}>
                <RpcStudio agent={agent} />
              </React.Suspense>
            ) : ["MQTT", "SSE", "Socket.IO"].includes(modal) ? (
              <Channels kind={modal} />
            ) : ["Collaboration", "Members"].includes(modal) &&
              shared &&
              !key &&
              user &&
              r ? (
              <TeamPanel
                key={r.id}
                {...{
                  social,
                  setSocial,
                  id,
                  user,
                  role,
                  r,
                  items,
                  version,
                  dirty,
                }}
                variables={teamRows}
                initial={modal === "Members" ? "Members" : "Comments"}
              />
            ) : modal === "Desktop Agent" ? (
              <DesktopTool {...{ agent, setAgent }} />
            ) : modal === "OAuth 2.0" ? (
              <OAuthTool
                onToken={(token) => {
                  A((prev) => ({ ...prev, [r.id]: { type: "bearer", token } }));
                  T("Auth");
                  M("");
                  toast("Bearer token applied for this session");
                }}
              />
            ) : modal === "WebSocket" ? (
              <SocketTool vars={values(rows, r.group, env)} />
            ) : modal === "Flows" ? (
              <Flows {...{ items, send, env }} />
            ) : modal === "Hosted mocks" ? (
              <Mocks {...{ user, copy }} login={() => M("Account")} />
            ) : modal === "AI Assistant" ? (
              <Assistant
                {...{ r, result, user, view }}
                apply={(rules) => {
                  const next = [...(r.assertions || [])];
                  for (const rule of rules)
                    if (
                      !next.some(
                        (x) =>
                          x.kind === rule.kind &&
                          x.path === rule.path &&
                          x.value === rule.value,
                      )
                    )
                      next.push(rule);
                  if (next.length > 32) return toast("Limit 32 checks");
                  change({ assertions: next });
                  M("");
                  T("Tests");
                }}
                login={() => M("Account")}
              />
            ) : modal === "API monitor" ? (
              <Monitor {...{ monitor, r }} />
            ) : modal === "Request settings" ? (
              <Options
                settings={settings}
                update={Settings}
                result={result}
                examples={examples[r.id] || []}
                setExamples={(next) => Examples({ ...examples, [r.id]: next })}
                history={history}
                preview={(ex) => {
                  const outcome = runAssertions(r, {
                    status: parseInt(ex.status),
                    time: ex.time,
                    raw: ex.raw,
                    headers: new Headers(parse(ex.headers)),
                  });
                  R({
                    ...responses,
                    [r.id]: {
                      ...ex,
                      status: ex.status + " · Example",
                      mock: true,
                      test: outcome.summary,
                      pass: outcome.pass,
                    },
                  });
                  O("Body");
                  M("");
                }}
              />
            ) : modal === "Documentation" ? (
              <Docs {...{ items, r, open }} close={() => M("")} />
            ) : modal === "Import" ? (
              <>
                <button
                  className="outline"
                  onClick={() => {
                    M("");
                    file.current.click();
                  }}
                >
                  <Upload />
                  Postman or OpenAPI JSON
                </button>
                <CurlImport
                  group={r.group}
                  onImport={(next) => {
                    update([...items, next]);
                    open(next);
                    M("");
                  }}
                />
              </>
            ) : modal === "Account" ? (
              <Account user={user} dialog />
            ) : modal === "Variables" ? (
              <Variables
                rows={rows}
                group={r.group}
                groups={groups}
                shared={shared}
                view={view}
                env={env}
                onSave={applyVariables}
                saving={saving}
              />
            ) : modal === "Collection runner" ? (
              <Runner
                items={items}
                group={r.group}
                send={send}
                abort={abort}
                open={open}
                close={() => M("")}
                env={env}
              />
            ) : modal === "cURL" ? (
              <Snippet r={r} copy={copy} />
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
                  <>
                    <button onClick={() => M("Members")}>Manage members</button>
                    <Invite />
                  </>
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
