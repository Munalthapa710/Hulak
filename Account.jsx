import React, { useState, useEffect } from "react";
import { UserRound, Mail, ArrowRight, Users } from "lucide-react";
const [, id, secret] = location.hash.split("/");
const inviting = location.hash.startsWith("#invite/");
export async function request(path, body) {
  const result = await fetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await result.json();
  if (!result.ok) throw Error(data.error || "Unable to connect.");
  return data;
}
export function Account({ user, dialog = false }) {
  const [mode, set] = useState("login"),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const register = mode === "register";
  async function submit(e) {
    e.preventDefault();
    B(true);
    E("");
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      if (body.action === "accept") {
        await request("/api/team?action=accept&id=" + id, { secret });
        location.replace("/#team/" + id);
        return;
      }
      await request("/api/auth", { ...body, action: user ? "logout" : mode });
      if (user && !inviting) location.assign("/");
      else location.reload();
    } catch (e) {
      E(e.message);
      B(false);
    }
  }
  return (
    <div className="identity">
      {inviting && (
        <>
          <h2>Join a team</h2>
          <p>Use the email address that received this invitation.</p>
        </>
      )}
      {user ? (
        <>
          <strong>
            <UserRound />
            {user.email}
          </strong>
          {inviting && (
            <form onSubmit={submit}>
              <input type="hidden" name="action" value="accept" />
              <button className="primary" disabled={busy}>
                Accept invitation
              </button>
            </form>
          )}
          {!inviting && (
            <>
              <a href="/">Personal workspace</a>
              {Object.entries(user.teams).map(([key, name]) => (
                <a key={key} href={"/#team/" + key}>
                  <Users />
                  {name}
                </a>
              ))}
            </>
          )}
          <form onSubmit={submit}>
            <button className="outline" disabled={busy}>
              Log out
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="switch">
            {["login", "register"].map((m) => (
              <button
                key={m}
                className={mode === m ? "on" : ""}
                onClick={() => {
                  set(m);
                  E("");
                }}
              >
                {m === "login" ? "Log in" : "Register"}
              </button>
            ))}
          </div>
          <form onSubmit={submit}>
            <label>
              Email
              <input
                className="outline"
                type="email"
                required
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                className="outline"
                type="password"
                required
                name="password"
                minLength={10}
                maxLength={256}
                placeholder="At least 10 characters"
                autoComplete={register ? "new-password" : "current-password"}
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Please wait…" : register ? "Create account" : "Log in"}{" "}
              <ArrowRight />
            </button>
          </form>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!dialog && <a href="/">Back to workspace</a>}
    </div>
  );
}
export function Invite() {
  const [status, S] = useState(""),
    [busy, B] = useState(false);
  return (
    <form
      className="identity"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        B(true);
        S("");
        try {
          await request(
            "/api/team?action=invite&id=" + id,
            Object.fromEntries(new FormData(form)),
          );
          form.reset();
          S("Invitation sent. The link expires in 48 hours.");
        } catch (e) {
          S(e.message);
        } finally {
          B(false);
        }
      }}
    >
      <strong>
        <Mail />
        Invite by email
      </strong>
      <label>
        Team member email
        <input
          name="email"
          className="outline"
          type="email"
          required
          placeholder="name@example.com"
        />
      </label>
      <label>
        Access
        <select name="role" defaultValue="viewer">
          <option value="viewer">Viewer · run requests</option>
          <option value="editor">Editor · run and save requests</option>
        </select>
      </label>
      <button disabled={busy} className="primary">
        {busy ? "Sending…" : "Send invitation"}
      </button>
      {status && <p aria-live="polite">{status}</p>}
    </form>
  );
}
export function Session({ App }) {
  const [user, U] = useState(undefined);
  useEffect(() => {
    request("/api/auth")
      .then((d) => U(d.user))
      .catch(() => U(null));
  }, []);
  if (user === undefined) return <center>Opening Relay…</center>;
  if (inviting || (location.hash.startsWith("#team/") && !secret && !user))
    return (
      <div className="overlay">
        <div className="dialog">
          <strong>Relay</strong>
          <Account user={user} />
        </div>
      </div>
    );
  return <App user={user} />;
}
