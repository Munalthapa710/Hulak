import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useRef, useState } from "react";
import { Plug, Unplug, Send, Trash2 } from "lucide-react";
import { socketURL } from "../lib/advanced-auth.js";
import { expand } from "../lib/variables.js";
import "../styles/advanced-auth.css";

function dispose(socket) {
  if (!socket) return;
  socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
  if (
    socket.readyState === WebSocket.CONNECTING ||
    socket.readyState === WebSocket.OPEN
  )
    socket.close(1000);
}
export function SocketTool({ vars }) {
  const socket = useRef(null),
    output = useRef(null);
  const [url, U] = useState(""),
    [message, M] = useState(""),
    [protocols, P] = useState("");
  const [events, L] = useState([]),
    [phase, S] = useState("Disconnected"),
    [error, E] = useState("");
  const connected = phase === "Connected",
    active = phase !== "Disconnected";
  function append(type, text) {
    const entry = {
      type,
      time: new Date().toLocaleTimeString(),
      text: text.length > 8192 ? text.slice(0, 8192) + " … [truncated]" : text,
    };
    L((prev) => [...prev.slice(-99), entry]);
  }
  function disconnect(event) {
    event.preventDefault();
    dispose(socket.current);
    socket.current = null;
    S("Disconnected");
    append("System", "Disconnected.");
  }
  useEffect(() => () => dispose(socket.current), []);
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [events]);
  async function connect(event) {
    event.preventDefault();
    E("");
    if (socket.current) return;
    let endpoint;
    try {
      endpoint = socketURL(url, vars);
    } catch (err) {
      E(err.message);
      return;
    }
    if (
      url.includes("{{") &&
      !await confirmDialog("Connect using variable values at " + endpoint.origin + "?")
    )
      return;
    try {
      const ws = new WebSocket(
        endpoint.href,
        protocols
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
      socket.current = ws;
      S("Connecting");
      ws.onopen = () => {
        S("Connected");
        append(
          "System",
          "Connected to " +
            endpoint.origin +
            (ws.protocol ? " · " + ws.protocol : ""),
        );
      };
      ws.onmessage = (e) =>
        append(
          "Received",
          typeof e.data === "string"
            ? e.data
            : "Binary frame · " + e.data.size + " bytes",
        );
      ws.onerror = () =>
        E("Connection failed. Check the endpoint, origin policy and TLS.");
      ws.onclose = (e) => {
        dispose(ws);
        socket.current = null;
        S("Disconnected");
        append("System", "Closed · " + e.code);
      };
    } catch {
      E("Could not open this URL. Check the protocol and subprotocols.");
    }
  }
  async function send() {
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    E("");
    try {
      const body = expand(message, vars || {});
      if (new TextEncoder().encode(body).length + ws.bufferedAmount > 1048576)
        throw Error("Message queue limited to 1 MB.");
      if (
        message.includes("{{") &&
        !await confirmDialog("Send expanded variables to " + new URL(ws.url).origin + "?")
      )
        return;
      ws.send(body);
      append("Sent", message);
    } catch (err) {
      E(err.message);
    }
  }
  return (
    <div className="relay-protocol">
      <form
        className="relay-protocol-fields"
        onSubmit={connect}
        autoComplete="off"
      >
        <label>
          WebSocket URL
          <input
            disabled={active}
            required
            placeholder="wss://example.com/socket"
            value={url}
            onChange={(e) => U(e.target.value)}
          />
        </label>
        <label>
          Subprotocols (optional)
          <input
            disabled={active}
            value={protocols}
            onChange={(e) => P(e.target.value)}
            placeholder="chat, events"
          />
        </label>
        {active ? (
          <button type="button" className="outline" onClick={disconnect}>
            <Unplug />
            Disconnect
          </button>
        ) : (
          <button className="primary" type="submit">
            <Plug />
            Connect
          </button>
        )}
      </form>
      <p>
        Browser connections may send cookies to the target. Custom headers are
        unavailable. Use trusted endpoints only.
      </p>
      <div className="row">
        <strong aria-live="polite">{phase}</strong>
        <span className="grow" />
        <button type="button" onClick={() => L([])} disabled={!events.length}>
          <Trash2 />
          Clear log
        </button>
      </div>
      <div
        className="relay-events"
        ref={output}
        role="log"
        aria-label="Messages"
      >
        {events.length === 0 && (
          <p>Messages will appear here. Only the latest 100 events are kept.</p>
        )}
        {events.map((event, i) => (
          <div key={i}>
            <small>
              {event.time} · {event.type}
            </small>
            <code>{event.text}</code>
          </div>
        ))}
      </div>
      <label>
        Message
        <textarea
          placeholder="Enter text or JSON, with optional {{variables}}"
          spellCheck={false}
          value={message}
          onChange={(e) => M(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && message) {
              e.preventDefault();
              send();
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="primary"
        disabled={!connected || !message}
        onClick={send}
      >
        <Send />
        Send message
      </button>
    </div>
  );
}
