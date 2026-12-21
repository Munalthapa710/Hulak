import React, { useState, useEffect, useRef } from "react";
import { manageAgent } from "../lib/desktop.js";
export function AgentSession({ agent, connect }) {
  const [target, setTarget] = useState(agent?.targets[0] || "");
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const op = useRef(0);
  async function act(action, fields) {
    const current = ++op.current;
    setBusy(true);
    setError("");
    try {
      const result = await manageAgent(agent, target, action, fields);
      if (current === op.current) setData(result);
      return true;
    } catch (e) {
      if (current === op.current) setError(e.message);
    } finally {
      if (current === op.current) setBusy(false);
    }
  }
  useEffect(() => {
    setData(null);
    if (agent?.session) act("list");
    return () => {
      op.current++;
    };
  }, [agent, target]);
  if (!agent?.session)
    return (
      <div className="relayPanel">
        <b>Manage cookies</b>
        <small>
          Pair the latest Desktop Agent to capture and send API cookies. Browser
          cookies stay separate.
        </small>
        {connect && (
          <button className="outline" onClick={connect}>
            Pair Desktop Agent
          </button>
        )}
      </div>
    );
  async function cert(e) {
    e.preventDefault();
    const form = e.currentTarget,
      values = new FormData(form);
    const fields = { passphrase: values.get("passphrase") };
    try {
      for (const k of ["key", "ca", "cert"]) {
        const file = values.get(k);
        if (file.size >= 128000) throw Error("Use PEM files under 128 KB.");
        fields[k] = await file.text();
      }
      if (await act("cert", fields)) form.reset();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <div className="relayPanel">
      <strong>Cookies &amp; certificates</strong>
      <label>
        API origin
        <select
          disabled={busy}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          {agent.targets.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <small>
        Only this pairing and exact origin. Secrets stay in local agent memory
        until the agent stops or the session expires after one hour of
        inactivity.
      </small>
      {error && <p role="alert">{error}</p>}
      {data && (
        <fieldset
          disabled={busy}
          key={target}
          style={{ border: 0, padding: 0, minWidth: 0 }}
        >
          <label>
            <input
              type="checkbox"
              checked={data.active}
              onChange={(e) => act("enable", { enabled: e.target.checked })}
            />{" "}
            Capture and send cookies
          </label>
          {data.cookies.map((c) => (
            <div className="row" key={c.name + " " + c.path}>
              <code style={{ overflowWrap: "anywhere" }}>
                {c.name} · {c.path} {c.secure ? "· Secure" : ""}{" "}
                {c.httpOnly ? "· HttpOnly" : ""} ·{" "}
                {c.expires ? new Date(c.expires).toLocaleString() : "Session"}
              </code>
              <button
                className="outline"
                onClick={() => act("remove", { name: c.name, path: c.path })}
              >
                Delete
              </button>
            </div>
          ))}
          {!data.cookies.length && <p>No cookies for this origin</p>}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (await act("set", { line: new FormData(form).get("line") }))
                form.reset();
            }}
          >
            <label>
              Add or replace cookie
              <input
                name="line"
                autoComplete="off"
                type="password"
                maxLength={4096}
                required
                placeholder="name=value; Path=/"
              />
            </label>
            <button type="submit" className="outline">
              Save cookie
            </button>
          </form>
          <div className="row">
            <button onClick={() => act("list")}>Refresh</button>
            <button
              disabled={!data.cookies.length}
              onClick={() => act("clear")}
            >
              Clear cookies
            </button>
          </div>
          {target.startsWith("https:") && (
            <details>
              <summary>
                Client certificates {data.client ? " · Client active" : ""}{" "}
                {data.ca ? " · Custom CA active" : ""}
              </summary>
              <p>
                Select a PEM certificate and matching key or a private CA. This
                replaces the certificate settings for this HTTPS origin. Server
                verification stays on.
              </p>
              <form onSubmit={cert}>
                <label>
                  Client certificate
                  <input name="cert" type="file" />
                </label>
                <label>
                  Private key
                  <input name="key" type="file" />
                </label>
                <label>
                  Passphrase
                  <input
                    type="password"
                    name="passphrase"
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  CA certificate
                  <input name="ca" type="file" />
                </label>
                <button className="outline">Apply certificates</button>
              </form>
              {(data.ca || data.client) && (
                <button onClick={() => act("uncert")}>
                  Remove certificates
                </button>
              )}
            </details>
          )}
        </fieldset>
      )}
    </div>
  );
}
