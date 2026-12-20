import { promptDialog } from "./dialogs.js";
import React from "react";
import { timeouts } from "./request-fields.js";
export function Options({
  settings,
  custom,
  override,
  view,
  update,
  result,
  examples,
  setExamples,
  preview,
  history,
}) {
  return (
    <>
      <label className="row">
        <input
          type="checkbox"
          checked={custom}
          disabled={view}
          onChange={(e) => override(e.target.checked ? settings : undefined)}
        />
        Use request-specific settings
      </label>
      <p>
        {custom
          ? "Save the workspace to keep these options with this request."
          : "These session defaults apply to requests without overrides."}
      </p>
      <div className="row varOptions">
        <label>
          Timeout{" "}
          <select
            disabled={view && custom}
            value={settings.timeout}
            onChange={(e) =>
              update({ ...settings, timeout: Number(e.target.value) })
            }
          >
            {timeouts.map((n) => (
              <option value={n} key={n}>
                {n} seconds
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            disabled={view && custom}
            checked={settings.redirect}
            onChange={(e) =>
              update({ ...settings, redirect: e.target.checked })
            }
          />{" "}
          Follow redirects
        </label>
      </div>
      <strong>Local response examples</strong>
      <p>
        Replay a response to run the current checks without contacting the API.
        Examples stay in this session.
      </p>
      <button
        className="outline"
        disabled={!result || !!result.error || result.mock}
        onClick={async () => {
          const name = await promptDialog("Example name", result.status);
          if (name?.trim())
            setExamples([...examples, { ...result, name: name.trim() }]);
        }}
      >
        Save current response
      </button>
      {examples.map((ex, i) => (
        <div key={i} className="row">
          <strong>{ex.name}</strong>
          <span className="grow" />
          <button onClick={() => preview(ex)}>Replay</button>
          <button
            onClick={() => setExamples(examples.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </div>
      ))}
      <strong>Request log</strong>
      <div className="runList">
        {history.length ? (
          history.map((h, j) => (
            <label key={j}>
              <em className={h.method}>{h.method}</em>
              {h.name}
              <small>
                {h.status} · {h.time} ms
              </small>
            </label>
          ))
        ) : (
          <p>No requests sent yet.</p>
        )}
      </div>
    </>
  );
}
