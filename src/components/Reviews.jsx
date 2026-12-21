import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useRef, useState } from "react";
import { GitFork, GitPullRequest, RefreshCw } from "lucide-react";
import { request } from "./Account.jsx";
import { methods } from "../lib/core.js";
import "../styles/reviews.css";

const fields = ["name", "method", "url", "headers", "body", "expected", "note"];
function Diff({ patches }) {
  return patches.map((p) => (
    <section key={p.id}>
      <b>{p.name}</b>
      {p.fields.map((f) => (
        <div key={f.key}>
          <small>
            {f.key}
            {f.key === "url"
              ? " · Query parameters will be rebuilt from the new URL."
              : ""}
          </small>
          <pre className="removed">− {f.from || "(empty)"}</pre>
          <pre className="added">+ {f.to || "(empty)"}</pre>
        </div>
      ))}
    </section>
  ));
}
export function Reviews({ id, role, user, items, version, dirty, social }) {
  const [list, setList] = useState([]),
    [group, G] = useState(items[0]?.group || ""),
    [fork, F] = useState(null),
    [pick, P] = useState(""),
    [index, I] = useState(0),
    [title, T] = useState(""),
    [message, M] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const counter = useRef(0);
  const path = "/api/team?action=reviews&id=" + id;
  const editor = role === "owner" || role === "editor",
    active = list.find((r) => r.id === pick),
    editing = fork?.draft[index];
  const groups = [...new Set(items.map((i) => i.group))];
  const changes = fork
    ? fork.draft
        .map((item, n) => ({
          id: item.id,
          name: fork.original[n].name,
          fields: fields
            .filter((k) => item[k] !== fork.original[n][k])
            .map((key) => ({
              key,
              from: fork.original[n][key],
              to: item[key],
            })),
        }))
        .filter((p) => p.fields.length)
    : [];
  async function refresh() {
    const n = ++counter.current;
    try {
      const data = await request(path);
      if (n === counter.current) setList(data.reviews);
    } catch (e) {
      if (n === counter.current) E(e.message);
    }
  }
  useEffect(() => {
    refresh();
    return () => {
      counter.current++;
    };
  }, [path, version, social]);
  function start() {
    const original = items.filter((r) => r.group === group);
    if (!original.length) return;
    F({ version, original, draft: original });
    I(0);
    P("");
    T("");
    E("");
  }
  function change(key, value) {
    F({
      ...fork,
      draft: fork.draft.map((r, n) =>
        n === index ? { ...r, [key]: value } : r,
      ),
    });
  }
  async function act(op) {
    if (
      op === "merge" &&
      !await confirmDialog("Merge these changes into the shared workspace?")
    )
      return;
    if (op === "close" && !await confirmDialog("Close this pull request without merging?"))
      return;
    E("");
    B(true);
    try {
      const payload =
        op === "open"
          ? {
              op,
              version: fork.version,
              title,
              changes: changes.map((p) => ({
                id: p.id,
                values: Object.fromEntries(p.fields.map((f) => [f.key, f.to])),
              })),
            }
          : { op, reviewId: pick, version, message };
      const data = await request(path, payload);
      counter.current++;
      setList(data.reviews);
      M("");
      if (op === "open") {
        F(null);
        P(data.reviews[0].id);
      }
      if (op === "merge") location.reload();
    } catch (e) {
      E(e.message);
      refresh();
    } finally {
      B(false);
    }
  }
  return (
    <div className="reviews">
      {error && <p role="alert">{error}</p>}
      {dirty && <p>Save edited requests before starting a fork or merging.</p>}
      {fork ? (
        <>
          <b>
            <GitFork />
            {fork.original[0].group} · Local fork
          </b>
          <p>
            Closing this dialog discards unsubmitted edits. Pull requests and
            their previous values are visible to all members. Keep credentials
            in Vault.
          </p>
          <label>
            Pull request title
            <input
              className="outline"
              maxLength={120}
              value={title}
              onChange={(e) => T(e.target.value)}
              placeholder="What does this change?"
            />
          </label>
          <label>
            Request in fork
            <select value={index} onChange={(e) => I(Number(e.target.value))}>
              {fork.draft.map((r, n) => (
                <option key={r.id} value={n}>
                  {r.method} · {r.name}
                </option>
              ))}
            </select>
          </label>
          {fields.map((k) => (
            <label key={k}>
              {k}
              {k === "method" ? (
                <select
                  value={editing.method}
                  onChange={(e) => change(k, e.target.value)}
                >
                  {methods.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              ) : ["url", "name", "expected"].includes(k) ? (
                <input
                  className="outline"
                  value={editing[k]}
                  onChange={(e) => change(k, e.target.value)}
                />
              ) : (
                <textarea
                  value={editing[k]}
                  onChange={(e) => change(k, e.target.value)}
                />
              )}
            </label>
          ))}
          <b>{changes.length} changed requests</b>
          <Diff patches={changes} />
          {version !== fork.version && (
            <p role="alert">
              Workspace updated. Copy your changes before discarding this fork
              and starting again.
            </p>
          )}
          <div className="row">
            <button
              disabled={busy}
              onClick={async () => {
                if (!changes.length || await confirmDialog("Discard fork edits?")) F(null);
              }}
            >
              Discard fork
            </button>
            <button
              className="primary"
              disabled={
                busy ||
                !editor ||
                dirty ||
                version !== fork.version ||
                !title.trim() ||
                !changes.length
              }
              onClick={() => act("open")}
            >
              Open pull request
            </button>
          </div>
        </>
      ) : active ? (
        <>
          <button
            disabled={busy}
            onClick={() => {
              P("");
              M("");
              E("");
            }}
          >
            ← All pull requests
          </button>
          <b>
            {active.title} · {active.status}
          </b>
          <small>
            {active.group} · {active.author} ·{" "}
            {new Date(active.at).toLocaleString()}
          </small>
          <Diff patches={active.patches} />
          {active.notes.map((note, n) => (
            <section key={n}>
              <small>
                {note.author} · {new Date(note.at).toLocaleString()}
              </small>
              <p>{note.message}</p>
            </section>
          ))}
          {active.status === "Open" ? (
            <>
              <textarea
                aria-label="Review comment"
                placeholder="Leave a review comment"
                maxLength={1000}
                value={message}
                onChange={(e) => M(e.target.value)}
              />
              <button
                disabled={busy || !message.trim()}
                onClick={() => act("comment")}
              >
                Add review comment
              </button>
              {!!active.conflicts.length && (
                <p role="alert">
                  Changed or removed since this fork ·{" "}
                  {active.conflicts.join(", ")}. Start a new fork to resolve.
                </p>
              )}
              {editor && (
                <div className="row">
                  <button disabled={busy} onClick={() => act("close")}>
                    Close pull request
                  </button>
                  {role === "owner" || user.email !== active.author ? (
                    <button
                      className="primary"
                      disabled={busy || dirty || !!active.conflicts.length}
                      onClick={() => act("merge")}
                    >
                      Merge changes
                    </button>
                  ) : (
                    <small>Ask another editor or the owner to merge.</small>
                  )}
                </div>
              )}
            </>
          ) : (
            <small>
              {active.status} by {active.decidedBy}
            </small>
          )}
        </>
      ) : (
        <>
          {editor && (
            <div className="row">
              <select
                aria-label="Collection to fork"
                value={group}
                onChange={(e) => G(e.target.value)}
              >
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              <button
                disabled={dirty || busy || !groups.includes(group)}
                className="primary"
                onClick={start}
              >
                <GitFork />
                Fork collection
              </button>
            </div>
          )}
          <div className="row">
            <b>Pull requests</b>
            <button
              aria-label="Refresh reviews"
              onClick={() => {
                E("");
                refresh();
              }}
            >
              <RefreshCw />
            </button>
          </div>
          {!list.length && (
            <p>
              No pull requests yet. Editors can propose changes to existing
              requests without changing the shared workspace.
            </p>
          )}
          {list.map((r) => (
            <button
              className="reviewEntry"
              key={r.id}
              onClick={() => {
                P(r.id);
                E("");
              }}
            >
              <GitPullRequest />
              <span>
                {r.title}
                <small>
                  {r.group} · {r.author}
                </small>
              </span>
              <b>{r.status}</b>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
