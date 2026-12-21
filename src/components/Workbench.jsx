import { confirmDialog } from "../lib/dialogs.js";
import { explain, suggestions } from "../lib/local-assistant.js";
import { kinds } from "../lib/assertions.js";
import React, { useEffect, useState } from "react";
import {
  LockKeyhole,
  FileJson,
  Cable,
  Rss,
  Antenna,
  Workflow,
  Activity,
  Braces,
  Cloud,
  Monitor,
  Network,
  Radio,
  ShieldCheck,
  Sparkles,
  Copy,
  GitPullRequest,
  Gauge,
  CalendarClock,
  ListTree,
  Search,
  ArrowUpRight,
} from "lucide-react";
import { request } from "./Account.jsx";
import "../styles/workbench.css";
export const tools = [
  ["Desktop Agent", Monitor, "Pair a local HTTP client"],
  ["WebSocket", Radio, "Connect and exchange messages"],
  ["OAuth 2.0", ShieldCheck, "Authorize with PKCE"],
  ["Scripts", Braces, "Run JavaScript in isolation"],
  ["Newman", Braces, "Export scripts and inspect local reports"],
  ["Flows", Network, "Chain requests and pass data"],
  ["Hosted mocks", Cloud, "Publish a sample JSON response"],
  ["API monitor", Activity, "Track uptime and latency"],
  ["Vault", LockKeyhole, "Encrypt origin-bound secrets"],
  ["Spec Studio", FileJson, "Design and check OpenAPI contracts"],
  ["SSE", Rss, "Inspect server-sent events"],
  ["Socket.IO", Cable, "Emit and listen for events"],
  ["MQTT", Antenna, "Publish and subscribe to topics"],
  ["gRPC-Web", Workflow, "Native HTTP/2 and gRPC-Web streams"],
  ["Cloud runs", Cloud, "Run load tests and schedule daily checks"],
  ["GraphQL Studio", ListTree, "Explore a schema and build operations"],
  ["Performance", Gauge, "Measure local API latency under load"],
  ["Pull requests", GitPullRequest, "Review and merge team changes"],
  ["Scheduled checks", CalendarClock, "Export a GitHub Actions health check"],
  ["AI Assistant", Sparkles, "Explain errors and plan tests"],
];
export function ToolGrid({ choose }) {
  const [query, F] = useState("");
  const visible = tools.filter(([title, , text]) =>
    (title + " " + text).toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <label className="search">
        <Search />
        <input
          aria-label="Filter tools"
          placeholder="Find a tool…"
          value={query}
          onChange={(e) => F(e.target.value)}
        />
        <small>{visible.length} tools</small>
      </label>
      {!visible.length && <p>No matching tools.</p>}
      <div className="toolGrid">
        {visible.map(([title, Icon, text]) => (
          <button key={title} onClick={() => choose(title)}>
            <Icon />
            <span>
              <b>{title}</b>
              <small>{text}</small>
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
    </>
  );
}
export function Mocks({ user, copy, login }) {
  const [records, R] = useState([]),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  async function act(body) {
    B(true);
    E("");
    try {
      const data = await request("/api/mocks", body);
      R(data.records);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (user) act();
  }, []);
  if (!user)
    return (
      <button className="primary" onClick={login}>
        Log in to manage mocks
      </button>
    );
  return (
    <div className="relayPanel">
      <p>
        Anyone with the URL can fetch this JSON for seven days. Use synthetic
        examples only. Request bodies are ignored.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          act({
            ...data,
            action: "create",
            delay: +data.delay,
            status: +data.status,
          });
        }}
      >
        <label>
          Mock name
          <input required name="name" maxLength="80" placeholder="List users" />
        </label>
        <div className="relayFields">
          <label>
            Method
            <select name="method">
              {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <input name="status" type="number" defaultValue={200} required />
          </label>
          <label>
            Delay (ms)
            <input
              name="delay"
              type="number"
              defaultValue={0}
              min={0}
              max={3000}
              required
            />
          </label>
        </div>
        <label>
          JSON response
          <textarea
            required
            name="body"
            maxLength={32000}
            defaultValue={'{\n  "ok": true\n}'}
          />
        </label>
        <button disabled={busy} className="primary">
          Publish mock
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {records.map((r) => {
        const url = location.origin + "/api/mock?id=" + r.id;
        return (
          <section key={r.id}>
            <strong>
              {r.name} · {r.method} {r.status}
            </strong>
            <code>{url}</code>
            <div className="row">
              <button onClick={() => copy(url)}>
                <Copy />
                Copy URL
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  if (await confirmDialog("Disable this public URL?"))
                    act({ action: "revoke", id: r.id });
                }}
              >
                Revoke
              </button>
              <small>Expires {new Date(r.expires).toLocaleDateString()}</small>
            </div>
          </section>
        );
      })}
    </div>
  );
}
export function Assistant({ r, result, user, login, apply, view }) {
  const [mode, choose] = useState("Local suggestions"),
    rules = suggestions(result);
  const [picked, pick] = useState(rules.map((_, i) => i));
  const [prompt, P] = useState(
      "Suggest three useful tests for this API response.",
    ),
    [answer, A] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  let format = result?.error ? "error" : result?.raw ? "text" : "empty";
  if (result?.raw)
    try {
      JSON.parse(result.raw);
      format = "json";
    } catch {}
  const meta = {
    method: r.method,
    status: parseInt(result?.status) || 0,
    time: result?.time || 0,
    format,
  };
  async function ask(e) {
    e.preventDefault();
    B(true);
    A("");
    E("");
    try {
      if (mode === "Local suggestions") {
        A(explain(prompt, meta, rules));
        return;
      }
      if (mode === "Browser AI") {
        const lm = globalThis.LanguageModel;
        if (!lm || (await lm.availability()) !== "available")
          throw Error(
            "No installed browser language model detected. Use Local suggestions, or enable the browser model first.",
          );
        const session = await lm.create();
        try {
          A(
            await session.prompt(
              "You are an HTTP API test assistant. Give concise answers based only on this request summary. " +
                JSON.stringify(meta) +
                " " +
                prompt,
            ),
          );
        } finally {
          session.destroy();
        }
        return;
      }
      const reply = await request("/api/assistant", { prompt, ...meta });
      A(reply.answer);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <div className="relayPanel">
      <strong>
        <Sparkles />
        API testing assistant
      </strong>
      <code>
        {meta.method} · {meta.status || "No status"} · {meta.time} ms · {format}
      </code>
      <label>
        Assistant mode
        <select
          value={mode}
          disabled={busy}
          onChange={(e) => {
            choose(e.target.value);
            A("");
            E("");
          }}
        >
          <option>Local suggestions</option>
          <option>Browser AI</option>
          <option>Cloud AI</option>
        </select>
      </label>
      <p>
        {mode === "Cloud AI"
          ? "Your question and the summary above go to NVIDIA Nemotron via Vercel AI Gateway. Requires account verification by the site owner. No paid fallback."
          : mode === "Browser AI"
            ? "Uses an installed browser language model. No cloud requests."
            : "An offline classifier suggests checks and troubleshooting steps. No request data leaves your browser."}
      </p>
      <form onSubmit={ask}>
        <label>
          Question
          <textarea
            required
            value={prompt}
            onChange={(e) => P(e.target.value)}
            maxLength={1400}
          />
        </label>
        {user || mode !== "Cloud AI" ? (
          <button className="primary" disabled={busy || !prompt.trim()}>
            {busy
              ? "Thinking…"
              : mode === "Local suggestions"
                ? "Analyze response"
                : "Ask AI"}
          </button>
        ) : (
          <button type="button" className="primary" onClick={login}>
            Log in to ask AI
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {answer && <div className="aiAnswer">{answer}</div>}
      {rules.length > 0 && (
        <>
          <strong>Suggested checks · generated locally</strong>
          {rules.map((rule, i) => (
            <label
              key={i}
              style={{ flexDirection: "row", alignItems: "center" }}
            >
              <input
                type="checkbox"
                style={{ width: 16 }}
                checked={picked.includes(i)}
                onChange={(e) =>
                  pick(
                    e.target.checked
                      ? [...picked, i]
                      : picked.filter((n) => n !== i),
                  )
                }
              />
              {kinds[rule.kind]} · {rule.path} {rule.value}
            </label>
          ))}
          {!view && (
            <button
              className="outline"
              disabled={!picked.length}
              onClick={() => apply(rules.filter((_, i) => picked.includes(i)))}
            >
              Add selected checks to Tests
            </button>
          )}
        </>
      )}
    </div>
  );
}
