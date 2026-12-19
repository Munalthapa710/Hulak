import React from "react";
export function Options({
  settings,
  update,
  result,
  examples,
  setExamples,
  preview,
  history,
}) {
  return (
    <>
      <div className="row varOptions">
        <label>
          Timeout{" "}
          <select
            value={settings.timeout}
            onChange={(e) =>
              update({ ...settings, timeout: Number(e.target.value) })
            }
          >
            {[5, 10, 30, 60, 120].map((n) => (
              <option value={n} key={n}>
                {n} seconds
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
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
        onClick={() => {
          const name = prompt("Example name", result.status);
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
