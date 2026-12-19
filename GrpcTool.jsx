import React, { useEffect, useRef, useState } from "react";
import { Send, Square } from "lucide-react";
import { sendGrpc } from "./grpc-web.js";

export function GrpcTool({ agent }) {
  const [native, setNative] = useState(false),
    [client, setClient] = useState(false),
    [writer, setWriter] = useState(null),
    [writing, setWriting] = useState(false),
    [sent, setSent] = useState(0);
  const [format, F] = useState("proto"),
    [payload, P] = useState({ proto: "", json: "{}", schema: "{}" });
  const [methods, setMethods] = useState([]),
    [selected, select] = useState(0),
    [streaming, setStreaming] = useState(false),
    [messages, setMessages] = useState([]),
    [loading, setLoading] = useState(false),
    [endpoint, setEndpoint] = useState("");
  const codec = format === "schema" ? methods[selected] : null,
    stream = codec ? codec.streaming : streaming,
    upload = codec ? codec.clientStreaming : client;
  async function write(end) {
    if (!writer || writing) return;
    setWriting(true);
    E("");
    try {
      await writer(end ? null : payload[format]);
      if (end) setWriter(null);
      else setSent((n) => n + 1);
    } catch (err) {
      E(err.message);
    } finally {
      setWriting(false);
    }
  }
  async function load(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setLoading(true);
    E("");
    R(null);
    setMessages([]);
    setMethods([]);
    select(0);
    try {
      if (f.size > 65536) throw Error("The proto file exceeds 64 KB.");
      const { parseSchema } = await import("./grpc-schema.js");
      setMethods(parseSchema(await f.text()));
      F("schema");
      setEndpoint("");
    } catch (err) {
      E(err.message);
      F("proto");
    } finally {
      setLoading(false);
    }
  }
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [result, R] = useState(null);
  const current = useRef(null);
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );
  async function submit(e) {
    e.preventDefault();
    if (current.current) return;
    const fields = new FormData(e.currentTarget);
    const controller = new AbortController();
    current.current = controller;
    const start = performance.now();
    const timer = setTimeout(() => controller.abort("timeout"), 30000);
    B(true);
    setWriter(null);
    setSent(0);
    E("");
    R(null);
    setMessages([]);
    try {
      let target = fields.get("endpoint");
      if (codec) {
        const base = new URL(target);
        if (base.search || base.hash)
          throw Error(
            "Enter a base URL without query parameters or fragments.",
          );
        base.pathname = base.pathname.replace(/\/+$/, "") + codec.path;
        target = base.href;
      }
      const data = await sendGrpc(
        {
          endpoint: target,
          native,
          agent,
          onReady: upload
            ? (fn) => {
                if (current.current === controller) {
                  setWriter(() => fn);
                  setSent(1);
                }
              }
            : null,
          metadata: fields.get("metadata"),
          format: codec ? "proto" : format,
          codec,
          streaming: stream,
          onMessage: (body) => {
            if (current.current === controller)
              setMessages((prev) => [...prev, body]);
          },
          payload: payload[format],
          textMode: fields.get("wire") === "text",
        },
        controller.signal,
      );
      if (current.current === controller)
        R({ ...data, ms: Math.round(performance.now() - start) });
    } catch (err) {
      if (current.current === controller)
        E(
          controller.signal.aborted
            ? controller.signal.reason === "timeout"
              ? "Request timed out after 30 seconds."
              : "Request cancelled."
            : err instanceof TypeError
              ? "Request failed. Check network, CORS and server compatibility."
              : err.message,
        );
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setWriter(null);
        B(false);
      }
    }
  }
  return (
    <form className="identity" onSubmit={submit} autoComplete="off">
      <label>
        Transport
        <select
          disabled={busy}
          value={native ? "native" : "web"}
          onChange={(e) => {
            setNative(e.target.value === "native");
            setClient(false);
            E("");
          }}
        >
          <option value="web">gRPC-Web · Browser</option>
          <option value="native">Native gRPC · HTTP/2</option>
        </select>
      </label>
      <p>
        {native
          ? agent
            ? "Using the paired Desktop Agent. Only explicitly allowed origins are available."
            : "Open Tools → Desktop Agent to download and pair the latest agent."
          : "Browser CORS applies. Select native HTTP/2 for client and bidirectional streaming."}{" "}
        Streams stop at 30 seconds, 2 MB received or 250 messages. Compression
        is unsupported.
      </p>
      <label>
        Load a local .proto file
        <input
          type="file"
          accept=".proto"
          disabled={busy || loading}
          onChange={load}
        />
        <small>One proto3 file, up to 64 KB. No imports or maps.</small>
      </label>
      <label>
        {codec ? "Server base URL" : "Method URL"}
        <input
          className="outline"
          required
          disabled={busy || loading}
          value={endpoint}
          onChange={(e) => setEndpoint(e.target.value)}
          type="url"
          name="endpoint"
          placeholder={
            codec
              ? "https://api.example.com"
              : "https://api.example.com/package.Service/Method"
          }
        />
      </label>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <label>
          Message format
          <select
            disabled={busy || loading}
            value={format}
            onChange={(e) => {
              if (codec || e.target.value === "schema") setEndpoint("");
              F(e.target.value);
            }}
          >
            <option value="proto">Protobuf · Base64</option>
            <option value="json">JSON</option>
            {methods.length > 0 && (
              <option value="schema">JSON to Protobuf</option>
            )}
          </select>
        </label>
        {!native && (
          <label>
            Wire format
            <select disabled={busy} name="wire">
              <option value="binary">Binary</option>
              <option value="text">Base64 text</option>
            </select>
          </label>
        )}
        <label>
          Call type
          <select
            disabled={!!codec || busy}
            value={
              upload
                ? stream
                  ? "bidi"
                  : "client"
                : stream
                  ? "stream"
                  : "unary"
            }
            onChange={(e) => {
              setStreaming(["stream", "bidi"].includes(e.target.value));
              setClient(["client", "bidi"].includes(e.target.value));
            }}
          >
            <option value="unary">Unary</option>
            <option value="stream">Server streaming</option>
            <option disabled={!native} value="client">
              Client streaming
            </option>
            <option disabled={!native} value="bidi">
              Bidirectional streaming
            </option>
          </select>
        </label>
      </div>
      {codec && (
        <label>
          RPC method
          <select
            disabled={busy}
            value={selected}
            onChange={(e) => {
              select(Number(e.target.value));
              P({ ...payload, schema: "{}" });
            }}
          >
            {methods.map((m, i) => (
              <option key={m.path} value={i}>
                {m.path}
              </option>
            ))}
          </select>
          <small style={{ overflowWrap: "anywhere" }}>
            {codec.fields || "Empty request"}
          </small>
        </label>
      )}
      {upload && (
        <small>
          {native
            ? "Invoke sends the first message. Edit it to send another, then finish the request stream. Limit 1 MB total."
            : "This method requires native HTTP/2. Change Transport above."}
        </small>
      )}
      <label>
        {format === "proto"
          ? "Protobuf message · Base64 without frame header"
          : "JSON message"}
        <textarea
          spellCheck={false}
          disabled={busy && (!writer || writing)}
          style={{ height: 90 }}
          placeholder={
            format === "proto"
              ? "Leave blank for an empty message"
              : '{"name":"demo"}'
          }
          value={payload[format]}
          onChange={(e) => P({ ...payload, [format]: e.target.value })}
        />
      </label>
      <details>
        <summary style={{ cursor: "pointer" }}>Metadata · session only</summary>
        <textarea
          aria-label="Request metadata"
          name="metadata"
          spellCheck={false}
          disabled={busy}
          style={{ height: 72 }}
          placeholder="One header per line, such as x-request-id: demo"
        />
      </details>
      {writer && (
        <div className="row" style={{ flexWrap: "wrap" }}>
          <small>{sent} sent</small>
          <button
            type="button"
            disabled={writing || sent >= 250}
            onClick={() => write(false)}
          >
            Send message
          </button>
          <button
            className="outline"
            type="button"
            disabled={writing}
            onClick={() => write(true)}
          >
            Finish stream
          </button>
        </div>
      )}
      {busy ? (
        <button
          className="outline"
          type="button"
          onClick={(e) => {
            e.preventDefault();
            current.current?.abort();
          }}
        >
          <Square />
          Cancel
        </button>
      ) : (
        <button
          className="primary"
          type="submit"
          disabled={loading || (native ? !agent : upload)}
        >
          <Send />
          Invoke method
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {messages.length > 0 && (
        <div>
          <strong>{messages.length} messages received</strong>
          <div style={{ maxHeight: 240, overflow: "auto" }}>
            {messages.map((body, n) => (
              <details key={n}>
                <summary>Message {n + 1}</summary>
                <pre
                  style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                >
                  {body || "Empty message"}
                </pre>
              </details>
            ))}
          </div>
        </div>
      )}
      {result && (
        <div className="identity" aria-live="polite">
          <div className="row" style={{ flexWrap: "wrap" }}>
            <strong className={result.code === 0 ? "GET" : "bad"}>
              {result.code} · {result.label}
            </strong>
            <span className="grow" />
            <small>
              {result.ms} ms · {result.bytes} B
            </small>
          </div>
          {result.message && (
            <p style={{ overflowWrap: "anywhere" }}>{result.message}</p>
          )}
          {result.hasPayload && !messages.length && (
            <label>
              {result.format === "proto"
                ? "Response · Base64"
                : "Response · JSON"}
              <textarea
                readOnly
                style={{ height: 92 }}
                value={result.body}
                placeholder="Empty message"
              />
            </label>
          )}
          <details>
            <summary style={{ cursor: "pointer" }}>Response trailers</summary>
            <textarea
              aria-label="Response trailers"
              readOnly
              style={{ height: 90 }}
              value={Object.entries(result.trailers)
                .map(([k, v]) => k + ": " + v)
                .join("\n")}
            />
          </details>
        </div>
      )}
    </form>
  );
}
