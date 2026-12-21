import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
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
  disclose,
  renameEntry,
  sortChildren,
} from "./collections.js";
import { CollectionMenu } from "./CollectionMenu.jsx";
import { confirmDialog } from "./dialogs.js";
import "./collections.css";

export function CollectionDisclosure({ nodes, collapsed, collapse }) {
  if (!nodes.length) return null;
  const expand = nodes.some((e) => e.node.children && collapsed.includes(e.id));
  const title = expand ? "Expand all collections" : "Collapse all collections";
  return (
    <button
      title={title}
      aria-label={title}
      onClick={() => collapse((old) => disclose(nodes, old, !expand))}
    >
      {expand ? <ChevronsUpDown /> : <ChevronsDownUp />}
    </button>
  );
}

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
  focusFolder,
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
    if (focusFolder) el.querySelector("form input")?.focus();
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
  duplicateRequest,
  readOnly,
  commit,
  deleteCollection,
  exportRoot,
  configure,
  searching,
  toast,
}) {
  const [menu, show] = useState(null);
  const [point, setPoint] = useState(null);
  const [renaming, editName] = useState(null);
  const [focusFolder, setFocusFolder] = useState(false);
  const drag = useRef(null);
  const [hover, highlight] = useState(null);
  const rowRefs = useRef(new Map());
  const requests = new Map(doc.items.map((item) => [item.id, item]));
  const label = (e) => e.node.name ?? requests.get(e.id).name;
  const chosen = nodes.find((e) => e.id === menu);
  const context = nodes.find((e) => e.id === point?.id);
  const latest = useRef(doc);
  latest.current = doc;
  useEffect(() => {
    if (readOnly) editName(null);
    setPoint(null);
  }, [readOnly, searching]);
  const visible = new Set(filtered.map((i) => i.id));
  if (searching)
    for (const e of nodes)
      if (visible.has(e.id)) for (const p of e.parents) visible.add(p.id);

  // Restore focus during the same commit as the tree change. A deferred
  // animation frame could steal focus from the next keyboard action.
  const [focusTarget, requestFocus] = useState(null);
  useLayoutEffect(() => {
    if (focusTarget) rowRefs.current.get(focusTarget.id)?.focus();
  }, [focusTarget]);
  function focus(id) {
    if (id) requestFocus({ id });
  }
  function contextAt(e, event) {
    if (readOnly && searching && e.parent && e.node.children) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const byKey =
      event.type === "keydown" || (!event.clientX && !event.clientY);
    setPoint({
      id: e.id,
      x: byKey ? rect.left + 22 : event.clientX,
      y: byKey ? rect.bottom : event.clientY,
    });
  }
  function beginRename(e) {
    if (!readOnly && e.parent) editName({ id: e.id, name: label(e) });
  }
  async function submitName(e, value) {
    editName(null);
    if (readOnly || !value.trim() || value.trim() === label(e))
      return focus(e.id);
    if (label(e) !== renaming.name)
      return toast("This name changed. Please review it before renaming.");
    try {
      await finish(renameEntry(doc, e.id, value), e.id, "Renamed " + label(e));
    } catch (err) {
      toast(err.message);
    }
  }
  async function act(e, key) {
    setPoint(null);
    const item = requests.get(e.id);
    try {
      if (key === "open") return open(item);
      if (key === "star") return toggleStar(e.id);
      if (key === "export") return exportRoot(e.node);
      if (key === "collapse" || key === "expand") {
        collapse((old) => disclose(nodes, old, key === "collapse", e.id));
        return focus(e.id);
      }
      if (readOnly) return;
      if (key === "add") return add(e.parents[0]?.name ?? e.node.name, e.id);
      if (key === "settings") return configure(e.id);
      if (key === "delete") return await deleteCollection(e.node);
      if (key === "duplicate") return await duplicateRequest(item, e.parent.id);
      if (key === "rename") return beginRename(e);
      if (key === "asc" || key === "desc") {
        const accepted = await confirmDialog(
          "Sort the direct contents of “" +
            label(e) +
            "” " +
            (key === "asc" ? "A to Z" : "Z to A") +
            "? This changes the request order in collection runs and exports.",
        );
        if (!accepted) return focus(e.id);
        if (latest.current !== doc)
          return toast(
            "The workspace changed. Review the collection before sorting.",
          );
        return await finish(
          sortChildren(doc, e.id, key === "desc"),
          e.id,
          "Sorted " + label(e),
        );
      }
      setFocusFolder(key === "folder");
      show(e.id);
    } catch (err) {
      toast(err.message);
    }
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
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      return contextAt(e, event);
    if (event.key === "F2" && e.parent && !readOnly) {
      event.preventDefault();
      return beginRename(e);
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
      event.preventDefault();
      event.stopPropagation();
      if (!readOnly && !e.node.children && duplicateRequest)
        return act(e, "duplicate");
      return;
    }
    if (
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Home",
        "End",
      ].includes(event.key)
    ) {
      event.preventDefault();
      const ids = nodes
        .filter(
          (n) =>
            rowRefs.current.has(n.id) && !rowRefs.current.get(n.id).disabled,
        )
        .map((n) => n.id);
      const i = ids.indexOf(e.id);
      if (event.key === "Home") return focus(ids[0]);
      if (event.key === "End") return focus(ids.at(-1));
      if (event.key === "ArrowUp") return focus(ids[i - 1]);
      if (event.key === "ArrowDown") return focus(ids[i + 1]);
      if (event.key === "ArrowLeft") {
        if (e.node.children && !collapsed.includes(e.id))
          collapse((old) => [...old, e.id]);
        else if (e.parent) focus(e.parent.id);
      } else if (e.node.children) {
        if (collapsed.includes(e.id))
          collapse((old) => old.filter((k) => k !== e.id));
        else if (e.node.children.length) focus(ids[i + 1]);
      }
      return;
    }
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
        const editing = !readOnly && renaming?.id === e.id;
        const closed = !searching && collapsed.includes(e.id);
        const group = e.parents[0]?.name ?? name;
        return (
          <div
            className={"collectionNode " + (item ? "requestRow" : "folder")}
            key={e.id}
            style={{ "--indent": Math.min(e.depth, 5) * 12 + "px" }}
            data-level={e.depth}
            data-drop={hover?.id === e.id ? hover.edge : undefined}
            onContextMenu={(event) => {
              if (!editing) contextAt(e, event);
            }}
            data-context={point?.id === e.id || undefined}
            draggable={!readOnly && !searching && !editing}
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
            {editing ? (
              <input
                className="treeRename"
                aria-label={"Rename " + renaming.name}
                defaultValue={renaming.name}
                autoFocus
                onFocus={(event) => event.target.select()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitName(e, event.currentTarget.value);
                  } else if (event.key === "Escape") {
                    editName(null);
                    focus(e.id);
                  }
                }}
                onBlur={() => editName(null)}
              />
            ) : (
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
                    ? "Shift+F10"
                    : "Shift+F10 Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" +
                      (e.parent ? " F2" : "") +
                      (item ? " Control+D" : "")
                }
                title={[...e.parents.map((p) => p.name), name].join(" / ")}
                onKeyDown={(event) => key(e, event)}
                onClick={(event) =>
                  item
                    ? open(item)
                    : event.altKey
                      ? collapse((old) => disclose(nodes, old, !closed, e.id))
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
            )}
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
                onClick={() => {
                  setFocusFolder(false);
                  show(e.id);
                }}
              >
                <Ellipsis />
              </button>
            )}
          </div>
        );
      })}
      {context && (
        <CollectionMenu
          point={point}
          entry={context}
          item={requests.get(context.id)}
          name={label(context)}
          readOnly={readOnly}
          searching={searching}
          starred={stars.includes(context.id)}
          canDuplicate={!!duplicateRequest}
          close={(restore) => {
            setPoint(null);
            if (restore) focus(context.id);
          }}
          action={(id) => act(context, id)}
        />
      )}
      {chosen && !readOnly && (
        <Actions
          entry={chosen}
          focusFolder={focusFolder}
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
