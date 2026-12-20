import React, { useRef, useState } from "react";
import {
  Layers,
  History,
  Workflow,
  FileCode2,
  ShieldCheck,
  Braces,
  PanelLeft,
  Columns2,
  SquareTerminal,
  Play,
  CheckCircle2,
  X,
  PanelTop,
  Search,
  Ellipsis,
  Files,
  BookOpen,
  Table2,
  Activity,
} from "lucide-react";

const shortcuts = [
  [Braces, "Variables", "Environments"],
  [FileCode2, "Spec Studio", "Specs"],
  [Workflow, "Flows", "Flows"],
  [ShieldCheck, "Vault", "Vault"],
  [BookOpen, "Documentation", "Documents"],
  [Table2, "Collection runner", "Datasets and runner"],
  [Activity, "API monitor", "Monitors"],
];
export function ActivityRail({ section, browse, choose, hidden, storageKey }) {
  const dialog = useRef(null);
  const key = storageKey + ":sidebar";
  const [enabled, setEnabled] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) return saved;
    } catch {}
    return shortcuts.slice(0, 4).map(([, name]) => name);
  });
  function toggle(name) {
    const next = enabled.includes(name)
      ? enabled.filter((k) => k !== name)
      : [...enabled, name];
    setEnabled(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  return (
    <nav className="activityRail" aria-label="Workspace sections">
      {[
        [Layers, "Collections", "Items"],
        [History, "History", "History"],
        [Files, "Local files", "Local files"],
        ...shortcuts.filter(([, name]) => enabled.includes(name)),
      ].map(([Icon, name, label], i) => (
        <button
          key={name}
          title={label}
          aria-label={i < 3 ? name : "Open " + name}
          aria-pressed={i < 3 ? !hidden && section === name : undefined}
          onClick={() => (i < 3 ? browse(name) : choose(name))}
        >
          <Icon />
          {label}
        </button>
      ))}
      <button
        className="railMore"
        title="Customize sidebar"
        aria-label="Customize sidebar"
        onClick={() => dialog.current.showModal()}
      >
        <Ellipsis />
      </button>
      <dialog
        ref={dialog}
        className="railPreferences"
        aria-label="Customize sidebar"
      >
        <div className="row">
          <strong>Customize sidebar</strong>
          <span className="grow" />
          <button
            aria-label="Close sidebar settings"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
        {shortcuts.map(([Icon, name, label]) => (
          <label key={name}>
            <Icon />
            {label}
            <span className="grow" />
            <input
              type="checkbox"
              checked={enabled.includes(name)}
              onChange={() => toggle(name)}
            />
          </label>
        ))}
      </dialog>
    </nav>
  );
}

export function LocalFiles({ items, files, filter, open, detach }) {
  const attachments = items.flatMap((item) =>
    Object.entries(files[item.id] || {})
      .filter(([, file]) => file)
      .map(([key, file]) => ({ item, key, file })),
  );
  const visible = attachments.filter(({ item, file }) =>
    (file.name + " " + item.name).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="localAttachments">
      {!visible.length && (
        <p>
          {attachments.length
            ? "No matching files."
            : "Attach a file to a binary or form-data request to see it here. Files stay in this session."}
        </p>
      )}
      {visible.map(({ item, key, file }) => (
        <div key={JSON.stringify([item.id, key])}>
          <button onClick={() => open(item)}>
            <Files />
            <span>
              {file.name}
              <small>
                {item.name} · {file.size.toLocaleString()} B
              </small>
            </span>
          </button>
          {detach && (
            <button
              aria-label={"Detach " + file.name}
              title="Detach from request"
              onClick={() => detach(item.id, key)}
            >
              <X />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function StatusBar({
  hidden,
  toggle,
  split,
  changeLayout,
  choose,
  busy,
  shared,
  sync,
  dirty,
  history,
  open,
  items,
}) {
  const consoleRef = useRef(null);

  return (
    <>
      <div className="statusBar" role="group" aria-label="Workspace controls">
        <button
          className="desktopAction"
          aria-label="Toggle sidebar"
          aria-expanded={!hidden}
          title="Toggle sidebar"
          onClick={toggle}
        >
          <PanelLeft />
        </button>
        <button className="mobileAction" onClick={() => choose("Quick search")}>
          <Search />
          Find
        </button>
        <button onClick={() => consoleRef.current.showModal()}>
          <SquareTerminal />
          Console <span>{history.length}</span>
        </button>
        <button disabled={busy} onClick={() => choose("Collection runner")}>
          <Play />
          Runner
        </button>
        <span className="grow" />
        <small>
          <CheckCircle2 />
          {dirty ? "Unsaved changes" : shared ? sync : "Local workspace"}
        </small>
        <button className="mobileAction" onClick={() => choose("Variables")}>
          <Braces />
          Envs
        </button>
        <button
          className="layoutAction"
          aria-label="Side-by-side response"
          title="Toggle side-by-side response"
          aria-pressed={split}
          onClick={changeLayout}
        >
          {split ? <PanelTop /> : <Columns2 />}
          {split ? "Stack panes" : "Split panes"}
        </button>
      </div>
      <dialog
        ref={consoleRef}
        aria-labelledby="consoleTitle"
        className="requestConsole"
      >
        <div className="row">
          <SquareTerminal />
          <strong id="consoleTitle">Request console</strong>
          <span className="grow" />
          <button
            aria-label="Close console"
            onClick={() => consoleRef.current.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Last 50 completed requests this session. Select a saved request to
          open it without sending.
        </p>
        {history.length === 0 && <p>No completed requests yet.</p>}
        {history.map((h, index) => {
          const item = items.find((r) => r.id === h.id);
          return (
            <button
              className="consoleItem"
              key={index}
              disabled={!item}
              onClick={() => {
                consoleRef.current.close();
                open(item);
              }}
            >
              <em className={h.method}>{h.method}</em>
              <span>{h.name}</span>
              <b>{h.status}</b>
              <span>{h.time} ms</span>
            </button>
          );
        })}
      </dialog>
    </>
  );
}
