import { confirmDialog } from "../lib/dialogs.js";
import React, { useEffect, useRef, useState } from "react";
import { Lock, Trash2, Copy, KeyRound } from "lucide-react";
import {
  lockAfter,
  lockVault,
  metadata,
  removeSecret,
  saveSecret,
  unlockVault,
  vaultKey,
} from "../lib/vault.js";
import "../styles/vault.css";

export function useVault(storageKey) {
  const [session, set] = useState(null);
  const vault = session?.account === storageKey ? session.vault : null;
  function setVault(next) {
    if (session?.vault !== next) lockVault(session?.vault);
    set(next ? { account: storageKey, vault: next } : null);
  }
  useEffect(() => {
    if (!vault) return;
    function lock() {
      lockVault(vault);
      set(null);
    }
    function changed(e) {
      if (!e.key || e.key === vaultKey(storageKey)) lock();
    }
    const timeout = setTimeout(lock, lockAfter);
    window.addEventListener("pagehide", lock);
    window.addEventListener("storage", changed);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("pagehide", lock);
      window.removeEventListener("storage", changed);
      lockVault(vault);
    };
  }, [storageKey, vault]);
  return [vault, setVault];
}
export function Vault({ storageKey, vault, setVault }) {
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [notice, N] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  let exists = false,
    entries = [];
  try {
    exists = localStorage.getItem(vaultKey(storageKey)) !== null;
    if (vault) entries = metadata(vault);
  } catch {
    return (
      <>
        <p role="alert">
          Vault unavailable or locked. Check browser storage and reopen.
        </p>
        <button onClick={() => setVault(null)}>Lock vault</button>
      </>
    );
  }
  async function act(job) {
    B(true);
    E("");
    N("");
    try {
      await job();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (
      vault &&
      entries.some((r) => r.name === data.name) &&
      !await confirmDialog("Replace the value and permitted origin for this secret?")
    )
      return;
    form.reset();
    act(async () => {
      if (!vault) {
        if (!exists && data.passphrase !== data.repeat)
          throw Error("Passphrases do not match.");
        const result = await unlockVault(storageKey, data.passphrase);
        if (!mounted.current) {
          lockVault(result);
          return;
        }
        setVault(result);
        return;
      }
      await saveSecret(vault, data);
      N("Saved on this device.");
    });
  }
  return (
    <div className="relay-vault">
      <div className="row">
        <strong>
          <KeyRound />
          {vault ? "Unlocked" : "Local vault"}
        </strong>
        <span className="grow" />
        {vault && (
          <button
            className="outline"
            onClick={() => {
              setVault(null);
              N("");
              E("");
            }}
          >
            <Lock />
            Lock vault
          </button>
        )}
      </div>
      {vault ? (
        <>
          <p>
            Use <code>{"{{vault:name}}"}</code> in headers, Auth or a body. Each
            secret works only at its exact origin. Redirects are disabled. Locks
            five minutes after unlock.
          </p>
          <div className="vault-list">
            {entries.map(({ name, origin }) => (
              <div className="row" key={name}>
                <div className="grow">
                  <code>{"{{vault:" + name + "}}"}</code>
                  <small>{origin}</small>
                </div>
                <button
                  title="Copy reference"
                  aria-label={"Copy reference " + name}
                  onClick={() =>
                    act(async () => {
                      await navigator.clipboard.writeText(
                        "{{vault:" + name + "}}",
                      );
                      N("Reference copied.");
                    })
                  }
                >
                  <Copy />
                </button>
                <button
                  title="Remove secret"
                  aria-label={"Remove secret " + name}
                  disabled={busy}
                  onClick={async () => {
                    if (await confirmDialog("Permanently remove this local secret?"))
                      act(async () => {
                        await removeSecret(vault, name);
                        N("Removed from this device.");
                      });
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
          <form key="edit" onSubmit={submit} autoComplete="off">
            <label>
              Secret name
              <input
                name="name"
                className="outline"
                required
                maxLength={80}
                pattern="[-a-zA-Z0-9_.]+"
                placeholder="api_token"
              />
            </label>
            <label>
              Allowed origin
              <input
                type="url"
                name="origin"
                className="outline"
                required
                placeholder="https://api.example.com"
              />
            </label>
            <label>
              Secret value
              <input
                type="password"
                name="value"
                className="outline"
                required
                maxLength={8192}
                autoComplete="off"
                placeholder="Enter a new value"
              />
            </label>
            <button type="submit" className="primary" disabled={busy}>
              Save secret
            </button>
          </form>
        </>
      ) : (
        <>
          <p>
            Encrypted in this browser. The passphrase and secret values never
            sync to your team. Clearing site data or losing the passphrase makes
            recovery impossible.
          </p>
          <form key="unlock" onSubmit={submit} autoComplete="off">
            <label>
              Vault passphrase
              <input
                className="outline"
                type="password"
                name="passphrase"
                required
                autoComplete="off"
                minLength={12}
                maxLength={512}
                placeholder="At least 12 characters"
              />
            </label>
            {!exists && (
              <label>
                Confirm passphrase
                <input
                  className="outline"
                  type="password"
                  required
                  name="repeat"
                  autoComplete="off"
                  minLength={12}
                  maxLength={512}
                />
              </label>
            )}
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Please wait…" : exists ? "Unlock vault" : "Create vault"}
            </button>
          </form>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p aria-live="polite">{notice}</p>}
    </div>
  );
}
