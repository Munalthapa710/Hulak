import { confirmDialog, promptDialog } from "./lib/dialogs.js";
import { composerMethod } from "./lib/http-method.js";
import { Vault, useVault } from "./components/Vault.jsx";
import hulakLogo from "../assets/hulak-logo.png";
import { CollectionTree, CollectionDisclosure } from "./components/CollectionTree.jsx";
import {
  SampleCookies,
  CompareResponses,
  InlineSettings,
} from "./components/RequestDetails.jsx";
import { organize, loadWorkspace, entries, moveNode } from "./lib/collections.js";
const GraphStudio = React.lazy(() => import("./components/GraphStudio.jsx"));
const RpcStudio = React.lazy(() =>
  import("./components/GrpcTool.jsx").then((m) => ({ default: m.GrpcTool })),
);
import { Reviews } from "./components/Reviews.jsx";
import { Performance } from "./components/Performance.jsx";
import { Schedule } from "./components/Schedule.jsx";
import { buildVaultRequest } from "./lib/vault.js";
import { Channels } from "./components/Channels.jsx";
import { TeamPanel } from "./components/TeamPanel.jsx";
const SpecStudio = React.lazy(() =>
  import("./components/SpecStudio.jsx").then((m) => ({ default: m.SpecStudio })),
);
import { CodeSamples as Snippet } from "./components/CodeSamples.jsx";
import { DataRunner as Runner } from "./components/DataRunner.jsx";
import { MessageSquare, Star } from "lucide-react";
import { Jump, JsonExplorer, matches } from "./components/Navigate.jsx";
import { Wrench } from "lucide-react";
import { DesktopTool } from "./components/DesktopTool.jsx";
import { agentFetch } from "./lib/desktop.js";
import { tabSnapshot, treeSnapshot } from "./lib/collections.js";
import { useLocalHistory } from "./lib/local-history.js";
import { authorizedFetch } from "./lib/authorization.js";
import { AgentSession } from "./components/AgentSession.jsx";
import { Scripts } from "./components/Scripts.jsx";
import {
  runArmedScript,
  scriptContext,
  applyScriptChanges,
  sourceFor,
  armScript,
} from "./lib/scripting.js";
import { CloudRuns } from "./components/CloudRuns.jsx";
import { Newman } from "./components/Newman.jsx";
import { Flows } from "./components/Flows.jsx";
import { OAuthTool } from "./components/AdvancedAuth.jsx";
import { SocketTool } from "./components/SocketTool.jsx";
import {
  ToolGrid,
  Mocks,
  Assistant,
  tools as workTools,
} from "./components/Workbench.jsx";
import { Monitor, useMonitor } from "./components/Monitor.jsx";
import { Options } from "./components/Options.jsx";
import { readResponse } from "./lib/response-data.js";
import {
  ResponseFilter,
  ResponseMetrics,
  ResponsePreview,
} from "./components/ResponseInspector.jsx";
import {
  ResponseHeaders,
  PaneDivider,
  RequestLocation,
} from "./components/WorkspaceTools.jsx";
import { Maximize2, Minimize2, Eraser, CopyPlus } from "lucide-react";
import { headerRows, requestSettings } from "./lib/request-fields.js";
import { checkRows } from "./lib/variables.js";
import { importVariables } from "./lib/variable-files.js";
import { RequestAssist, VariablePane } from "./components/RequestAssist.jsx";
import { BodyEditor } from "./components/BodyEditor.jsx";
import { EditorMenu, ResponseActions } from "./components/EditorMenus.jsx";
import { UrlEditor } from "./components/UrlEditor.jsx";
import { previewValues } from "./lib/url-preview.js";
import { ScopeEditor } from "./components/ScopeEditor.jsx";
import {
  resolvePolicy,
  savedPolicies,
  changedScope,
  portableAuth,
} from "./lib/scope-policy.js";
import { AuthEditor } from "./components/AuthEditor.jsx";
import { hasAuthorization } from "./lib/authorization.js";
import { Assertions, Capture } from "./components/Assertions.jsx";
import { runAssertions } from "./lib/assertions.js";
import {
  RequestTabs,
  Params,
  ResponseTools,
  Docs,
  downloadResponse,
  ResponseTable,
} from "./components/RequestTools.jsx";
import { CurlImport } from "./components/CurlImport.jsx";
import { fromOpenApi } from "./lib/openapi.js";
import { pathParamsFor } from "./lib/path-params.js";
import { paramsFor, editUrl } from "./lib/query-params.js";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Link2,
  NotebookPen,
  FlaskConical,
  ChevronRight,
  ChevronDown,
  Search,
  History,
  Layers,
  Users,
  Save,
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
} from "lucide-react";
import {
  parse,
  make,
  methods,
  sensitive,
  toPostman,
  exportCollection,
  importCollection,
  attachExamples,
} from "./lib/core";
import "./styles/style.css";
import "./styles/workspace.css";
import { ActivityRail, StatusBar, LocalFiles } from "./components/WorkbenchChrome.jsx";
import { Settings2, FileText, Braces as VarIcon } from "lucide-react";
import "./styles/workbench-shell.css";
import { Variables, References } from "./components/Variables.jsx";
import { values, importedRows, protectedKey } from "./lib/variables.js";
import { Play, CodeXml } from "lucide-react";
import { Account, Session, Invite } from "./components/Account";
import { restoreTokens, storeTokens } from "./lib/tab-tokens.js";
import { InstallWebApp } from "./components/InstallWebApp.jsx";
const release = "https://github.com/Munalthapa710/hulak-downloads/releases";
function desktopInstaller({ userAgentData, userAgent, platform, maxTouchPoints }) {
  const os = userAgentData?.platform || platform || "";
  if (
    userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod|CrOS/i.test(userAgent) ||
    (/Mac/i.test(os) && maxTouchPoints > 1)
  ) return null;
  if (/^Mac/i.test(os) || (!os && /Macintosh/i.test(userAgent)))
    return { system: "macOS", file: "Hulak-1.0.0-universal.dmg" };
  if (/^Win/i.test(os) || (!os && /Windows NT/i.test(userAgent)))
    return { system: "Windows", file: "Hulak.Setup.1.0.0.exe" };
  if (/Linux/i.test(os) && /x86_64|amd64/i.test(`${platform} ${userAgent}`))
    return { system: "Linux", file: "Hulak-1.0.0.AppImage" };
  return null;
}
function DesktopDownload() {
  const installer = desktopInstaller(navigator);
  const label = installer ? `Download Hulak for ${installer.system}` : "Choose a desktop installer";
  return (
    <>
    <InstallWebApp system={installer?.system} />
    <a
      className="desktopDownload"
      href={installer ? `${release}/download/v1.0.0/${installer.file}` : `${release}/tag/v1.0.0`}
      download={installer?.file}
      target={installer ? undefined : "_blank"}
      rel="noopener noreferrer"
      aria-label={label}
      title={installer ? `${label} (.${installer.file.split(".").at(-1)}, unsigned)` : label}
    >
      <Download aria-hidden="true" />
    </a>
    </>
  );
}
const root = location.origin;
const shared = location.hash.startsWith("#team/"),
  [, id, key] = location.hash.split("/"),
  personalKey = "relay-v1";
window.onhashchange = () => location.reload();
async function team(method = "GET", items, version, name, variables, layout) {
  const res = await fetch("/api/team?id=" + id, {
    method,
    headers: {
      ...(key ? { Authorization: "Bearer " + key } : {}),
      "Content-Type": "application/json",
    },
    body: items
      ? JSON.stringify({ doc: { items, variables, layout }, version, name })
      : undefined,
  });
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(Error(data.error || "Sync failed"), {
      status: res.status,
    });
  return data;
}
function LoadingLines({ label }) {
  return (
    <div className="skeletonLines" role="status" aria-label={label}>
      {Array.from({ length: 8 }, (_, index) => <i key={index} />)}
    </div>
  );
}

function App({ user }) {
  const [agent, setAgent] = useState(null),
    monitor = useMonitor();
  const liveTool = (modalName) =>
    modalName === "Collection runner" || modalName === "Flows";

  const storageKey = user ? personalKey + ":" + user.email : personalKey;
  const treeKey = storageKey + ":tree-v2";
  const [initial] = useState(() =>
    shared
      ? organize([])
      : loadWorkspace(
          localStorage.getItem(treeKey),
          localStorage.getItem(storageKey),
          [],
        ),
  );
  const varKey = storageKey + ":variables:" + (shared ? id : "personal");
  const [initialTabs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(varKey + ":open-tabs"));
      const existing = new Set(initial.items.map((item) => item.id));
      const tabs = Array.isArray(saved?.tabs)
        ? [...new Set(saved.tabs.filter((id) => typeof id === "string" && (shared || existing.has(id))))]
        : [];
      return { tabs, active: tabs.includes(saved?.active) ? saved.active : null };
    } catch {
      return { tabs: [], active: null };
    }
  });
  const [vault, setVault] = useVault(varKey),
    [social, setSocial] = useState(null);
  const [restored] = useState(() => restoreTokens(
    varKey,
    JSON.parse(localStorage.getItem(varKey) || "[]"),
    initial.policies || (shared
      ? JSON.parse(localStorage.getItem(varKey + ":policies") || "{}")
      : {}),
  ));
  const [privateRows, personal] = useState(restored.rows);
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
      if (!(await save(false, published, savedDoc)))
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
    saveStars(next);
  }
  function saveStars(next) {
    mark(next);
    try {
      localStorage.setItem(starKey, JSON.stringify(next));
    } catch {
      toast("Favorites will last for this session only");
    }
  }
  const [settings, Settings] = useState({ timeout: 30, redirect: true }),
    [expanded, expandPane] = useState(false),
    [editorHeight, resizeEditor] = useState(null),
    [examples, Examples] = useState({});
  const [role, roleSet] = useState("viewer"),
    [teamName, nameSet] = useState("Team workspace");
  const [doc, set] = useState(initial);
  const { items, layout } = doc;
  const [active, select] = useState(initialTabs.active),
    [tab, T] = useState("Params"),
    [output, O] = useState("Body"),
    [filter, F] = useState(""),
    [history, H] = useState([]),
    [section, S] = useState("Collections"),
    [collapsed, C] = useState(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(varKey + ":collapsed"));
        return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
      } catch {
        return [];
      }
    }),
    [modal, M] = useState(""),
    [variableImport, reviewImport] = useState(null),
    [pastedCurl, pasteCurl] = useState(""),
    [env, E] = useState(() => localStorage.getItem(varKey + ":env") || "Local"),
    [policies, setPolicies] = useState(restored.policies),
    [editingScope, editScope] = useState(null),
    [variableScope, selectVariableScope] = useState("Global"),
    [hiddenSidebar, hideSidebar] = useState(false),
    [split, splitPane] = useState(false),
    [files, setFiles] = useState({}),
    [tabs, setTabs] = useState(initialTabs.tabs),
    [query, Q] = useState(null),
    [wrap, Wp] = useState(() => {
      try {
        return localStorage.getItem(varKey + ":response-wrap") === "true";
      } catch {
        return false;
      }
    }),
    [responses, R] = useState({}),
    [schemas, setSchemas] = useState({}),
    [snapshots, setSnapshots] = useState([]),
    [past, selectPast] = useState(""),
    [sendOptions, toggleSendOptions] = useState(false),
    [sendingId, setSendingId] = useState(null),
    [notice, N] = useState(""),
    [mobile, L] = useState(false),
    [version, W] = useState(""),
    [viewer, Y] = useState(""),
    [savedDoc, rememberDoc] = useState(() => ({ ...initial, policies })),
    [sync, Z] = useState("Connecting"),
    [saving, G] = useState(false);
  const timer = useRef(),
    abort = useRef(),
    file = useRef();
  useEffect(() => {
    try {
      localStorage.setItem(varKey + ":collapsed", JSON.stringify(collapsed));
    } catch {
      // The tree remains usable when browser storage is unavailable.
    }
  }, [varKey, collapsed]);
  useEffect(() => {
    try {
      localStorage.setItem(varKey + ":response-wrap", String(wrap));
    } catch {
      // The preference still applies for the current session.
    }
  }, [varKey, wrap]);
  useEffect(() => {
    try {
      localStorage.setItem(varKey + ":open-tabs", JSON.stringify({ tabs, active }));
    } catch {
      // Tabs remain available for this session if browser storage is unavailable.
    }
  }, [varKey, tabs, active]);
  React.useLayoutEffect(() => {
    try {
      storeTokens(varKey, privateRows, policies);
    } catch {
      toast("Browser storage unavailable. Tokens will be lost on refresh.");
    }
  }, [varKey, privateRows, policies]);
  const changedTabs = React.useMemo(() => {
    const savedById = new Map(savedDoc.items.map((item) => [item.id, item]));
    const changed = new Set();
    for (const item of items) {
      const saved = savedById.get(item.id);
      if (
        (item !== saved && JSON.stringify(item) !== JSON.stringify(saved)) ||
        policies[item.id] !== savedDoc.policies[item.id]
      ) changed.add(item.id);
    }
    return changed;
  }, [items, savedDoc, policies]);
  const dirty = changedTabs.size > 0;
  const [closedTab, rememberClosed] = useState(null);
  const noTab = active === null;
  const localHistory = useLocalHistory(
    varKey,
    !shared || !!(version && user),
    { history, H, snapshots, setSnapshots, examples, Examples },
    toast,
  );
  const busy = sendingId !== null;
  const r = items.find((i) => i.id === active) || items[0],
    sending = sendingId === r?.id,
    view = shared && role === "viewer",
    previous = snapshots.filter(
      (item) => item.id === r?.id && item.data !== responses[r?.id],
    ),
    selected = previous.find((item) => item.key === past),
    result = sending ? undefined : selected?.data || responses[r?.id];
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
          const incoming = organize(data.doc.items, data.doc.layout);
          const available = new Set(incoming.items.map((item) => item.id));
          setTabs((openTabs) => openTabs.filter((id) => available.has(id)));
          select((selected) => available.has(selected) ? selected : null);
          set(incoming);
          rememberDoc({ ...incoming, policies });
          publicRows(
            (data.doc.variables || []).map((v) => ({
              ...v,
              shared: true,
              private: false,
            })),
          );
          W(data.version);
          R({});
          if (!localStorage.getItem(varKey + ":remember-history"))
            setSnapshots([]);
          setFiles({});
        }
        Z("Synced");
      } catch (e) {
        if (!done) {
          Z(e.message);
          if ([401, 403, 404].includes(e.status)) {
            abort.current?.abort();
            M("");
            set(organize([]));
            rememberDoc({ ...organize([]), policies: {} });
            Examples({});
            H([]);
            setSnapshots([]);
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
    function warn(e) {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function configure(id, patch) {
    const next = { ...policies, [id]: { ...policies[id], ...patch } };
    if (id.startsWith("folder:")) {
      const snapshot = { ...savedDoc, policies: { ...savedDoc.policies, [id]: next[id] } };
      try {
        persistLocal(snapshot);
        rememberDoc(snapshot);
      } catch (e) {
        toast(e.message);
        return false;
      }
    }
    setPolicies(next);
    return true;
  }
  async function approveMove(next, copyOf) {
    return (
      !changedScope(doc, next, policies, rows, copyOf) ||
      (await confirmDialog(
        "This move or copy changes the parent scope. Inherited authorization, variables and the resolved destination may change for all affected requests. Explicit overrides stay with moved items. Review before sending. Continue?",
      ))
    );
  }
  function update(next, tree = layout) {
    if (view || saving) return;
    set(organize(next, tree));
  }
  async function commitTree(next, nextPolicies = policies) {
    if (view || saving) return false;
    const snapshot = treeSnapshot(savedDoc, doc, { ...next, policies: nextPolicies });
    if (!(await save(false, teamRows, snapshot))) return false;
    set(next);
    setPolicies(nextPolicies);
    return true;
  }
  async function deleteEntry(id) {
    if (view || saving) return false;
    const tree = structuredClone(layout);
    const entry = entries(tree).find((e) => e.id === id);
    if (!entry) return false;
    const request = typeof entry.node === "string";
    const kind = request ? "Request" : entry.parent ? "Folder" : "Collection";
    const name = request ? items.find((i) => i.id === id).name : entry.node.name;
    const removed = new Set(entries([entry.node]).map((e) => e.id));
    const keep = (id) => !removed.has(id);
    const remaining = items.filter((i) => keep(i.id));
    if (shared && !savedDoc.items.some((item) => keep(item.id))) {
      toast("Team workspaces need one saved request. Add another request first.");
      return false;
    }
    if (removed.has(sendingId)) {
      toast("Stop the active request before deleting it.");
      return false;
    }
    const contents = request ? "" : ` and all its contents (${entry.count} request${entry.count === 1 ? "" : "s"})`;
    if (!(await confirmDialog(
      `Delete ${kind.toLowerCase()} “${name}”${contents}? This cannot be undone.`,
    ))) return false;
    entry.list.splice(entry.index, 1);
    const prune = (prev) =>
      Object.fromEntries(Object.entries(prev).filter(([id]) => keep(id)));
    const next = organize(remaining, tree);
    if (!(await commitTree(next, prune(policies)))) return false;
    if (!entry.parent) personal((rows) => rows.filter(
      (v) => !(v.tabToken && v.scope === "Collection" && v.target === name),
    ));
    saveStars(stars.filter(keep));
    setFiles(prune);
    R(prune);
    setSnapshots((list) => list.filter((item) => keep(item.id)));
    Examples(prune);
    setSchemas(prune);
    C((prev) => prev.filter(keep));
    setTabs((prev) => prev.filter(keep));
    if (!noTab && !keep(r.id)) {
      const nextId = tabs.filter(keep).at(-1) ?? null;
      select(nextId);
      T("Params");
      O("Body");
      expandPane(false);
      if (nextId) reveal(nextId);
    }
    F("");
    filterStars(false);
    toast(`${kind} removed.`);
    return true;
  }
  async function place(next, item, parentId, copyOf) {
    const before = organize(next, layout);
    const after = parentId ? moveNode(before, item.id, parentId) : before;
    if (!(await approveMove(after, copyOf))) return false;
    let nextPolicies = policies;
    if (copyOf && policies[copyOf]?.auth) {
      const auth = portableAuth(policies[copyOf].auth);
      nextPolicies = { ...policies, [item.id]: { auth } };
      if (auth?.required) toast("Copy needs its own session credentials.");
    }
    if (!(await commitTree(after, nextPolicies))) return false;
    reveal(item.id, after.layout);
    return { ...after, policies: nextPolicies };
  }
  function reveal(id, tree = layout) {
    const path = entries(tree).find((e) => e.id === id)?.parents || [];
    C((prev) => prev.filter((k) => !path.some((p) => p.id === k)));
  }
  function change(ch) {
    update(items.map((i) => (i === r ? { ...r, ...ch } : i)));
  }
  function open(i) {
    selectPast("");
    toggleSendOptions(false);
    reveal(i.id);
    expandPane(false);
    setTabs((prev) => [...new Set([...prev, !noTab && r?.id, i.id].filter(Boolean))]);
    Q(null);
    select(i.id);
    T("Params");
    O("Body");
    L(false);
  }
  async function add(group, parentId) {
    const i = make("New request", group);
    if (!(await place([...items, i], i, parentId))) return;
    open(i);
    F("");
    filterStars(false);
    S("Collections");
  }
  async function saveTab() {
    try {
      const next = tabSnapshot(
        savedDoc,
        { items, layout, policies },
        r,
      );
      if (await save(false, teamRows, next)) toast("Request saved");
    } catch (e) {
      toast(e.message);
    }
  }
  function persistLocal({ items, layout, policies }) {
    const portable = savedPolicies(layout, policies);
    if (shared) localStorage.setItem(varKey + ":policies", JSON.stringify(portable));
    else localStorage.setItem(treeKey, JSON.stringify({
      version: 2, items, layout, policies: portable,
    }));
  }
  async function save(
    create = false,
    published = teamRows,
    snapshot = { items, layout, policies },
  ) {
    const { items, layout, policies } = snapshot;
    try {
      if (view || saving) return;
      if (!items.every((i) => i.name.trim() && i.group.trim()))
        throw Error("Enter a request and collection name.");
      if (
        (shared || create) &&
        items.some((i) =>
          [
            ...Object.entries(parse(i.headers)),
            ...headerRows(i).map((h) => [h.key, h.value]),
          ].some(([k, v]) => sensitive(k) && !/^{{[^{}]+}}$/.test(v)),
        )
      )
        throw Error(
          "Move sensitive headers into private variables before sharing.",
        );
      G(true);
      if (!shared) persistLocal(snapshot);
      if (shared || create) {
        const data = await team(
          create ? "POST" : "PUT",
          items,
          version,
          teamName,
          published,
          layout,
        );
        if (create) {
          rememberDoc(snapshot);
          location.replace(root + "/#team/" + data.id);
          return;
        }
        W(data.version);
        Z("Synced");
      }
      rememberDoc(snapshot);
      if (shared) {
        try { persistLocal(snapshot); }
        catch { toast("Team updated. Local settings could not be stored."); }
      }
      return true;
    } catch (e) {
      toast(e.message);
    } finally {
      G(false);
    }
  }
  async function send(i, extraVars = {}, iteration = {}, downloadFile = false) {
    if (busy) return;
    selectPast("");
    toggleSendOptions(false);
    setSendingId(i.id);
    O("Body");
    if (!iteration.runState) {
      const phases = ["pre", "post"].filter((phase) => sourceFor(i, phase).trim());
      for (const phase of phases) armScript(i, phase, true);
    }
    const controller = new AbortController();
    abort.current = controller;
    const options = requestSettings(i, settings);
    const timeout = setTimeout(
      () => controller.abort(),
      options.timeout * 1000,
    );
    try {
      const path = entries(layout).find((e) => e.id === i.id)?.parents || [];
      const { auth, folder } = resolvePolicy(path, policies, i.id);
      const ctx = scriptContext(
        rows,
        i.group,
        env,
        extraVars,
        iteration,
        folder,
      );
      ctx.network = { items, signal: controller.signal };
      ctx.location = [...path.map((p) => p.name), i.name];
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
        auth,
        undefined,
        files[i.id],
      );
      if (
        shared &&
        (agent ||
          hasAuthorization(auth) ||
          Object.keys(files[i.id] || {}).length ||
          JSON.stringify(outgoing).includes("{{")) &&
        !(await confirmDialog(
          "Send private values to " + new URL(url).origin + "?",
        ))
      )
        return;
      const start = performance.now(),
        res = await authorizedFetch(
          url,
          {
            ...opts,
            redirect: !usesVault && options.redirect ? "follow" : "error",
            signal: controller.signal,
          },
          (u, o) =>
            agentFetch(agent, u, {
              ...o,
              disableCookies: i.httpOptions?.disableCookies === true,
              largeDownload: downloadFile === true && !usesVault,
            }),
        );
      const firstByte =
        res.timings?.headers ?? Math.round(performance.now() - start);
      const data = await readResponse(
        res,
        usesVault,
        redact,
        downloadFile === true,
      );
      if (data.downloadOnly) {
        downloadResponse(data);
        R((prev) => ({
          ...prev,
          [i.id]: {
            ...data,
            file: undefined,
            mime: "text/plain",
            body: data.raw,
            time: Math.round(performance.now() - start),
            status: res.status + " " + res.statusText,
            ok: res.ok,
            headers: "",
            test: "Download only",
            pass: false,
          },
        }));
        return;
      }
      const { raw } = data;
      const time = Math.round(performance.now() - start);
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
      const snapshot = {
        ...data,
        sessionOnly:
          usesVault ||
          !!agent ||
          hasAuthorization(auth) ||
          headerRows(outgoing).some((h) => h.enabled && sensitive(h.key)) ||
          rows.some(
            (row) => row.private && JSON.stringify(i).includes(row.key),
          ),
        visualization:
          after.visualization == null ? undefined : redact(after.visualization),
        firstByte,
        timings: res.timings,
        body,
        time,
        status: res.status + " " + res.statusText,
        ok: res.ok,
        headers: [...safeHeaders].map((pair) => pair.join(": ")).join("\n"),
        test: outcome.summary,
        pass: outcome.pass,
      };
      R((prev) => ({ ...prev, [i.id]: snapshot }));
      if (downloadFile === true) downloadResponse(snapshot);
      const record = {
        id: i.id,
        key: crypto.randomUUID(),
        at: Date.now(),
        data: snapshot,
      };
      setSnapshots((prev) => {
        let bytes = 0;
        return [record, ...prev]
          .slice(0, 20)
          .filter((item) => (bytes += item.data.size) <= 6000000);
      });
      const { id, name, method, group } = i;
      H((prev) =>
        [
          {
            id,
            name,
            method,
            group,
            url: i.url,
            time,
            status: res.status,
            template: i,
            sessionOnly: snapshot.sessionOnly,
          },
          ...prev,
        ].slice(0, 50),
      );
      return {
        pass: outcome.pass,
        next: after.next === undefined ? pre.next : after.next,
        hasResponse: true,
        visualization: !!snapshot.visualization,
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
      setSendingId(null);
    }
  }
  function copy(s) {
    navigator.clipboard.writeText(s).then(
      () => toast("Copied"),
      () => toast("Clipboard access blocked"),
    );
  }
  async function download(selectedRoot = null) {
    const single = layout.includes(selectedRoot);
    const roots = single ? [selectedRoot] : layout;
    const exported = single
      ? items.filter((i) => i.group === selectedRoot.name)
      : items;
    if (
      exported.some((r) => r.preScript || r.postScript) &&
      !(await confirmDialog(
        "Export includes script source. Check it for secrets before sharing. Other clients may execute these scripts automatically. Continue?",
      ))
    )
      return;
    try {
      const portable = savedPolicies(roots, policies);
      for (const root of roots) {
        const variables = privateRows
          .filter(
            (v) =>
              v.portable &&
              v.scope === "Collection" &&
              v.target === root.name &&
              !v.private &&
              !protectedKey(v.key),
          )
          .map((v) => ({ key: v.key, value: v.value, disabled: !v.enabled }));
        if (variables.length)
          portable[root.id] = { ...portable[root.id], variables };
      }
      if (
        Object.keys(portable).length &&
        !(await confirmDialog(
          "Export includes authorization references and ordinary folder variables. Session credentials are omitted. Review values before sharing. Continue?",
        ))
      )
        return;
      const documentData = single
        ? exportCollection(exported, selectedRoot, portable)
        : toPostman(items, layout, portable);
      if (
        exported.some(
          (item) =>
            Object.hasOwn(examples, item.id) &&
            examples[item.id].some((x) => !x.sessionOnly && !x.hex),
        ) &&
        (await confirmDialog(
          "Include saved text examples in this file? Response bodies can contain private data. Cancel to export without examples.",
        ))
      )
        attachExamples(documentData, examples);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(documentData, null, 2)], {
          type: "application/json",
        }),
      );
      a.download =
        (single
          ? selectedRoot.name.replace(/[^\w -]/g, "_").slice(0, 90)
          : "Hulak") + ".postman_collection.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e.message);
    }
  }
  async function upload(e) {
    try {
      const selected = e.target.files[0];
      e.target.value = "";
      if (!selected) return;
      const data = JSON.parse(await selected.text());
      if (data?._postman_variable_scope) {
        try {
          reviewImport(importVariables(data, rows, policies));
          M("Variables");
        } catch (err) {
          toast(err.message);
        }
        return;
      }
      const imported = data.openapi
        ? { items: fromOpenApi(data), layout: [] }
        : importCollection(data, items, layout);
      const list = imported.items;
      const updated = [...privateRows];
      const added = imported.policies || {};
      const incoming = imported.layout.flatMap((root) => {
        const vars = added[root.id]?.variables || [];
        if (added[root.id]) delete added[root.id].variables;
        return importedRows({ variable: vars }, [{ group: root.name }]).map(
          (v) => ({ ...v, portable: true }),
        );
      });
      for (const row of data.openapi ? importedRows(data, list) : incoming)
        if (
          !updated.some(
            (v) =>
              v.scope === row.scope &&
              v.key === row.key &&
              v.target === row.target,
          )
        )
          updated.push(row);
      if (shared && !(await confirmDialog(
        "Import these requests into the team workspace now? Check the file for private values before sharing.",
      ))) return;
      function savedActive(prev) {
        return Object.fromEntries(
          entries(layout)
            .filter((e) => Object.hasOwn(prev, e.id))
            .map((e) => [e.id, prev[e.id]]),
        );
      }
      if (!(await commitTree(
        organize([...items, ...list], [...layout, ...imported.layout]),
        { ...savedActive(policies), ...added },
      ))) return;
      persist(updated);
      personal(updated);
      if (imported.examples)
        Examples((prev) => ({ ...prev, ...imported.examples }));
      S("Collections");
      F("");
      filterStars(false);
      toast(
        Object.keys(added).length
          ? "Imported scope settings. Literal credentials omitted. Review Auth before sending."
          : "Collection imported.",
      );
    } catch (e) {
      toast(
        /^(Duplicate request ID|Unsupported|Use unique variable)/.test(
          e.message,
        )
          ? e.message
          : "Choose Postman v2.1 or OpenAPI 3 JSON",
      );
    }
    e.target.value = "";
  }
  useEffect(() => {
    if (modal !== "Variables") {
      selectVariableScope("Global");
      reviewImport(null);
    }
    if (modal !== "Import") pasteCurl("");
    function shortcut(e) {
      if (
        !r ||
        modal ||
        e.target.closest?.("dialog") ||
        !(e.metaKey || e.ctrlKey)
      )
        return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        M("Quick search");
      } else if (noTab) return;
      else if (e.key === "Enter") {
        e.preventDefault();
        if (!busy) send(r);
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!view && e.shiftKey) M("Save request as");
        else if (!view) saveTab();
      } else if (e.key.toLowerCase() === "d" && !view) {
        e.preventDefault();
        duplicate();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function duplicate() {
    return duplicateRequest(r, currentFolder?.id);
  }
  async function duplicateRequest(item, parentId) {
    if (view || saving) return;
    const next = {
      ...item,
      id: crypto.randomUUID(),
      name: item.name + " copy",
    };
    if (!(await place([...items, next], next, parentId, item.id))) return;
    F("");
    filterStars(false);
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
  const nodes = entries(layout);
  function collectionTree(filtered, searching) {
    return (
      <CollectionTree
        {...{ doc, nodes, filtered, searching, collapsed, stars, toggleStar, add, open, toast, duplicateRequest, deleteEntry }}
        r={noTab ? null : r}
        exportRoot={download}
        readOnly={view || saving}
        collapse={C}
        configure={r ? editScope : undefined}
        commit={async (next) => {
          if (!(await approveMove(next))) return false;
          return commitTree(next);
        }}
      />
    );
  }
  if (!r && !shared)
    return (
      <>
        <header>
          <b className="brand">
            <img className="hulakLogo" src={hulakLogo} alt="" />
            Hulak
          </b>
          <span>Personal workspace</span>
          <span className="grow" />
          <DesktopDownload />
          <button
            className="account"
            aria-label={user ? "Account" : "Log in / Register"}
            onClick={() => M("Account")}
          >
            {user ? user.email[0].toUpperCase() : "Log in"}
          </button>
          {!user && (
            <button className="accessCta" onClick={() => M("Register")}>
              Sign up
            </button>
          )}
        </header>
        <section className="emptyWorkspace">
          <div className="emptyCollections">
            <div>
              <b>
                <Layers />
                Collections
              </b>
              <span className="grow" />
              <button
                title="Create a collection"
                aria-label="Create a collection"
                onClick={async () => {
                  const name = await promptDialog("Collection name");
                  if (name?.trim()) add(name.trim());
                }}
              >
                <Plus />
              </button>
            </div>
            {layout.length ? (
              <nav className="tree" aria-label="Collections">{collectionTree([], false)}</nav>
            ) : <section>
              <Layers />
              <strong>No collections yet</strong>
              <p>
                Group related requests in a collection, or bring one in from a
                file.
              </p>
              <button className="outline" onClick={() => file.current.click()}>
                <Upload /> Import
              </button>
            </section>}
          </div>
          <div className="emptyHome">
            <div className="welcomeMark">
              <img className="hulakLogo" src={hulakLogo} alt="" />
            </div>
            <h1>Start your workspace</h1>
            <p className="welcomeLead">
              Build your first HTTP request or import an existing API.
            </p>
            <button
              className="welcomeAction"
              aria-label="New request"
              onClick={() => add("My collection")}
            >
              <Plus />
              <span>
                New request<small>Start with a blank HTTP request</small>
              </span>
              <ChevronDown />
            </button>
            <button
              className="welcomeAction"
              aria-label="Import Postman or OpenAPI JSON"
              onClick={() => file.current.click()}
            >
              <Upload />
              <span>
                Import a file
                <small>
                  Postman collection, environment, globals or OpenAPI JSON
                </small>
              </span>
              <ChevronDown />
            </button>
            <input
              hidden
              type="file"
              accept=".json"
              ref={file}
              onChange={upload}
            />
          </div>
          {notice && <p role="status">{notice}</p>}
        </section>
        {modal === "Variables" && (
          <div className="overlay">
            <div className="dialog wide" role="dialog" aria-label="Variables">
              <div className="row">
                <strong>Variables</strong>
                <span className="grow" />
                <button aria-label="Close" onClick={() => M("")}>
                  <X />
                </button>
              </div>
              <Variables
                rows={rows}
                imported={variableImport}
                groups={[]}
                policies={policies}
                env={env}
                onSave={applyVariables}
                saving={saving}
              />
            </div>
          </div>
        )}
        {(modal === "Account" || modal === "Register") && (
          <div
            className="overlay"
            onKeyDown={(e) => {
              if (e.key === "Escape") M("");
            }}
          >
            <div className="dialog" role="dialog" aria-label="Account">
              <button aria-label="Close" onClick={() => M("")}>
                <X />
              </button>
              <Account
                user={user}
                initialMode={modal === "Register" ? "register" : "login"}
                dialog
              />
            </div>
          </div>
        )}
      </>
    );
  if (!r && sync === "Connecting") return null;
  if (!r)
    return (
      <center>
        {sync} <a href="/">Personal workspace</a>
      </center>
    );
  const pathParams = pathParamsFor(r);
  const paramCount =
    pathParams.length + paramsFor(r).filter((x) => x.enabled).length;
  const currentPath = nodes.find((e) => e.id === r.id)?.parents || [];
  const currentFolder = currentPath.at(-1);
  function setTokenValue(key, value, scope, target, collection) {
    if (view || saving) throw Error("Workspace is read-only.");
    // Save just the request's authorization reference, never its other drafts.
    // Collection authorization is already persisted by configure().
    const changedAuth = !collection && policies[r.id]?.auth &&
      policies[r.id] !== savedDoc.policies[r.id];
    const savedPoliciesNext = { ...savedDoc.policies };
    if (changedAuth) savedPoliciesNext[r.id] = policies[r.id];
    let nextRows = privateRows;
    let nextPolicies = policies;
    if (scope === "Folder") {
      const variables = policies[target].variables.map((v) =>
        v.key === key && !v.disabled ? { ...v, value, type: "secret", tabToken: true } : v,
      );
      const folder = { ...policies[target], variables };
      nextPolicies = { ...policies, [target]: folder };
      savedPoliciesNext[target] = folder;
    } else {
      const match = (v) =>
        v.key === key && v.scope === scope && v.target === target;
      const next = privateRows.filter((v) => !match(v));
      next.push({
        key,
        value,
        scope,
        target,
        enabled: true,
        shared: false,
        private: true,
        tabToken: true,
      });
      checkRows(next);
      if (privateRows.some((v) => match(v) && !v.private)) persist(next);
      nextRows = next;
    }
    if (changedAuth || scope === "Folder") {
      const snapshot = { ...savedDoc, policies: savedPoliciesNext };
      persistLocal(snapshot);
      rememberDoc(snapshot);
    }
    storeTokens(varKey, nextRows, nextPolicies);
    if (scope === "Folder") setPolicies(nextPolicies);
    else personal(nextRows);
  }
  const inherited = resolvePolicy(currentPath, policies);
  const variableContext = { r, env, rows, path: currentPath, policies };
  const updateVariable = async ({ key, value, scope, target, shared }) => {
    if (scope === "Folder") {
      const variables = policies[target].variables.map((v) =>
        v.key === key && !v.disabled ? { ...v, value } : v,
      );
      configure(target, { variables });
      return;
    }
    const next = [...rows];
    const index = next.findIndex(
      (v) =>
        v.key === key &&
        v.scope === scope &&
        v.target === target &&
        !!v.shared === !!shared,
    );
    if (index < 0)
      next.push({
        key,
        scope,
        target,
        value,
        enabled: true,
        shared: false,
      });
    else {
      if (!next[index].enabled)
        throw Error("Enable this variable in Variables first.");
      next[index] = { ...next[index], value };
    }
    checkRows(next);
    await applyVariables(next, env);
  };
  const manageVariable = ({ scope, target }) => {
    if (scope === "Folder") return editScope(target);
    if (scope === "Vault") return M("Vault");
    selectVariableScope(scope === "Unresolved" ? "Global" : scope);
    M("Variables");
  };
  const scopeEntry = nodes.find((e) => e.id === editingScope);
  const rootId = currentPath[0]?.id;
  const groups = layout.map((root) => root.name);
  const paths = new Map(
    nodes
      .filter((e) => typeof e.node === "string")
      .map((e) => [e.id, e.parents.map((p) => p.name).join(" / ")]),
  );
  const searchable = items.map((i) => ({ ...i, group: paths.get(i.id) }));
  const filtered = searchable.filter(
    (i) => (!onlyStars || stars.includes(i.id)) && matches(i, filter),
  );
  const recent = history.filter((i) => matches(i, filter));
  function choose(name) {
    if (noTab && ["Scripts", "Request settings", "cURL", "Documentation"].includes(name)) {
      M("");
      toast("Open a request first.");
      return;
    }
    if (name === "Scripts") {
      T("Scripts");
      M("");
    } else M(name);
  }
  const code =
    (output === "Body" && result?.hex) || result?.[output.toLowerCase()] || "";
  const lineTools = ![
    "Compare",
    "Tree",
    "Table",
    "Preview",
    "Filter",
    "Visualize",
  ].includes(output);
  function replayExample(ex) {
    const outcome = runAssertions(r, {
      status: parseInt(ex.status),
      time: ex.time,
      raw: ex.raw,
      headers: new Headers(parse(ex.headers)),
    });
    selectPast("");
    Q(null);
    R((prev) => ({
      ...prev,
      [r.id]: {
        ...ex,
        status: ex.status + " · Example",
        mock: true,
        test: outcome.summary,
        pass: outcome.pass,
      },
    }));
    O("Body");
    M("");
  }
  async function saveExample() {
    const name = await promptDialog("Example name", result.status);
    if (!name?.trim()) return;
    Examples((prev) => ({
      ...prev,
      [r.id]: [...(prev[r.id] || []), { ...result, name: name.trim() }],
    }));
    toast(
      localHistory.remember && !result.sessionOnly
        ? "Example saved on this device."
        : "Example saved for this session.",
    );
  }
  return (
    <>
      {scopeEntry && (
        <ScopeEditor
          key={editingScope}
          entry={scopeEntry}
          policies={policies}
          close={() => editScope(null)}
          apply={(patch) => {
            if (!configure(editingScope, patch)) return;
            editScope(null);
          }}
        />
      )}
      <header>
        <b className="brand">
          <img className="hulakLogo" src={hulakLogo} alt="" />
          Hulak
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
          <span>Search workspace</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className="grow" />
        <small className="sync">{shared ? sync : "Local session"}</small>
        <DesktopDownload />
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
          className="account"
          aria-label={user ? "Account" : "Log in / Register"}
          onClick={() => M("Account")}
        >
          {user ? user.email[0].toUpperCase() : "Log in"}
        </button>
        {!user && (
          <button
            className="accessCta workspaceRegister"
            onClick={() => M("Register")}
          >
            Sign up
          </button>
        )}
      </header>
      <main className={hiddenSidebar ? "sidebarHidden" : ""} inert={saving}>
        <ActivityRail
          storageKey={varKey}
          hidden={hiddenSidebar}
          section={section}
          choose={choose}
          browse={(name) => {
            if (section === name) hideSidebar(!hiddenSidebar);
            else hideSidebar(false);
            S(name);
            F("");
          }}
        />
        <aside className={mobile ? "show" : ""}>
          <div className="switch">
            {["Collections", "History", "Local files"].map((s, j) => (
              <button
                key={s}
                className={section === s ? "on" : ""}
                onClick={() => {
                  S(s);
                  F("");
                }}
              >
                {j === 0 ? <Layers /> : j === 1 ? <History /> : <FileText />}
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
                section === "Local files"
                  ? "Search attached files"
                  : section === "History"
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
              <button
                disabled={!history.length || !localHistory.canClear}
                onClick={async () => {
                  if (await localHistory.clear()) selectPast("");
                }}
              >
                Clear history
              </button>
            ) : (
              section === "Collections" && (
                <button
                  className="pinFilter"
                  title="Favorites only"
                  aria-label="Favorites only"
                  aria-pressed={onlyStars}
                  onClick={() => filterStars(!onlyStars)}
                >
                  <Star fill={onlyStars ? "currentColor" : "none"} />
                </button>
              )
            )}
            {section === "Collections" && !filter && !onlyStars && (
              <CollectionDisclosure
                nodes={nodes}
                collapsed={collapsed}
                collapse={C}
              />
            )}
            {!view && section === "Collections" && (
              <button
                title="New collection"
                onClick={async () => {
                  const g = await promptDialog("Collection name");
                  if (g?.trim()) add(g.trim());
                }}
              >
                <Plus />
              </button>
            )}
          </div>
          <div className="tree">
            {section === "History" && localHistory.ready && (
              <label className="row" style={{ padding: "8px 12px", gap: 8 }}>
                <input
                  type="checkbox"
                  checked={localHistory.remember}
                  onChange={localHistory.toggle}
                />
                Keep history and examples on this device
              </label>
            )}
            {section === "Local files" ? (
              <LocalFiles
                items={items}
                files={files}
                filter={filter}
                open={(item) => {
                  open(item);
                  T("Body");
                }}
                detach={
                  !view && !saving && !busy
                    ? (id, key) =>
                        setFiles((prev) => {
                          const remaining = { ...prev[id] };
                          delete remaining[key];
                          return { ...prev, [id]: remaining };
                        })
                    : null
                }
              />
            ) : section === "History" ? (
              recent.length ? (
                recent.map((i, j) => (
                  <div className="historyRow" key={j}>
                    <button
                      disabled={!items.some((item) => item.id === i.id)}
                      onClick={() => open(i)}
                    >
                      <em className={i.method}>{i.method}</em>
                      <span>
                        {i.name}
                        <small>
                          {i.status} · {i.time} ms
                        </small>
                      </span>
                    </button>
                    {!view && !items.includes(i.template) && (
                      <button
                        title="Restore sent template as a new request"
                        disabled={saving}
                        aria-label={"Restore copy of " + i.name}
                        onClick={() => {
                          const restored = {
                            ...i.template,
                            id: crypto.randomUUID(),
                            name: i.name + " (history)",
                          };
                          update([...items, restored]);
                          open(restored);
                          S("Collections");
                          F("");
                          filterStars(false);
                          C([]);
                          toast(
                            "Restored template. Review variables and authorization before sending.",
                          );
                        }}
                      >
                        <CopyPlus />
                      </button>
                    )}
                  </div>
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
              collectionTree(filtered, !!filter || onlyStars)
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
        {noTab ? (
          <article className="closedWorkspace">
            <img className="hulakLogo" src={hulakLogo} alt="" />
            <h2>No open tabs</h2>
            <p>Open a request from Collections or search your workspace.</p>
            <div className="row">
              {!view && (
                <button className="primary" onClick={() => add("My collection")}>
                  <Plus /> New request
                </button>
              )}
              {items.some((item) => item.id === closedTab) && (
                <button className="outline" onClick={() => open(items.find((item) => item.id === closedTab))}>
                  Reopen closed tab
                </button>
              )}
              <button className="outline" onClick={() => M("Quick search")}>
                <Search /> Quick search
              </button>
            </div>
          </article>
        ) : (
        <>
        <RequestAssist
          context={variableContext}
          tab={tab}
          className={expanded ? "responseOnly" : split ? "splitResponse" : ""}
        >
          <div className="workTabs">
            <RequestTabs
              changedTabs={changedTabs}
              closeLast={() => {
                rememberClosed(r.id);
                select(null);
                expandPane(false);
                toggleSendOptions(false);
              }}
              {...{ items, r, tabs, setTabs, open, view, duplicate }}
              add={(group) => add(group, currentFolder?.id)}
              docs={() => M("Documentation")}
            />
            <div className="envPicker">
              <button
                title="Variables and environments"
                aria-label="Manage environments"
                onClick={() => M("Variables")}
              >
                <Globe />
              </button>
              <select
                aria-label="Active environment"
                value={env}
                onChange={(e) => {
                  E(e.target.value);
                  try {
                    localStorage.setItem(varKey + ":env", e.target.value);
                  } catch {
                    toast("Environment selected for this tab only");
                  }
                }}
              >
                {[
                  ...new Set([
                    env,
                    "Local",
                    "Development",
                    "Staging",
                    "Production",
                    ...rows
                      .filter((row) => row.scope === "Environment")
                      .map((row) => row.target),
                  ]),
                ].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="crumb">
            <span className="httpGlyph" aria-hidden="true">
              HTTP
            </span>
            <button
              className="locationButton"
              title={currentPath.map((p) => p.name).join(" / ")}
              aria-label="Move or copy request"
              disabled={view || saving}
              onClick={() => M("Move or copy request")}
            >
              <span>{currentPath.map((p) => p.name).join("  ›  ")}</span>
            </button>
            {currentFolder && (
              <button
                className="scopeShortcut"
                title="Edit parent authorization and variables"
                aria-label="Parent settings"
                onClick={() => editScope(currentFolder.id)}
              >
                <Settings2 />
              </button>
            )}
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
            {view ? (
              "View only"
            ) : (
              <div className="requestSave">
                <button
                  aria-label="Save"
                  className="outline"
                  disabled={saving}
                  title="Save current request (Ctrl+S)"
                  onClick={saveTab}
                >
                  <Save />
                  <span>Save</span>
                </button>
                <EditorMenu
                  label="Save options"
                  icon={<ChevronDown />}
                  className="saveAsShortcut"
                  disabled={saving}
                >
                  <button
                    onClick={() => M("Save request as")}
                    aria-label="Save request as"
                  >
                    <CopyPlus /> Save as… <kbd>Ctrl Shift S</kbd>
                  </button>
                </EditorMenu>
              </div>
            )}
            <EditorMenu label="Request actions">
              <button
                onClick={() => {
                  expandPane(false);
                  T("Tests");
                }}
              >
                <FlaskConical /> Tests
              </button>
              <button
                onClick={() => {
                  expandPane(false);
                  T("Notes");
                }}
              >
                <NotebookPen /> Notes
              </button>
              <button onClick={() => M("Request settings")}>
                <SlidersHorizontal /> Request settings
              </button>
              <hr />
              <References
                folder={inherited.folder}
                r={r}
                pathParams={pathParams}
                rows={rows}
                env={env}
                open={() => M("Variables")}
              />
              <button onClick={() => M("cURL")}>
                <CodeXml /> cURL
              </button>
              <button disabled={busy} onClick={() => M("Collection runner")}>
                <Play /> Run collection
              </button>
              {!view && (
                <>
                  <hr />
                  <button
                    disabled={saving || sending || (shared && items.length === 1)}
                    className="dangerAction"
                    onClick={() => deleteEntry(r.id)}
                  >
                    <Trash2 /> Delete request
                  </button>
                </>
              )}
            </EditorMenu>
            <div className="requestShare">
              <button onClick={() => M("Share")}>Share</button>
              <button
                title={
                  shared && !key
                    ? "Copy workspace link"
                    : "Share workspace link"
                }
                aria-label={
                  shared && !key
                    ? "Copy workspace link"
                    : "Share workspace link"
                }
                onClick={() =>
                  shared && !key ? copy(root + "/#team/" + id) : M("Share")
                }
              >
                <Link2 />
              </button>
            </div>
          </div>
          <div className="bar">
            <div className="url">
              <select
                aria-label="HTTP method"
                disabled={view}
                className={r.method}
                value={r.method}
                onChange={async (e) => {
                  const choice = e.target.value;
                  if (choice !== "custom") return change({ method: choice });
                  const method = (await promptDialog("Custom HTTP method", ""))
                    ?.trim()
                    .toUpperCase();
                  if (!method) return;
                  if (!composerMethod(method))
                    return toast(
                      "Enter a supported HTTP method, for example PROPFIND.",
                    );
                  change({ method });
                }}
              >
                {[...new Set([...methods, r.method])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
                <option value="custom">Custom…</option>
              </select>
              <UrlEditor
                {...{ r, env, rows, policies }}
                readOnly={view || saving}
                updateVariable={updateVariable}
                path={currentPath}
                manage={manageVariable}
              >
                <input
                  aria-label="Request URL"
                  autoComplete="off"
                  onPaste={(e) => {
                    if (view || saving) return;
                    const text = e.clipboardData.getData("text/plain");
                    if (!/^\s*curl(?:\.exe)?\s/i.test(text)) return;
                    e.preventDefault();
                    pasteCurl(text.trim());
                    M("Import");
                  }}
                  value={r.url}
                  readOnly={view}
                  placeholder="Enter an API URL"
                  onKeyDown={(e) =>
                    e.key === "Enter" && !e.ctrlKey && !e.metaKey && send(r)
                  }
                  onChange={(e) => change(editUrl(r, e.target.value))}
                />
              </UrlEditor>
            </div>
            <div
              className="sendGroup"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget))
                  toggleSendOptions(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") toggleSendOptions(false);
              }}
            >
              <button
                className="primary"
                disabled={busy && !sending}
                onClick={() => (sending ? abort.current?.abort() : send(r))}
              >
                {sending ? <><span className="requestSpinner" aria-hidden="true" /> Cancel</> : "Send"}
              </button>
              <button
                className="primary sendArrow"
                aria-label="Send options"
                aria-expanded={sendOptions}
                disabled={busy}
                onClick={() => toggleSendOptions(!sendOptions)}
              >
                <ChevronDown />
              </button>
              {sendOptions && (
                <div className="sendMenu">
                  <button onClick={() => send(r, {}, {}, true)}>
                    <Download /> Send and Download
                  </button>
                  <button
                    onClick={() => {
                      toggleSendOptions(false);
                      M("Collection runner");
                    }}
                  >
                    <Play /> Run collection requests
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="tabs">
            <button onClick={() => M("Documentation")}>
              <FileText /> Docs
            </button>
            {[
              "Params",
              "Auth",
              "Headers",
              "Body",
              "Scripts",
              "Settings",
              ...(["Tests", "Notes"].includes(tab) ? [tab] : []),
            ].map((s) => (
              <button
                key={s}
                aria-pressed={tab === s}
                className={tab === s ? "active" : ""}
                onClick={() => T(s)}
              >
                {s === "Auth" ? "Authorization" : s}
                {((s === "Auth" &&
                  (policies[r.id]?.auth?.type || inherited.auth?.type) &&
                  (policies[r.id]?.auth?.type || inherited.auth?.type) !==
                    "none") ||
                  (s === "Body" && r.body && r.bodyMode !== "none") ||
                  (s === "Scripts" && (r.preScript || r.postScript))) && (
                  <i className="configured" />
                )}
                {s === "Params" && paramCount > 0 && (
                  <small>{paramCount}</small>
                )}
                {s === "Headers" && r.headers.trim() && (
                  <small>{headerRows(r).filter((h) => h.enabled).length}</small>
                )}
              </button>
            ))}
            <div className="tools">
              <button
                className="sampleCookies"
                onClick={() => M("Cookies")}
                title="Inspect a sample cookie offline"
              >
                Cookies
              </button>
            </div>
          </div>
          <div
            className="editor"
            style={editorHeight ? { height: editorHeight } : undefined}
          >
            {tab === "Params" ? (
              <Params key={r.id} {...{ r, view, change, pathParams }} />
            ) : ["Body", "Headers"].includes(tab) ? (
              <BodyEditor
                variables={variableContext}
                schema={schemas[r.id]}
                setSchema={(value) =>
                  setSchemas((prev) => ({ ...prev, [r.id]: value }))
                }
                key={r.id + tab}
                {...{ r, view, change, tab }}
                files={files[r.id] || {}}
                setFiles={(next) =>
                  setFiles((prev) => ({ ...prev, [r.id]: next }))
                }
              />
            ) : tab === "Auth" ? (
              <>
                <AuthEditor
                  key={r.id}
                  workspace
                  extraActions={<>
                    <button className="auth-extra" onClick={() => M("OAuth 2.0")}>
                      OAuth 2.0 · PKCE
                    </button>
                    {currentPath.slice(1).map((p) => (
                      <button className="auth-extra" key={p.id} onClick={() => editScope(p.id)}>
                        {p.name} · Settings
                      </button>
                    ))}
                  </>}
                  tokenEditor={{
                    env,
                    readOnly: view || saving,
                    resolve: previewValues(
                      rows,
                      r.group,
                      env,
                      currentPath,
                      policies,
                    ),
                    save: setTokenValue,
                    savedValue: (key, { scope, target }) => {
                      const row = scope === "Folder"
                        ? policies[target]?.variables?.find((v) => v.key === key && !v.disabled)
                        : privateRows.find((v) => v.enabled && v.key === key &&
                            v.scope === scope && v.target === target);
                      return row?.value ?? "";
                    },
                    manage: (scope, target) => {
                      if (scope === "Folder") return editScope(target);
                      selectVariableScope(scope);
                      M("Variables");
                    },
                  }}
                  auth={policies[r.id]?.auth}
                  setAuth={(auth) => configure(r.id, { auth })}
                  collectionAuth={policies[rootId]?.auth}
                  setCollectionAuth={(auth) => configure(rootId, { auth })}
                  parentAuth={inherited.auth}
                  parentName={inherited.source}
                  editParent={
                    currentPath.length > 1
                      ? () => editScope(currentFolder.id)
                      : undefined
                  }
                  group={r.group}
                />
              </>
            ) : tab === "Scripts" ? (
              <Scripts key={r.id} {...{ r, change, view, copy }} />
            ) : tab === "Tests" ? (
              <Assertions {...{ r, change, view }} />
            ) : tab === "Settings" ? (
              <InlineSettings
                defaults={settings}
                options={requestSettings(r, settings)}
                custom={!!r.httpOptions}
                readOnly={view || saving}
                change={(httpOptions) => change({ httpOptions })}
                more={() => M("Request settings")}
              />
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
          {!expanded && (
            <PaneDivider height={editorHeight} resize={resizeEditor} />
          )}
          <div className="response" key={r.id} data-request={r.id}>
            <div className="row">
              <strong>Response</strong>
              <label
                className="responseHistory"
                title="Recent responses for this request"
              >
                <History />
                <select
                  aria-label="Response history"
                  disabled={!previous.length || busy}
                  value={selected?.key || ""}
                  onChange={(e) => {
                    selectPast(e.target.value);
                    O("Body");
                    Q(null);
                  }}
                >
                  <option value="">{selected ? "Current" : "History"}</option>
                  {previous.map((item) => (
                    <option key={item.key} value={item.key}>
                      {new Date(item.at).toLocaleTimeString()} ·{" "}
                      {item.data.status}
                    </option>
                  ))}
                </select>
              </label>
              <span className="grow" />
              {result && !result.error && (
                <>
                  <small className={result.ok ? "badge" : "bad"}>
                    {result.status}
                  </small>
                  <ResponseMetrics result={result} />
                  {!result.mock && !result.downloadOnly && (
                    <button
                      className="saveExample"
                      aria-label="Save as example"
                      title="Save as example"
                      onClick={saveExample}
                    >
                      <Save />
                      <span>Save as example</span>
                    </button>
                  )}
                </>
              )}
              <button
                title="Clear response"
                aria-label="Clear response"
                hidden={!result}
                disabled={!result || busy}
                onClick={() => {
                  selectPast("");
                  setSnapshots((list) =>
                    list.filter((item) => item.id !== r.id),
                  );
                  R((prev) => {
                    const next = { ...prev };
                    delete next[r.id];
                    return next;
                  });
                  Q(null);
                  O("Body");
                  expandPane(false);
                }}
              >
                <Eraser />
              </button>
              {result || expanded ? (
                <button
                  title={expanded ? "Restore editor" : "Expand response"}
                  aria-label={expanded ? "Restore editor" : "Expand response"}
                  onClick={() => expandPane(!expanded)}
                >
                  {expanded ? <Minimize2 /> : <Maximize2 />}
                </button>
              ) : (
                <EditorMenu label="Response options">
                  <button onClick={() => expandPane(true)}>
                    <Maximize2 /> Expand response
                  </button>
                  <button onClick={() => M("Request settings")}>
                    <History /> Examples and log
                  </button>
                </EditorMenu>
              )}
            </div>
            <div className="tabs">
              {[
                "Body",
                "Preview",
                ...(result?.visualization ? ["Visualize"] : []),
                "Tree",
                "Table",
                "Headers",
                "Raw",
                "Test",
                ...(previous.length &&
                responses[r.id] &&
                !responses[r.id].error &&
                !result?.error
                  ? ["Compare"]
                  : []),
                ...(!result?.hex &&
                (result?.mime === "text/html" ||
                  result?.mime?.includes("xml") ||
                  /^[\s]*[\[{]/.test(result?.raw || ""))
                  ? ["Filter"]
                  : []),
              ].map((s) => (
                <button
                  key={s}
                  aria-pressed={output === s}
                  className={output === s ? "active" : ""}
                  onClick={() => O(s)}
                >
                  {s}
                </button>
              ))}
              <span className="grow" />
              {lineTools && (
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
            {lineTools && query !== null && (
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
            {sending ? (
              <LoadingLines label="Waiting for response" />
            ) : !result ? (
              <ResponseActions
                send={() => send(r)}
                inspect={(data) =>
                  O(data.visualization ? "Visualize" : "Preview")
                }
                writeTests={() => {
                  expandPane(false);
                  T("Tests");
                }}
              />
            ) : output === "Compare" &&
              previous.length &&
              responses[r.id] ? (
              <CompareResponses
                key={r.id + past}
                latest={responses[r.id]}
                previous={previous}
                selected={selected}
              />
            ) : output === "Visualize" && result.visualization ? (
              <ResponsePreview
                result={{ mime: "text/html", raw: result.visualization }}
              />
            ) : output === "Preview" && !result.error ? (
              <ResponsePreview result={result} />
            ) : output === "Filter" && !result.error ? (
              <ResponseFilter
                key={r.id + past}
                result={result}
                copy={copy}
                close={() => O("Body")}
              />
            ) : output === "Table" && !result.error ? (
              <ResponseTable key={r.id + past} raw={result.raw} />
            ) : output === "Tree" && !result.error ? (
              <JsonExplorer key={r.id + past} raw={result.raw} copy={copy} />
            ) : output === "Headers" && result.headers ? (
              <ResponseHeaders
                text={result.headers}
                query={query}
                copy={copy}
              />
            ) : output === "Body" && result.hex ? (
              <div className="binaryPreview">
                <strong>
                  Binary response · Hex preview · {Math.min(512, result.size)}{" "}
                  of {result.size} bytes
                </strong>
                <pre>
                  {result.hex
                    .split("\n")
                    .filter(
                      (line) =>
                        !query ||
                        line.toLowerCase().includes(query.toLowerCase()),
                    )
                    .join("\n")}
                </pre>
              </div>
            ) : (
              <div className={"code " + (wrap ? "wrapped" : "")}>
                {result.error ||
                    (code
                        ? code.split("\n").map((line, n) =>
                            query &&
                            !line
                              .toLowerCase()
                              .includes(query.toLowerCase()) ? null : (
                              <div className="responseLine" key={n}>
                                <span>{n + 1}</span>
                                <span className="responseLineText" style={{ "--response-indent": (line.match(/^ */)?.[0].length || 0) + 2 + "ch" }}>{line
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
                                              ? "str" + (v.length > 120 ? " longResponseString" : "")
                                              : "num"
                                          : ""
                                      }
                                    >
                                      {v}
                                    </span>
                                  ))}</span>
                              </div>
                            ),
                          )
                        : "Empty response")}
              </div>
            )}
          </div>
        </RequestAssist>
        <nav className="utilityRail" aria-label="Request shortcuts">
          <button
            title="View variables"
            aria-label="View variables"
            onClick={() => M("Variables in request")}
          >
            <VarIcon />
          </button>
          <button
            title="Code snippets"
            aria-label="Code snippets"
            onClick={() => M("cURL")}
          >
            <CodeXml />
          </button>
          <button
            title="Request documentation"
            aria-label="Request documentation"
            onClick={() => M("Documentation")}
          >
            <FileText />
          </button>
          <button
            title="Configure request"
            aria-label="Configure request"
            onClick={() => M("Request settings")}
          >
            <SlidersHorizontal />
          </button>
        </nav>
        </>
        )}
      </main>
      <StatusBar
        hidden={hiddenSidebar}
        toggle={() => hideSidebar(!hiddenSidebar)}
        split={split}
        changeLayout={() => splitPane(!split)}
        {...{ choose, busy, shared, sync, dirty, history, open, items }}
      />
      {modal && (
        <div
          className={
            modal === "Variables in request" ? "overlay varDrawer" : "overlay"
          }
          onKeyDown={(e) => {
            if (
              [
                "Variables in request",
                "Account",
                "Register",
                "Cookies",
              ].includes(modal) &&
              e.key === "Escape"
            )
              M("");
          }}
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
              <strong>
                {modal === "Variables in request" ? "Variables" : modal}
              </strong>
              <span className="grow" />
              <button
                aria-label="Close"
                disabled={liveTool(modal) && busy}
                onClick={() => M("")}
              >
                <X />
              </button>
            </div>
            {modal === "Move or copy request" || modal === "Save request as" ? (
              <RequestLocation
                saveAs={modal === "Save request as"}
                r={r}
                groups={groups}
                folders={nodes.filter((e) => e.depth && e.node.children)}
                currentId={currentPath.length > 1 ? currentFolder.id : ""}
                submit={async (name, group, duplicate, folderId) => {
                  if (view || saving) return;
                  const next = {
                    ...r,
                    name,
                    group,
                    id: duplicate ? crypto.randomUUID() : r.id,
                  };
                  const target =
                    folderId || layout.find((root) => root.name === group)?.id;
                  const placed = await place(
                    duplicate
                      ? [...items, next]
                      : items.map((i) => (i === r ? next : i)),
                    next,
                    !duplicate && currentFolder?.id === target
                      ? undefined
                      : target,
                    duplicate ? r.id : undefined,
                  );
                  if (!placed) return;
                  S("Collections");
                  F("");
                  filterStars(false);
                  open(next);
                  M("");
                }}
              />
            ) : modal === "Quick search" ? (
              <Jump
                items={searchable}
                {...{ stars, open, choose }}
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
              <React.Suspense fallback={<LoadingLines label="Loading schema editor" />}>
                <GraphStudio
                  r={r}
                  values={values(rows, r.group, env)}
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
              <React.Suspense fallback={<LoadingLines label="Loading specification editor" />}>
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
              <React.Suspense fallback={<LoadingLines label="Loading protocol editor" />}>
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
                onToken={(auth) => {
                  configure(r.id, { auth });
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
            ) : modal === "Cookies" ? (
              <>
                <AgentSession
                  agent={agent}
                  connect={() => M("Desktop Agent")}
                />
                <SampleCookies />
              </>
            ) : modal === "Request settings" ? (
              <Options
                settings={requestSettings(r, settings)}
                custom={!!r.httpOptions}
                view={view}
                override={(httpOptions) => change({ httpOptions })}
                update={
                  r.httpOptions
                    ? (httpOptions) => change({ httpOptions })
                    : Settings
                }
                result={result}
                examples={examples[r.id] || []}
                setExamples={(next) => Examples({ ...examples, [r.id]: next })}
                history={history}
                preview={replayExample}
                saveExample={saveExample}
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
                  Postman collection, environment, globals or OpenAPI JSON
                </button>
                <CurlImport
                  initial={pastedCurl}
                  group={r.group}
                  onImport={(next) => {
                    update([...items, next]);
                    open(next);
                    M("");
                  }}
                />
              </>
            ) : modal === "Account" || modal === "Register" ? (
              <Account
                user={user}
                initialMode={modal === "Register" ? "register" : "login"}
                dialog
              />
            ) : modal === "Variables in request" ? (
              <VariablePane
                context={variableContext}
                auth={resolvePolicy(currentPath, policies, r.id).auth}
                params={[
                  ...pathParams,
                  ...paramsFor(r).filter((x) => x.enabled),
                ]}
                readOnly={view || saving}
                update={updateVariable}
                manage={manageVariable}
              />
            ) : modal === "Variables" ? (
              <Variables
                imported={variableImport}
                policies={policies}
                initialScope={variableScope}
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
