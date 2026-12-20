import React, { useRef, useState } from "react";
import { Copy, FolderInput } from "lucide-react";

export function ResponseHeaders({ text, query, copy }) {
  const rows = text
    .split("\n")
    .filter(
      (line) => !query || line.toLowerCase().includes(query.toLowerCase()),
    );
  return (
    <div className="headerResults">
      <table aria-label="Response headers">
        <thead>
          <tr>
            <th>Header</th>
            <th>Value</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((line) => {
            const split = line.indexOf(":");
            const key = line.slice(0, split),
              value = line.slice(split + 1).trimStart();
            return (
              <tr key={key}>
                <th scope="row">{key}</th>
                <td>{value}</td>
                <td>
                  <button
                    aria-label={"Copy header " + key}
                    onClick={() => copy(value)}
                  >
                    <Copy />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <p>No headers match this filter.</p>}
    </div>
  );
}

export function PaneDivider({ height, resize }) {
  const drag = useRef();
  const set = (n) =>
    resize(Math.max(100, Math.min(Math.max(240, window.innerHeight - 310), n)));
  return (
    <div
      role="separator"
      aria-label="Resize request editor"
      aria-orientation="horizontal"
      aria-valuemin={100}
      aria-valuemax={Math.max(240, window.innerHeight - 310)}
      aria-valuenow={
        height ??
        Math.round(Math.min(310, Math.max(208, window.innerHeight * 0.26)))
      }
      tabIndex={0}
      className="paneDivider"
      title="Drag to resize or double-click to reset"
      onDoubleClick={() => resize(null)}
      onKeyDown={(e) => {
        if (e.key === "Enter") resize(null);
        if (["ArrowUp", "ArrowDown"].includes(e.key)) {
          e.preventDefault();
          set(
            e.currentTarget.previousElementSibling.offsetHeight +
              (e.key === "ArrowUp" ? -24 : 24),
          );
        }
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current =
          e.clientY - e.currentTarget.previousElementSibling.offsetHeight;
      }}
      onPointerMove={(e) => {
        if (
          e.currentTarget.hasPointerCapture(e.pointerId) &&
          drag.current != null
        )
          set(e.clientY - drag.current);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    />
  );
}

export function RequestLocation({
  r,
  groups,
  submit,
  folders,
  currentId,
  saveAs = false,
}) {
  const [name, setName] = useState(saveAs ? r.name + " copy" : r.name);
  const [group, setGroup] = useState(r.group);
  const [destination, setDestination] = useState(currentId);
  const invalid = !name.trim() || !group.trim();
  return (
    <>
      <label>
        Request name
        <input
          className="outline"
          aria-label="Destination request name"
          autoFocus={saveAs}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Existing or new collection
        <input
          className="outline"
          autoFocus={!saveAs}
          list="destinations"
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setDestination("");
          }}
        />
      </label>
      <datalist id="destinations">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <label>
        Destination folder
        <select
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
        >
          <option value="">Collection root</option>
          {folders
            .filter((e) => e.parents[0].name === group.trim())
            .map((e) => (
              <option value={e.id} key={e.id}>
                {[...e.parents.slice(1), e.node].map((p) => p.name).join(" / ")}
              </option>
            ))}
        </select>
      </label>
      <p>
        The destination determines collection variables and inherited
        authorization. Copies start without local files or session
        authorization.{" "}
        {saveAs
          ? "Saving the copy also saves pending workspace changes."
          : "Save the workspace to keep changes."}
      </p>
      <div className="row">
        <button
          className={saveAs ? "primary" : "outline"}
          disabled={invalid}
          onClick={() => submit(name.trim(), group.trim(), true, destination)}
        >
          <Copy /> {saveAs ? "Save as" : "Create copy"}
        </button>
        {!saveAs && (
          <button
            className="primary"
            disabled={
              invalid ||
              (group.trim() === r.group &&
                name.trim() === r.name &&
                destination === currentId)
            }
            onClick={() =>
              submit(name.trim(), group.trim(), false, destination)
            }
          >
            <FolderInput /> Move or rename
          </button>
        )}
      </div>
    </>
  );
}
