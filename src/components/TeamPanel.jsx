import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useState } from "react";
import { request } from "./Account.jsx";
import "../styles/team-panel.css";
const display = (t) => new Date(t).toLocaleString();
export function compare(before, after) {
  const old = new Map(before.map((i) => [i.id, i]));
  const changes = [];
  for (const current of after) {
    const prior = old.get(current.id);
    if (!prior) changes.push("Added · " + current.name);
    else {
      const fields = [
        ...new Set([...Object.keys(current), ...Object.keys(prior)]),
      ].filter((k) => JSON.stringify(current[k]) !== JSON.stringify(prior[k]));
      if (fields.length)
        changes.push(
          "Edited · " + current.name + " (" + fields.join(", ") + ")",
        );
    }
    old.delete(current.id);
  }
  for (const i of old.values()) changes.push("Removed · " + i.name);
  return changes;
}
export function TeamPanel({
  social,
  setSocial,
  id,
  user,
  role,
  r,
  items,
  version,
  dirty,
  initial = "Comments",
  variables,
}) {
  const [section, S] = useState(initial),
    [message, M] = useState(""),
    [reply, P] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [entry, V] = useState(null),
    [people, U] = useState([]);
  const owner = role === "owner",
    edit = role !== "viewer";
  const path = (action) => "/api/team?id=" + id + "&action=" + action;
  const members = JSON.stringify(social?.people);
  useEffect(() => {
    if (owner && section === "Members")
      request(path("members"))
        .then((d) => U(d.people))
        .catch((e) => E(e.message));
  }, [members, section, owner]);
  if (!social)
    return (
      <p>Open an account-based team workspace to see collaboration tools.</p>
    );
  async function act(action, body) {
    B(true);
    E("");
    try {
      const data = await request(path(action), body);
      if (data.social) setSocial(data.social);
      if (action === "comment") {
        M("");
        P(null);
      }
      if (data.entry) V(data.entry);
      if (action === "restore") location.reload();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const comments = social.comments.filter((c) => c.requestId === r.id);
  function renderComment(c) {
    return (
      <div key={c.id} className={c.replyTo ? "threadReply" : ""}>
        <strong>
          {c.by} <small>{display(c.at)}</small>
        </strong>
        <p>{c.text}</p>
        <div className="row">
          {!c.replyTo && !c.resolved && (
            <button onClick={() => P(c)}>Reply</button>
          )}
          {!c.replyTo && (edit || user.email === c.by) && (
            <button
              disabled={busy}
              onClick={() => act("resolve", { commentId: c.id })}
            >
              {c.resolved ? "Reopen" : "Resolve"}
            </button>
          )}
          {(owner || user.email === c.by) && (
            <button
              disabled={busy}
              onClick={async () => {
                if (await confirmDialog("Delete this comment and its replies?"))
                  act("delete-comment", { commentId: c.id });
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="teamPanel">
      <div className="switch">
        {[
          "Comments",
          "Versions",
          "Activity",
          ...(owner ? ["Members"] : []),
        ].map((k) => (
          <button
            key={k}
            className={section === k ? "on" : ""}
            onClick={() => {
              S(k);
              E("");
            }}
          >
            {k}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {section === "Comments" ? (
        <>
          <strong>
            {r.name} · {comments.length} comments
          </strong>
          {reply && (
            <button onClick={() => P(null)}>
              Replying to {reply.by} · Cancel
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act("comment", {
                requestId: r.id,
                text: message,
                replyTo: reply?.id,
              });
            }}
          >
            <textarea
              aria-label="Team comment"
              placeholder="Discuss this request. Keep credentials private."
              maxLength={1500}
              required
              value={message}
              onChange={(e) => M(e.target.value)}
            />
            <button className="primary" disabled={busy || !message.trim()}>
              {reply ? "Post reply" : "Post comment"}
            </button>
          </form>
          {comments
            .filter((c) => !c.replyTo)
            .reverse()
            .map((c) => (
              <section key={c.id}>
                {c.resolved && <small>Resolved</small>}
                {renderComment(c)}
                {comments
                  .filter((child) => child.replyTo === c.id)
                  .map(renderComment)}
              </section>
            ))}
        </>
      ) : section === "Versions" ? (
        <>
          <p>
            Compare a previous save with the open workspace. Restore replaces
            all shared requests and team variables. Access and comments stay
            unchanged.
          </p>
          {entry && (
            <section>
              <strong>Changes since {display(entry.at)}</strong>
              {compare(entry.doc.items, items).map((v, i) => (
                <p key={i}>{v}</p>
              ))}
              <p>
                {JSON.stringify(entry.doc.variables ?? []) !==
                JSON.stringify(
                  variables.map(({ scope, target, key, value, enabled }) => ({
                    scope,
                    target,
                    key,
                    value,
                    enabled,
                  })),
                )
                  ? "Team variables differ"
                  : "Team variables unchanged"}
              </p>
              {edit && (
                <button
                  className="outline"
                  disabled={dirty || busy}
                  onClick={async () => {
                    if (await confirmDialog("Restore this version for everyone?"))
                      act("restore", { revision: entry.id, version });
                  }}
                >
                  Restore version
                </button>
              )}
              {dirty && <small>Save your draft first.</small>}
            </section>
          )}
          {!social.history.length && <p>No earlier versions yet.</p>}
          {social.history.map((v) => (
            <section key={v.id}>
              <strong>
                {display(v.at)} · {v.count} requests
              </strong>
              <p>{v.actor}</p>
              <button
                disabled={busy}
                onClick={() => act("revision&revision=" + v.id)}
              >
                Compare
              </button>
            </section>
          ))}
        </>
      ) : section === "Activity" ? (
        social.log.map((event, i) => (
          <section key={i}>
            <strong>{event.action}</strong>
            <p>
              {event.actor} · {display(event.at)}
            </p>
          </section>
        ))
      ) : (
        <>
          <strong>Workspace access</strong>
          {people.map((m) => (
            <section key={m.account} className="row">
              <span>{m.email}</span>
              <span className="grow" />
              {m.role === "owner" ? (
                <b>Owner</b>
              ) : (
                <>
                  <select
                    aria-label={"Access for " + m.email}
                    disabled={busy}
                    value={m.role}
                    onChange={(e) =>
                      act("access", {
                        account: m.account,
                        access: e.target.value,
                      })
                    }
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirmDialog("Remove " + m.email + " from this workspace?")
                      )
                        act("access", { account: m.account, access: "remove" });
                    }}
                  >
                    Remove
                  </button>
                </>
              )}
            </section>
          ))}
          <strong>Pending invitations</strong>
          {social.pending.map((i) => (
            <section key={i.id}>
              <p>
                {i.email || "Pending member"} · {i.role} · {display(i.until)}
              </p>
              <button
                disabled={busy}
                onClick={() => act("cancel-invite", { inviteId: i.id })}
              >
                Cancel invitation
              </button>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
