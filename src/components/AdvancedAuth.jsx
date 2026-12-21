import React, { useEffect, useRef, useState } from "react";
import { ExternalLink, LockKeyhole } from "lucide-react";
import {
  authorizationURL,
  callbackCode,
  challenge,
  exchangeGrant,
  grantStatus,
  refreshGrant,
  setGrantAuto,
  randomValue,
} from "../lib/advanced-auth.js";
import "../styles/advanced-auth.css";

export function OAuthGrant({ auth, disabled, disconnect }) {
  const [pending, wait] = useState(false);
  const [note, status] = useState("");
  const job = useRef(null);
  useEffect(() => () => job.current?.abort(), [auth]);
  const info = grantStatus(auth);
  if (!info) return null;
  async function refresh() {
    const controller = new AbortController();
    job.current = controller;
    wait(true);
    status("");
    try {
      await refreshGrant(
        auth,
        AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      );
      status("Token refreshed");
    } catch (e) {
      status(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="oauthGrant">
      <span>
        {info.expires != null
          ? "Expires " + new Date(info.expires).toLocaleString()
          : "Expiry not provided"}
      </span>
      {info.refreshable ? (
        <>
          <label>
            <input
              type="checkbox"
              disabled={disabled || pending}
              checked={info.auto}
              onChange={(e) => {
                setGrantAuto(auth, e.target.checked);
                status(
                  e.target.checked
                    ? "Automatic refresh enabled"
                    : "Automatic refresh off",
                );
              }}
            />{" "}
            Auto-refresh token
          </label>
          <button
            type="button"
            className="outline"
            disabled={disabled || pending}
            onClick={refresh}
          >
            {pending ? "Refreshing…" : "Refresh token"}
          </button>
        </>
      ) : (
        <span>No refresh token issued by provider</span>
      )}
      <button type="button" disabled={disabled || pending} onClick={disconnect}>
        Remove token
      </button>
      <span role="status">{note}</span>
    </div>
  );
}

export function OAuthTool({ onToken }) {
  const [pending, P] = useState(false),
    [error, E] = useState(""),
    [status, S] = useState("");
  const active = useRef(null);
  const redirect = location.origin + "/oauth-callback.html";
  function cleanup() {
    const flow = active.current;
    if (!flow) return;
    active.current = null;
    clearTimeout(flow.timeout);
    flow.controller.abort();
    flow.channel?.close();
    try {
      flow.popup.close();
    } catch {}
  }
  useEffect(() => cleanup, []);
  function cancel(reason) {
    cleanup();
    P(false);
    S("");
    E(reason);
  }
  async function submit(event) {
    event.preventDefault();
    if (active.current) return;
    E("");
    S("");
    if (!window.isSecureContext || !window.BroadcastChannel) {
      E(
        "Use HTTPS or localhost with a browser that supports BroadcastChannel.",
      );
      return;
    }
    const config = Object.fromEntries(new FormData(event.currentTarget));
    const popup = window.open(
      "about:blank",
      "_blank",
      "popup,width=540,height=720",
    );
    if (!popup) {
      E("Allow pop-ups for Hulak and try again.");
      return;
    }
    popup.opener = null;
    const flow = { popup, controller: new AbortController() };
    active.current = flow;
    P(true);
    S("Waiting for the provider…");
    try {
      const state = randomValue(),
        verifier = randomValue();
      const settings = authorizationURL(
        config,
        redirect,
        state,
        await challenge(verifier),
      );
      if (active.current !== flow) return;
      flow.channel = new BroadcastChannel("relay-pkce-" + state);
      flow.timeout = setTimeout(
        () => cancel("Authorization timed out. Please try again."),
        300000,
      );
      flow.channel.onmessage = async (event) => {
        if (active.current !== flow || flow.exchanging) return;
        try {
          const code = callbackCode(event, location.origin, state);
          if (!code) return;
          flow.exchanging = true;
          S("Exchanging the authorization code…");
          const auth = await exchangeGrant(
            settings,
            code,
            verifier,
            flow.controller.signal,
            config.automatic === "on",
          );
          if (active.current !== flow) return;
          cleanup();
          P(false);
          S("Bearer token applied to this request.");
          onToken(auth);
        } catch (err) {
          if (active.current === flow) cancel(err.message);
        }
      };
      popup.location.replace(settings.authorize);
    } catch (err) {
      if (active.current === flow) cancel(err.message);
    }
  }
  return (
    <form className="relay-protocol" onSubmit={submit} autoComplete="off">
      <strong>
        <LockKeyhole />
        Authorization Code · PKCE (S256)
      </strong>
      <p>
        Register this redirect URI with a public OAuth client. The token
        endpoint must allow browser requests from Hulak.
      </p>
      <label>
        Redirect URI
        <input readOnly value={redirect} onFocus={(e) => e.target.select()} />
      </label>
      <label>
        Authorization URL
        <input
          name="authorize"
          required
          type="url"
          placeholder="https://provider.example/authorize"
          disabled={pending}
        />
      </label>
      <label>
        Token URL
        <input
          name="token"
          required
          type="url"
          placeholder="https://provider.example/token"
          disabled={pending}
        />
      </label>
      <div className="relay-protocol-fields">
        <label>
          Client ID
          <input
            name="client"
            required
            placeholder="Public client ID"
            disabled={pending}
          />
        </label>
        <label>
          Scopes
          <input
            name="scope"
            placeholder="Space-separated scopes"
            disabled={pending}
          />
        </label>
      </div>
      <label className="oauthAuto">
        <input
          name="automatic"
          type="checkbox"
          disabled={pending}
          defaultChecked
        />
        Auto-refresh token before sending
      </label>
      <p>
        Hulak keeps tokens in memory for this request until reload. Auto-refresh
        requires a refresh token and an expiry from the provider.
      </p>
      {error && <p role="alert">{error}</p>}
      {status && <p aria-live="polite">{status}</p>}
      {pending ? (
        <button
          type="button"
          className="outline"
          onClick={(event) => {
            event.preventDefault();
            cancel("");
          }}
        >
          Cancel authorization
        </button>
      ) : (
        <button className="primary" type="submit">
          <ExternalLink />
          Authorize in new window
        </button>
      )}
    </form>
  );
}
