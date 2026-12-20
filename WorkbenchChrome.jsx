import React, { useRef } from "react";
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
} from "lucide-react";

export function ActivityRail({ section, browse, choose, hidden }) {
  return (
    <nav className="activityRail" aria-label="Workspace sections">
      {[
        [Layers, "Collections", "Items"],
        [History, "History", "History"],
        [Braces, "Variables", "Envs"],
        [FileCode2, "Spec Studio", "Specs"],
        [Workflow, "Flows", "Flows"],
        [ShieldCheck, "Vault", "Vault"],
      ].map(([Icon, name, label], i) => (
        <button
          key={name}
          title={name}
          aria-label={i < 2 ? name : "Open " + name}
          aria-pressed={i < 2 ? !hidden && section === name : undefined}
          onClick={() => (i < 2 ? browse(name) : choose(name))}
        >
          <Icon />
          {label}
        </button>
      ))}
    </nav>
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
