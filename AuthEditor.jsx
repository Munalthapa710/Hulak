import React, { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { authTypes } from "./authorization.js";
import "./authorization.css";

export function AuthEditor({
  auth,
  setAuth,
  collectionAuth,
  setCollectionAuth,
  group,
  parentAuth = collectionAuth,
  parentName = group,
  single = false,
  root = false,
  editParent,
}) {
  const [collection, chooseCollection] = useState(false);
  const value = collection ? collectionAuth : auth;
  const settings =
    typeof value === "string"
      ? { type: "custom", value }
      : value || { type: collection || root ? "none" : "inherit" };
  const update = collection ? setCollectionAuth : setAuth;
  const inherited =
    typeof parentAuth === "string" ? "custom" : parentAuth?.type || "none";

  function field(key, label, placeholder, secret = true) {
    return (
      <label>
        {label}
        <input
          className="outline"
          type={secret ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={settings[key] || ""}
          onChange={(e) => update({ ...settings, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <div className="auth-editor">
      <div className="auth-toolbar">
        {!single && (
          <div className="switch" role="group" aria-label="Authorization scope">
            <button
              type="button"
              aria-pressed={!collection}
              className={!collection ? "on" : ""}
              onClick={() => chooseCollection(false)}
            >
              Request
            </button>
            <button
              type="button"
              aria-pressed={collection}
              className={collection ? "on" : ""}
              onClick={() => chooseCollection(true)}
            >
              Collection
            </button>
          </div>
        )}
        <small>
          <LockKeyhole />
          Save keeps references only · literals expire on reload
        </small>
      </div>
      <div className="auth-fields">
        <label>
          Auth type
          <select
            className="outline"
            value={settings.type}
            onChange={(e) => update({ type: e.target.value })}
          >
            {Object.entries(authTypes)
              .filter(([type]) => (!collection && !root) || type !== "inherit")
              .map(([type, label]) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        {settings.type === "inherit" && (
          <div className="auth-inherit">
            <span>
              {parentName} · {authTypes[inherited]}
            </span>
            {!single && (
              <button
                type="button"
                onClick={editParent || (() => chooseCollection(true))}
              >
                {editParent ? "Edit folder settings" : "Edit collection auth"}
              </button>
            )}
          </div>
        )}
        {settings.type === "none" && (
          <p>No automatic credentials. Manually entered headers still apply.</p>
        )}
        {settings.required?.some((k) => !settings[k]) && (
          <p role="alert">
            Session credentials missing. Re-enter the required fields to send.
          </p>
        )}
        {settings.type === "basic" && (
          <>
            {field("username", "Username", "Username", false)}
            {field("password", "Password", "{{password}}")}
          </>
        )}
        {settings.type === "bearer" && field("token", "Token", "{{token}}")}
        {settings.type === "custom" &&
          field("value", "Authorization header", "Scheme {{token}}")}
        {settings.type === "apiKey" && (
          <>
            {field("name", "Key", "X-API-Key", false)}
            {field("value", "Value", "{{apiKey}}")}
            <label>
              Add to
              <select
                className="outline"
                value={settings.location || "header"}
                onChange={(e) =>
                  update({ ...settings, location: e.target.value })
                }
              >
                <option value="header">Header</option>
                <option value="query">Query Params</option>
              </select>
            </label>
          </>
        )}
      </div>
      {settings.type === "apiKey" && settings.location === "query" && (
        <p>Query keys appear in the URL and may be logged by the server.</p>
      )}
      {collection && (
        <p>
          Applies to requests inheriting auth in <b>{group}</b>. Check the
          destination before sending.
        </p>
      )}
      {!collection && !["inherit", "none"].includes(settings.type) && (
        <p>
          Use a literal value or a variable such as <code>{"{{token}}"}</code>.
        </p>
      )}
    </div>
  );
}
