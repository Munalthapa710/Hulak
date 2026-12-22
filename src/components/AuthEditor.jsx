import React, { useState, useRef, useEffect } from "react";
import { LockKeyhole, Check, ArrowRight, Eye, EyeOff, Minus } from "lucide-react";
import { authTypes } from "../lib/authorization.js";
import { grantStatus } from "../lib/advanced-auth.js";
import { OAuthGrant } from "./AdvancedAuth.jsx";
import "../styles/authorization.css";

function TokenInput({ inputRef, value, onChange, className = "", allowReference = true, ...props }) {
  const [visible, reveal] = useState(false);
  const reference = allowReference && value.trimStart().startsWith("{{");
  const action = visible ? "Hide token" : "Show token";
  return (
    <div className="tokenInput">
      <input
        {...props}
        ref={inputRef}
        className={className + (reference ? " tokenReference" : "")}
        type={reference || visible ? "text" : "password"}
        value={value}
        spellCheck={false}
        autoCapitalize="none"
        onChange={(e) => {
          const next = e.target.value.trimStart();
          if (!next || next.startsWith("{{")) reveal(false);
          onChange(e);
        }}
      />
      {!reference && (
        <button
          type="button"
          className="tokenEye"
          aria-label={action}
          title={action}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => reveal(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      )}
    </div>
  );
}

function BearerField({ value, change, group, editor, collection }) {
  const name = value.match(/^\s*{{\s*([-\w.]{1,100})\s*}}\s*$/)?.[1];
  const [open, show] = useState(false);
  const box = useRef(null);
  const field = useRef(null);
  const info = name && editor?.resolve(name);
  const inputId = React.useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!box.current?.contains(e.target)) show(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="bearerField"
      ref={box}
      onPointerLeave={() => {
        if (!box.current.contains(document.activeElement)) show(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          field.current.focus();
          show(false);
        }
      }}
    >
      <label htmlFor={inputId}>Token</label>
      <TokenInput
        id={inputId}
        inputRef={field}
        className="outline"
        value={value}
        placeholder="{{TOKEN}}"
        autoComplete="off"
        readOnly={editor?.readOnly}
        onChange={(e) => {
          change(e.target.value);
          show(true);
        }}
        onPointerEnter={() => show(true)}
        onClick={() => show(true)}
        onFocus={() => show(true)}
      />
      {open && info && !editor.readOnly && (
        <TokenCard
          key={JSON.stringify([name, group, editor.env])}
          {...{ name, group, editor, info, collection }}
          close={() => show(false)}
        />
      )}
    </div>
  );
}

function TokenCard({ name, group, editor, info, collection, close }) {
  const fresh = info.scope === "Unresolved";
  const [scope, choose] = useState(fresh ? "Collection" : info.scope);
  const saved = editor.savedValue(name, info);
  const [draft, setSecret] = useState(null);
  const secret = draft ?? saved;
  const [error, report] = useState("");
  const target = fresh
    ? { Collection: group, Environment: editor.env, Global: "" }[scope]
    : info.target;
  function submit(value = secret, done = true) {
    const next = value.trim();
    report("");
    setSecret(value);
    try {
      if (next !== saved || (next && !info.tabToken))
        editor.save(name, next, scope, target, collection);
      if (done) close();
    } catch (e) {
      report(e.message);
    }
  }
  return (
    <div className="tokenCard" role="group" aria-label={"Variable " + name}>
      <div className="tokenEntry">
        <TokenInput
          allowReference={false}
          autoComplete="new-password"
          maxLength={8192}
          aria-label={"Value for " + name}
          placeholder={"Set " + name}
          value={secret}
          onChange={(e) => submit(e.target.value, false)}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData("text/plain").trim();
            if (!pasted) return;
            const { maxLength } = e.currentTarget;
            if (/[\r\n]/.test(pasted) || pasted.length > maxLength) {
              report(`Paste one token of at most ${maxLength} characters.`);
              return;
            }
            submit(pasted);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              submit();
            }
          }}
        />
        <button
          type="button"
          aria-label="Save token"
          disabled={!secret.trim()}
          onClick={() => submit()}
        >
          <Check />
        </button>
      </div>
      <div className="urlHintRow">
        {fresh ? (
          <select
            aria-label="Token scope"
            value={scope}
            onChange={(e) => choose(e.target.value)}
          >
            <option>Collection</option>
            <option>Environment</option>
            <option>Global</option>
          </select>
        ) : (
          <span>{scope}</span>
        )}
        <button
          type="button"
          onClick={() => {
            close();
            editor.manage(scope, target);
          }}
        >
          Variables <ArrowRight />
        </button>
      </div>
      <small>
        <LockKeyhole /> {info.tabToken && saved && !error ? "Saved privately in this tab" : "Private · this tab only"}
      </small>
      {error && <div role="alert">{error}</div>}
    </div>
  );
}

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
  tokenEditor,
  workspace = false,
  extraActions,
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
    <div className={"auth-editor" + (workspace ? " auth-workspace" : "")}>
      <div className="auth-sidebar">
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
        {!workspace && <small>
          <LockKeyhole />
          Save keeps references only · literals expire on reload
        </small>}
      </div>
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
        {workspace && extraActions}
      </div>
      <div className="auth-content">
      {workspace && settings.type !== "none" && <small className="auth-session-note"><LockKeyhole /> Save keeps references only · literals expire on reload</small>}
      <div className="auth-fields">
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
          workspace ? (
            <div className="auth-empty">
              <span><Minus aria-hidden="true" /></span>
              <strong>No Auth</strong>
              <p>This request does not use any authorization.</p>
              <small>Manually entered headers still apply.</small>
            </div>
          ) : <p>No automatic credentials. Manually entered headers still apply.</p>
        )}
        {settings.required?.some((k) => !settings[k]) && (
          <p role="alert">
            Session credentials missing. Re-enter the required fields to send.
          </p>
        )}
        {["basic", "digest", "ntlm"].includes(settings.type) && (
          <>
            {field("username", "Username", "Username", false)}
            {field("password", "Password", "{{password}}")}
            {settings.type === "ntlm" && (
              <>
                {field("domain", "Domain", "Optional", false)}
                {field("workstation", "Workstation", "Optional", false)}
              </>
            )}
          </>
        )}
        {settings.type === "awsv4" && (
          <>
            {field("accessKey", "Access key", "{{awsAccessKey}}")}
            {field("secretKey", "Secret key", "{{awsSecretKey}}")}
            {field("region", "AWS region", "us-east-1", false)}
            {field("service", "Service name", "s3", false)}
            {field("sessionToken", "Session token", "Optional")}
          </>
        )}
        {settings.type === "oauth2" &&
          (grantStatus(settings) ? (
            <OAuthGrant
              auth={settings}
              disabled={tokenEditor?.readOnly}
              disconnect={() => update({ type: "oauth2" })}
            />
          ) : (
            <BearerField
              key={String(collection) + "oauth"}
              collection={collection}
              editor={tokenEditor}
              group={group}
              value={settings.accessToken || ""}
              change={(accessToken) => update({ ...settings, accessToken })}
            />
          ))}
        {settings.type === "bearer" && (
          <BearerField
            key={String(collection)}
            collection={collection}
            editor={tokenEditor}
            group={group}
            value={settings.token || ""}
            change={(token) => update({ ...settings, token })}
          />
        )}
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
      {settings.type === "ntlm" && (
        <p>
          NTLMv2 needs a paired Desktop Agent with @ewsjs/ntlm-client installed.
          Use a trusted HTTPS endpoint or localhost.
        </p>
      )}
      {settings.type === "digest" && (
        <p>
          Hulak retries once after a Digest challenge. The browser needs access
          to the WWW-Authenticate header.
        </p>
      )}
      {settings.type === "awsv4" && (
        <p>
          Hulak signs request headers with AWS Signature Version 4 at send time.
        </p>
      )}
      {settings.type === "oauth2" &&
        !collection &&
        !single &&
        !grantStatus(settings) && (
          <p>
            Use OAuth 2.0 · PKCE above to authorize and manage token refresh, or
            enter an access token here.
          </p>
        )}
      {collection && (
        <p>
          Applies to requests inheriting auth in <b>{group}</b>. Check the
          destination before sending.
        </p>
      )}
      {!collection &&
        !["inherit", "none"].includes(settings.type) &&
        !grantStatus(settings) && (
          <p>
            Use a literal value or a variable such as <code>{"{{token}}"}</code>
            .
          </p>
        )}
      </div>
    </div>
  );
}
