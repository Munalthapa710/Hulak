import React, { useEffect, useRef, useState } from "react";
import { Send, Square } from "lucide-react";
import { sendUnary } from "./grpc-web.js";

export function GrpcTool() {
  const [format, F] = useState("proto"),
    [payload, P] = useState({ proto: "", json: "{}" });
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
    E("");
    R(null);
    try {
      const data = await sendUnary(
        {
          endpoint: fields.get("endpoint"),
          metadata: fields.get("metadata"),
          format,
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
        B(false);
      }
    }
  }
  return (
    <form className="identity" onSubmit={submit} autoComplete="off">
      <p>
        Unary requests to a gRPC-Web server. Native gRPC, compression and
        streaming are unavailable. The server must allow browser CORS.
      </p>
      <label>
        Method URL
        <input
          className="outline"
          required
          disabled={busy}
          type="url"
          name="endpoint"
          placeholder="https://api.example.com/package.Service/Method"
        />
      </label>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <label>
          Message format
          <select
            disabled={busy}
            value={format}
            onChange={(e) => F(e.target.value)}
          >
            <option value="proto">Protobuf · Base64</option>
            <option value="json">JSON</option>
          </select>
        </label>
        <label>
          Wire format
          <select disabled={busy} name="wire">
            <option value="binary">Binary</option>
            <option value="text">Base64 text</option>
          </select>
        </label>
      </div>
      <label>
        {format === "proto"
          ? "Protobuf message · Base64 without frame header"
          : "JSON message"}
        <textarea
          spellCheck={false}
          disabled={busy}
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
        <button className="primary" type="submit">
          <Send />
          Invoke method
        </button>
      )}
      {error && <p role="alert">{error}</p>}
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
          {result.hasPayload && (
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
