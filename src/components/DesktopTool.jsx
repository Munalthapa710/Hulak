import React, { useEffect, useRef, useState } from "react";
import { Download, Monitor, Unplug } from "lucide-react";
import { pairAgent } from "../lib/desktop.js";
import { AgentSession } from "./AgentSession.jsx";
import "../styles/desktop.css";
export function DesktopTool({ agent, setAgent }) {
  const [code, setCode] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const request = useRef();
  useEffect(() => () => request.current?.abort(), []);
  async function connect(e) {
    e.preventDefault();
    B(true);
    E("");
    const controller = new AbortController();
    request.current = controller;
    const t = setTimeout(() => controller.abort(), 10000);
    try {
      const next = await pairAgent(code, controller.signal);
      setCode("");
      setAgent(next);
    } catch (e) {
      E(
        controller.signal.aborted
          ? "Pairing timed out. Check that the agent is running."
          : e.message,
      );
    } finally {
      clearTimeout(t);
      B(false);
    }
  }
  return (
    <div className="desktop-agent">
      <strong>
        <Monitor />
        {agent ? "Desktop agent connected" : "Send requests from this computer"}
      </strong>
      {agent ? (
        <>
          <p>
            Only these API origins are allowed. A redirect returns its status
            without following it.
          </p>
          <ul>
            {agent.targets.map((t) => (
              <li key={t}>
                <code>{t}</code>
              </li>
            ))}
          </ul>
          <AgentSession agent={agent} />
          <p>
            Disconnect or reload this tab to switch back to browser requests.
            Press Ctrl+C in the terminal to stop the agent and invalidate the
            pairing code.
          </p>
          <button className="outline" onClick={() => setAgent(null)}>
            <Unplug />
            Disconnect agent
          </button>
        </>
      ) : (
        <>
          <p>
            Use the local agent for native gRPC over HTTP/2 or APIs that block
            browser requests. It runs on your computer, including when you use a
            shared workspace.
          </p>
          <a href="/relay-agent.mjs" download="relay-agent.mjs">
            <Download />
            Download Hulak Agent for Node.js 24+
          </a>
          <p>
            In the download folder, run this command with your own API origin.
            Add other trusted origins separated by spaces. Omit paths and
            credentials.
          </p>
          <pre>node relay-agent.mjs http://localhost:5000</pre>
          <small>
            For local gRPC, allow the exact server origin, for example
            http://localhost:50051. Remote gRPC requires HTTPS.
          </small>
          <p>
            Leave the terminal open. If prompted, allow local network access for
            Hulak. Only pair on a trusted computer. Review each request before
            sending.
          </p>
          <form onSubmit={connect}>
            <label>
              Pairing code
              <input
                required
                type="password"
                autoComplete="off"
                spellCheck={false}
                className="outline"
                placeholder="Paste the terminal code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button className="primary" disabled={busy || !code.trim()}>
              {busy ? "Connecting…" : "Connect agent"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <small>
        Session only · 2 MB upload and preview · 25 MB downloads with the latest
        agent · No automatic redirects
      </small>
    </div>
  );
}
