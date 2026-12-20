import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Layers,
  Plus,
  Star,
  Ellipsis,
  ArrowUp,
  ArrowDown,
  FolderPlus,
  Trash2,
  Download,
  X,
} from "lucide-react";
import {
  addFolder,
  dropPosition,
  entries,
  maxDepth,
  moveNode,
} from "./collections.js";
import "./collections.css";

function Actions({
  entry,
  nodes,
  name,
  close,
  move,
  create,
  rename,
  remove,
  deleteCollection,
  exportRoot,
  step,
  configure,
}) {
  const dialog = useRef(null);
  const [destination, pick] = useState(entry.parent?.id ?? "");
  const [draft, edit] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [error, fail] = useState("");
  const container = !!entry.node.children;
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function run(fn) {
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <dialog
      className="organizeDialog"
      ref={dialog}
      aria-label="Organize collection"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <div className="row">
          <strong>{name}</strong>
          <span className="grow" />
          <button aria-label="Close organizer" onClick={close}>
            <X />
          </button>
        </div>
        <div className="orderButtons">
          <button
            className="outline"
            disabled={!entry.index}
            onClick={() => run(() => step(-1))}
          >
            <ArrowUp /> Move up
          </button>
          <button
            className="outline"
            disabled={entry.index === entry.list.length - 1}
            onClick={() => run(() => step(1))}
          >
            <ArrowDown /> Move down
          </button>
        </div>
        <small>
          Alt + ↑ or ↓ reorders siblings. Alt + → nests under the previous
          folder. Alt + ← moves out one level.
        </small>
        {entry.parent && (
          <>
            <label>
              Move to
              <select
                aria-label="Move to"
                value={destination}
                onChange={(e) => pick(e.target.value)}
              >
                {nodes
                  .filter(
                    (e) =>
                      e.node.children &&
                      e.id !== entry.id &&
                      !e.parents.includes(entry.node),
                  )
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {[...e.parents, e.node].map((p) => p.name).join(" / ")}
                    </option>
                  ))}
              </select>
            </label>
            <p>
              Moving across collections changes inherited variables and
              authorization.
            </p>
            <button
              className="primary"
              disabled={destination === entry.parent.id}
              onClick={() => run(() => move(destination))}
            >
              Move here
            </button>
          </>
        )}
        {container && (
          <>
            <button className="outline" onClick={configure}>
              {entry.parent ? "Folder settings" : "Collection authorization"}
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(() => (renaming ? rename(draft) : create(draft)));
              }}
            >
              <label>
                {renaming ? "Folder name" : "New folder name"}
                <input
                  className="outline"
                  required
                  value={draft}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              <button
                className="outline"
                disabled={
                  !draft.trim() || (!renaming && entry.depth >= maxDepth)
                }
              >
                <FolderPlus />
                {renaming ? "Save name" : "Create folder"}
              </button>
            </form>
            {entry.parent && (
              <button
                onClick={() => {
                  edit(renaming ? "" : name);
                  setRenaming(!renaming);
                }}
              >
                {renaming ? "Cancel rename" : "Rename folder"}
              </button>
            )}
            {!entry.parent ? (
              <>
                <button
                  type="button"
                  className="outline"
                  disabled={!entry.count}
                  onClick={exportRoot}
                >
                  <Download /> Export collection
                </button>
                <button
                  type="button"
                  className="bad"
                  onClick={() => run(deleteCollection)}
                >
                  <Trash2 /> Delete collection
                </button>
              </>
            ) : (
              !entry.node.children.length && (
                <button className="bad" onClick={() => run(remove)}>
                  Remove empty folder
                </button>
              )
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </dialog>
  );
}

export function CollectionTree({
  doc,
  nodes,
  r,
  filtered,
  collapsed,
  collapse,
  stars,
  toggleStar,
  open,
  add,
  readOnly,
  commit,
  deleteCollection,
  exportRoot,
  configure,
  searching,
  toast,
}) {
  const [menu, show] = useState(null);
  const drag = useRef(null);
  const [hover, highlight] = useState(null);
  const rowRefs = useRef(new Map());
  const requests = new Map(doc.items.map((item) => [item.id, item]));
  const label = (e) => e.node.name ?? requests.get(e.id).name;
  const chosen = nodes.find((e) => e.id === menu);
  const visible = new Set(filtered.map((i) => i.id));
  if (searching)
    for (const e of nodes)
      if (visible.has(e.id)) for (const p of e.parents) visible.add(p.id);

  function focus(id) {
    requestAnimationFrame(() => rowRefs.current.get(id)?.focus());
  }
  async function finish(next, id, message) {
    if (readOnly) return;
    if ((await commit(next)) === false) return;
    const path = entries(next.layout).find((e) => e.id === id)?.parents ?? [];
    collapse((old) => old.filter((k) => !path.some((p) => p.id === k)));
    show(null);
    focus(id);
    toast(message);
  }
  function move(e, parent, index) {
    const next = moveNode(doc, e.id, parent, index);
    return finish(next, e.id, "Moved " + label(e));
  }
  function step(e, by) {
    return move(e, e.parent?.id ?? null, e.index + by);
  }
  function modifyFolder(kind, value) {
    if (kind === "create") {
      const next = addFolder(doc, chosen.id, value);
      const created = entries(next.layout)
        .find((e) => e.id === chosen.id)
        .node.children.at(-1);
      return finish(next, created.id, "Created " + created.name);
    }
    const layout = structuredClone(doc.layout);
    const target = entries(layout).find((e) => e.id === chosen.id);
    if (kind === "rename") {
      target.node.name = value.trim();
      return finish({ ...doc, layout }, target.id, "Folder renamed");
    } else if (!target.node.children.length) {
      target.list.splice(target.index, 1);
      return finish(
        { ...doc, layout },
        target.parent?.id ?? layout[0]?.id,
        "Removed empty container",
      );
    }
  }
  async function key(e, event) {
    if (
      readOnly ||
      !event.altKey ||
      !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
    )
      return;
    event.preventDefault();
    try {
      if (event.key === "ArrowUp" || event.key === "ArrowDown")
        await step(e, event.key === "ArrowUp" ? -1 : 1);
      else if (
        event.key === "ArrowRight" &&
        e.parent &&
        e.list[e.index - 1]?.children
      )
        await move(e, e.list[e.index - 1].id);
      else if (event.key === "ArrowLeft" && e.depth > 1) {
        const parent = nodes.find((p) => p.id === e.parent.id);
        await move(e, parent.parent.id, parent.index + 1);
      }
    } catch (err) {
      toast(err.message);
    }
  }
  function edge(event, e) {
    const rect = event.currentTarget.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    if (
      e.node.children &&
      drag.current?.parent &&
      (!e.parent || (y >= 0.25 && y <= 0.75))
    )
      return "inside";
    return y < 0.5 ? "before" : "after";
  }
  function stop() {
    drag.current = null;
    highlight(null);
  }
  return (
    <>
      {nodes.map((e) => {
        if (
          searching
            ? !visible.has(e.id)
            : e.parents.some((p) => collapsed.includes(p.id))
        )
          return null;
        const item = requests.get(e.id);
        const name = label(e);
        const closed = !searching && collapsed.includes(e.id);
        const group = e.parents[0]?.name ?? name;
        return (
          <div
            className={"collectionNode " + (item ? "requestRow" : "folder")}
            key={e.id}
            style={{ "--indent": Math.min(e.depth, 5) * 12 + "px" }}
            data-level={e.depth}
            data-drop={hover?.id === e.id ? hover.edge : undefined}
            draggable={!readOnly && !searching}
            onDragStart={(event) => {
              if (readOnly || searching) {
                event.preventDefault();
                return;
              }
              drag.current = e;
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("application/x-relay-node", e.id);
            }}
            onDragOver={(event) => {
              if (!drag.current || readOnly || searching) return;
              event.preventDefault();
              const position = edge(event, e);
              if (hover?.id !== e.id || hover.edge !== position)
                highlight({ id: e.id, edge: position });
            }}
            onDragEnd={stop}
            onDrop={async (event) => {
              event.preventDefault();
              try {
                if (!drag.current || readOnly || searching) return;
                const args = dropPosition(
                  doc.layout,
                  drag.current.id,
                  e.id,
                  edge(event, e),
                );
                await move(drag.current, ...args);
              } catch (err) {
                toast(err.message);
              } finally {
                stop();
              }
            }}
          >
            <button
              ref={(el) => {
                if (el) rowRefs.current.set(e.id, el);
                else rowRefs.current.delete(e.id);
              }}
              className={
                item
                  ? "entry" + (item === r ? " selected" : "")
                  : "containerName"
              }
              aria-expanded={item ? undefined : !closed}
              disabled={!item && searching}
              aria-current={item === r ? "page" : undefined}
              aria-keyshortcuts={
                readOnly
                  ? undefined
                  : "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
              }
              title={[...e.parents.map((p) => p.name), name].join(" / ")}
              onKeyDown={(event) => key(e, event)}
              onClick={() =>
                item
                  ? open(item)
                  : collapse(
                      closed
                        ? collapsed.filter((k) => k !== e.id)
                        : [...collapsed, e.id],
                    )
              }
            >
              {item ? (
                <em className={item.method}>{item.method}</em>
              ) : (
                <>
                  {closed ? <ChevronRight /> : <ChevronDown />}
                  {!e.parent ? (
                    <Layers />
                  ) : closed ? (
                    <Folder />
                  ) : (
                    <FolderOpen />
                  )}
                </>
              )}
              <span>{name}</span>
              {!item && <small>{e.count}</small>}
            </button>
            {item ? (
              <button
                className="pin"
                aria-label={"Favorite " + name}
                aria-pressed={stars.includes(item.id)}
                onClick={() => toggleStar(item.id)}
              >
                <Star
                  fill={stars.includes(item.id) ? "currentColor" : "none"}
                />
              </button>
            ) : (
              !readOnly && (
                <button
                  title="Add request"
                  aria-label={"Add request to " + name}
                  onClick={() => add(group, e.id)}
                >
                  <Plus />
                </button>
              )
            )}
            {!readOnly && (
              <button
                className="nodeActions"
                title="Organize and reorder"
                aria-label={"Organize " + name}
                onClick={() => show(e.id)}
              >
                <Ellipsis />
              </button>
            )}
          </div>
        );
      })}
      {chosen && !readOnly && (
        <Actions
          entry={chosen}
          configure={() => {
            show(null);
            configure(chosen.id);
          }}
          nodes={nodes}
          name={label(chosen)}
          close={() => {
            show(null);
            focus(chosen.id);
          }}
          move={(id) => move(chosen, id)}
          step={(by) => step(chosen, by)}
          create={(value) => modifyFolder("create", value)}
          rename={(value) => modifyFolder("rename", value)}
          remove={() => modifyFolder("remove")}
          exportRoot={() => {
            show(null);
            exportRoot(chosen.node);
          }}
          deleteCollection={async () => {
            if (await deleteCollection(chosen.node)) show(null);
          }}
        />
      )}
    </>
  );
}
