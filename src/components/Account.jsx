import { confirmDialog } from "../lib/dialogs.js";
import { clearTabTokens } from "../lib/tab-tokens.js";
import React, { useState, useEffect } from "react";
import hulakLogo from "../../assets/hulak-logo.png";
import {
  UserRound,
  Mail,
  Eye,
  EyeOff,
  Users,
  Layers,
  LogOut,
  CheckCircle2,
} from "lucide-react";
import "../styles/access.css";
const [, id, secret] = location.hash.split("/");
const inviting = location.hash.startsWith("#invite/");
const recovering = location.hash.startsWith("#reset/");
if (recovering) window.history.replaceState(null, "", "/");
let ssoEnabled = false;
let googleSSO = false;
const ssoReturn = "relay-sso-return";
const outcome = new URLSearchParams(location.search).get("sso");
const signInMessages = new Map([
  [
    "failed",
    "Single sign-on failed. Check your provider, verified email and session, then try again.",
  ],
  [
    "link",
    "That email already has a Hulak account. Log in with your password, then select Link single sign-on in Account.",
  ],
  ["linked", "Single sign-on linked to your Hulak account."],
]);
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
export function Account({ user, dialog = false, initialMode = "login" }) {
  const [mode, set] = useState(recovering ? "reset" : initialMode),
    [email, setEmail] = useState(""),
    [visible, reveal] = useState(false),
    [notice, inform] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const register = mode === "register";
  const forgot = mode === "forgot",
    reset = mode === "reset";
  function switchTo(next) {
    set(next);
    if (next === "forgot" && !email.includes("@")) setEmail("");
    reveal(false);
    E("");
    inform("");
  }
  async function signIn() {
    if (
      user &&
      !(await confirmDialog(
        "Link your current account to a verified provider identity with the same email address?",
      ))
    )
      return;
    B(true);
    E("");
    try {
      const { url } = await request("/api/sso", {
        action: user ? "link" : "login",
      });
      sessionStorage.removeItem(ssoReturn);
      if (
        /^#(?:team\/[a-f0-9]{64}|invite\/[a-f0-9]{64}\/[a-f0-9]{64})$/.test(
          location.hash,
        )
      )
        sessionStorage.setItem(ssoReturn, location.hash);
      location.assign(url);
    } catch (e) {
      E(e.message);
      B(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    B(true);
    E("");
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      if (!user && forgot) {
        await request("/api/auth", { action: "forgot", email });
        inform(
          "If a Hulak password account matches this email, a reset link will arrive shortly. Check your spam folder too.",
        );
        B(false);
        return;
      }
      if (!user && reset) {
        if (body.password !== body.confirm)
          throw Error("The passwords don’t match.");
        await request("/api/auth", {
          action: "reset",
          account: id,
          secret,
          password: body.password,
        });
        switchTo("login");
        inform("Password updated. Sign in with your new password.");
        B(false);
        return;
      }
      if (body.action === "accept") {
        await request("/api/team?action=accept&id=" + id, { secret });
        location.replace("/#team/" + id);
        return;
      }
      await request("/api/auth", {
        ...body,
        remember: body.remember === "on",
        action: user ? "logout" : mode,
      });
      if (user) clearTabTokens();
      if (user && !inviting) location.assign("/");
      else location.reload();
    } catch (e) {
      E(e.message);
      B(false);
    }
  }
  return (
    <div className={user ? "identity relayProfile" : "identity relayAccess"}>
      {inviting && user && (
        <>
          <h2>Join a team</h2>
          <p>Use the email address that received this invitation.</p>
        </>
      )}
      {user ? (
        <>
          <div className="profileHeader">
            <span>{(user.name || user.email)[0].toUpperCase()}</span>
            <div>
              <strong>{user.name || user.email}</strong>
              {user.username && <small>@{user.username}</small>}
              <small>{user.name ? user.email : "Hulak account"}</small>
            </div>
          </div>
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
              <small>Workspaces</small>
              <a href="/">
                <Layers />
                Personal workspace
              </a>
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
              <LogOut />
              Log out
            </button>
          </form>
        </>
      ) : (
        <>
          <div className="accessBrand" aria-label="Hulak">
            <img className="hulakLogo" src={hulakLogo} alt="" />
          </div>
          <div className="accessHeading">
            <h2>
              {register
                ? "Create your Hulak account"
                : forgot
                  ? "Reset your password"
                  : reset
                    ? "Create a new password"
                    : inviting
                      ? "Join your Hulak team"
                      : "Sign in to Hulak"}
            </h2>
            {!forgot && !reset && !inviting && (
              <button
                className="accessLink"
                aria-label={register ? "Sign in" : "Register"}
                disabled={busy}
                onClick={() => switchTo(register ? "login" : "register")}
              >
                {register ? "Sign in" : "Create account"}
              </button>
            )}
          </div>
          {inviting && (
            <p>Use the email address that received your invitation.</p>
          )}
          {forgot && !notice && (
            <p>Enter your Hulak account email to get a one-time reset link.</p>
          )}
          {notice && (
            <p className="accessNotice" aria-live="polite">
              <CheckCircle2 />
              {notice}
            </p>
          )}
          {!(forgot && notice) && (
            <form key={mode} onSubmit={submit}>
              {!reset && (
                <label>
                  {register || forgot ? "Email" : "Email or username"}
                  <input
                    className="outline"
                    type={register || forgot ? "email" : "text"}
                    required
                    name="email"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete={register || forgot ? "email" : "username"}
                  />
                </label>
              )}
              {register && (
                <>
                  <label>
                    Full name
                    <input
                      className="outline"
                      autoComplete="name"
                      name="name"
                      maxLength={64}
                      placeholder="Optional"
                    />
                  </label>
                  <label>
                    Username
                    <input
                      className="outline"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      name="username"
                      minLength={3}
                      maxLength={32}
                      pattern="[a-zA-Z0-9_][a-zA-Z0-9_.\x2d]{2,31}"
                      title="Use 3 to 32 letters, numbers, underscores, dots or hyphens. Start with a letter, number or underscore."
                      placeholder="Optional"
                    />
                  </label>
                </>
              )}
              {!forgot && (
                <>
                  <div className="accessPassword">
                    <label htmlFor="relayPassword">
                      {reset ? "New password" : "Password"}
                    </label>
                    <div>
                      <input
                        id="relayPassword"
                        className="outline"
                        type={visible ? "text" : "password"}
                        required
                        name="password"
                        minLength={10}
                        maxLength={256}
                        placeholder={
                          register || reset ? "At least 10 characters" : ""
                        }
                        autoComplete={
                          register || reset
                            ? "new-password"
                            : "current-password"
                        }
                      />
                      <button
                        type="button"
                        className="accessEye"
                        aria-label={visible ? "Hide password" : "Show password"}
                        onClick={() => reveal(!visible)}
                      >
                        {visible ? <EyeOff /> : <Eye />}
                      </button>
                    </div>
                  </div>
                  {reset ? (
                    <label>
                      Confirm new password
                      <input
                        className="outline"
                        name="confirm"
                        autoComplete="new-password"
                        required
                        minLength={10}
                        maxLength={256}
                        type="password"
                      />
                    </label>
                  ) : (
                    <div className="accessChoices">
                      <label>
                        <input type="checkbox" name="remember" defaultChecked />
                        Stay signed in
                      </label>
                      {!register && (
                        <button
                          type="button"
                          className="accessLink"
                          disabled={busy}
                          onClick={() => switchTo("forgot")}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
              <button
                className="primary"
                aria-label={mode === "login" ? "Log in" : undefined}
                disabled={busy}
              >
                {busy
                  ? "Please wait…"
                  : register
                    ? "Create account"
                    : forgot
                      ? "Send reset link"
                      : reset
                        ? "Update password"
                        : "Sign in"}
              </button>
            </form>
          )}
        </>
      )}
      {ssoEnabled && !forgot && !reset && !user && (
        <div className="accessOr">or</div>
      )}
      {ssoEnabled &&
        !forgot &&
        !reset &&
        (user?.ssoLinked ? (
          <small>Single sign-on linked</small>
        ) : (
          <button className="outline" disabled={busy} onClick={signIn}>
            <UserRound />
            {googleSSO
              ? user
                ? "Link Google account"
                : register
                  ? "Sign up with Google"
                  : "Sign in with Google"
              : user
                ? "Link single sign-on"
                : "Continue with SSO"}
          </button>
        ))}
      {error && <p role="alert">{error}</p>}
      {!user && (forgot || reset || inviting) && (
        <div className="accessSwitch">
          {mode === "login"
            ? "New to Hulak?"
            : register
              ? "Already have an account?"
              : ""}
          <button
            className="accessLink"
            aria-label={mode === "login" ? "Register" : undefined}
            disabled={busy}
            onClick={() => switchTo(mode === "login" ? "register" : "login")}
          >
            {mode === "login"
              ? "Create account"
              : register
                ? "Sign in"
                : "Back to sign in"}
          </button>
        </div>
      )}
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
  const [message, show] = useState(signInMessages.get(outcome));
  useEffect(() => {
    if (outcome) {
      let target = "";
      try {
        target = sessionStorage.getItem(ssoReturn) || "";
        sessionStorage.removeItem(ssoReturn);
      } catch {}
      if (
        /^#(?:team\/[a-f0-9]{64}|invite\/[a-f0-9]{64}\/[a-f0-9]{64})$/.test(
          target,
        )
      ) {
        // Keep provider feedback visible after restoring an invitation or workspace.
        const query = message
          ? "?sso=" + encodeURIComponent(outcome) + "&returned=1"
          : "";
        location.replace("/" + query + target);
        return;
      }
      window.history.replaceState(null, "", "/" + location.hash);
    }
    request("/api/auth")
      .then((d) => {
        ssoEnabled = d.sso === true;
        googleSSO = d.google === true;
        U(d.user);
      })
      .catch(() => U(null));
  }, []);
  if (user === undefined) return null; // Keep the initial workspace skeleton.
  if (recovering)
    return (
      <div className="overlay">
        <div className="dialog" role="dialog" aria-label="Hulak account">
          <Account user={null} />
        </div>
      </div>
    );
  if (message)
    return (
      <div className="overlay">
        <div className="dialog" role="dialog">
          <strong>Single sign-on</strong>
          <p role="status">{message}</p>
          <button className="primary" onClick={() => show("")}>
            Continue
          </button>
        </div>
      </div>
    );
  if (inviting || (location.hash.startsWith("#team/") && !secret && !user))
    return (
      <div className="overlay">
        <div className="dialog">
          {user && <strong>Hulak</strong>}
          <Account user={user} />
        </div>
      </div>
    );
  return <App user={user} />;
}
