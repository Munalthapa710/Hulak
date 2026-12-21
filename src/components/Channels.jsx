import React, { useState, useRef, useEffect } from "react";
import { channel, mqttTopic } from "../lib/channels.js";
export function Channels({ kind }) {
  const [phase, P] = useState("Disconnected"),
    [error, E] = useState(""),
    [lines, L] = useState([]),
    [topic, T] = useState(""),
    [message, M] = useState("");
  const handle = useRef(null),
    sender = useRef(null);
  useEffect(() => () => handle.current?.abort(), []);
  function stop() {
    handle.current?.abort();
    handle.current = null;
    sender.current = null;
    P("Disconnected");
  }
  function log(name, value, id) {
    L((prev) =>
      [
        {
          time: new Date().toLocaleTimeString(),
          name: String(name).slice(0, 256),
          id: id?.slice(0, 120),
          value: String(value).slice(0, 16000),
        },
        ...prev,
      ].slice(0, 100),
    );
  }
  async function start(e) {
    e.preventDefault();
    E("");
    L([]);
    const info = Object.fromEntries(new FormData(e.currentTarget));
    const c = new AbortController();
    handle.current = c;
    P("Connecting");
    function fail(msg) {
      if (!c.signal.aborted) {
        stop();
        E(msg);
      }
    }
    try {
      if (kind === "MQTT") {
        mqttTopic(info.filter);
        info.qos = Number(info.qos);
      }
      const send = await channel(
        kind,
        info.url,
        info,
        c.signal,
        (...args) => {
          if (!c.signal.aborted) log(...args);
        },
        () => {
          if (!c.signal.aborted) P("Connected");
        },
        fail,
      );
      if (!c.signal.aborted) sender.current = send;
    } catch (e) {
      fail(e.message);
    }
  }
  const active = phase !== "Disconnected";
  return (
    <div className="relayPanel">
      <p>
        {kind === "MQTT"
          ? "MQTT 3.1.1 over WebSocket. Subscribe to a topic filter and publish UTF-8 messages."
          : kind === "SSE"
            ? "Read named server-sent events over HTTP. The target must allow browser CORS."
            : "Socket.IO v4 over WebSocket. The URL can include a namespace. JSON messages are sent as objects."}{" "}
        Connections end when this dialog closes.
      </p>
      <form onSubmit={start}>
        <label>
          Endpoint
          <input
            required
            disabled={active}
            name="url"
            type="url"
            placeholder={
              kind === "MQTT"
                ? "wss://example.com/mqtt"
                : "https://example.com/" + (kind === "SSE" ? "events" : "")
            }
          />
        </label>
        {kind === "Socket.IO" && (
          <label>
            Transport path
            <input disabled={active} name="path" defaultValue="/socket.io" />
          </label>
        )}
        {kind === "MQTT" && (
          <>
            <label>
              Subscription filter
              <input
                name="filter"
                disabled={active}
                placeholder="sensors/+"
                required
              />
            </label>
            <div className="relayFields">
              <label>
                QoS
                <select name="qos" disabled={active}>
                  <option>0</option>
                  <option>1</option>
                  <option>2</option>
                </select>
              </label>
              <label>
                Username
                <input name="username" disabled={active} autoComplete="off" />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete="off"
                  name="password"
                  disabled={active}
                />
              </label>
            </div>
          </>
        )}
        <div className="row">
          {active ? (
            <button key="stop" type="button" onClick={stop} className="outline">
              Disconnect
            </button>
          ) : (
            <button key="connect" className="primary">
              Connect
            </button>
          )}
          <span>{phase}</span>
          <span className="grow" />
          <button type="button" onClick={() => L([])}>
            Clear
          </button>
        </div>
      </form>
      {kind !== "SSE" && phase === "Connected" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              E("");
              sender.current(topic, message);
              log("Sent · " + topic, message);
              M("");
            } catch (e) {
              E(e.message);
            }
          }}
        >
          <label>
            {kind === "MQTT" ? "Publish topic" : "Event name"}
            <input required value={topic} onChange={(e) => T(e.target.value)} />
          </label>
          <label>
            Message
            <input
              required
              value={message}
              onChange={(e) => M(e.target.value)}
              maxLength={65536}
            />
          </label>
          <button className="primary">
            {kind === "MQTT" ? "Publish" : "Emit"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="channelLog">
        {lines.map((row, i) => (
          <div key={i}>
            <strong>
              {row.name}{" "}
              <small>
                {row.id} · {row.time}
              </small>
            </strong>
            <code>{row.value}</code>
          </div>
        ))}
      </div>
    </div>
  );
}
