import React, { useRef, useState, useEffect } from "react";
import { AuthEditor } from "./AuthEditor.jsx";
import { resolvePolicy, variableList } from "../lib/scope-policy.js";
import { protectedKey } from "../lib/variables.js";
import { X, Plus, Trash2 } from "lucide-react";

export function ScopeEditor({ entry, policies, close, apply }) {
  const el = useRef(null);
  const policy = policies[entry.id] || {};
  const [auth, setAuth] = useState(policy.auth);
  const [list, setList] = useState(policy.variables || []);
  const [error, fail] = useState("");
  const parent = resolvePolicy(entry.parents, policies);
  const path = [...entry.parents, entry.node].map((n) => n.name).join(" / ");
  useEffect(() => {
    const dialog = el.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function update(index, patch) {
    setList(list.map((v, i) => (index === i ? { ...v, ...patch } : v)));
  }
  return (
    <dialog
      ref={el}
      className="scopeEditor"
      aria-labelledby="scopeTitle"
      onCancel={close}
    >
      <div className="row">
        <h3 id="scopeTitle">
          {entry.parent ? "Folder settings" : "Collection authorization"}
        </h3>
        <button aria-label="Close scope settings" onClick={close}>
          <X />
        </button>
      </div>
      <p>{path}</p>
      <h4>Authorization</h4>
      <AuthEditor
        single
        root={!entry.parent}
        auth={auth}
        setAuth={setAuth}
        parentAuth={parent.auth}
        parentName={parent.source}
        group={path}
      />
      {entry.parent && (
        <>
          <h4>Folder variables</h4>
          <p>
            Overrides collection and outer folder values. Environment and run
            data take priority. Mark credentials as secret to keep them in this
            session only.
          </p>
          {list.map((v, i) => {
            const secret = protectedKey(v.key) || v.type === "secret";
            return (
              <fieldset key={i}>
                <legend>Variable {i + 1}</legend>
                <label>
                  Name
                  <input
                    className="outline"
                    value={v.key}
                    onChange={(e) => update(i, { key: e.target.value })}
                  />
                </label>
                <label>
                  Value
                  <input
                    autoComplete="off"
                    type={secret ? "password" : "text"}
                    className="outline"
                    value={v.value}
                    onChange={(e) => update(i, { value: e.target.value })}
                  />
                </label>
                <div>
                  <label>
                    <input
                      type="checkbox"
                      checked={!v.disabled}
                      onChange={(e) =>
                        update(i, { disabled: !e.target.checked })
                      }
                    />{" "}
                    Enabled
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={secret}
                      disabled={protectedKey(v.key)}
                      onChange={(e) =>
                        update(i, {
                          type: e.target.checked ? "secret" : "string",
                        })
                      }
                    />{" "}
                    Secret
                  </label>
                  <button
                    aria-label={"Remove variable " + (i + 1)}
                    onClick={() => setList(list.filter((_, j) => i !== j))}
                  >
                    <Trash2 />
                  </button>
                </div>
              </fieldset>
            );
          })}
          <button
            className="outline"
            onClick={() => setList([...list, { key: "", value: "" }])}
          >
            <Plus /> Add folder variable
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="scopeActions">
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          onClick={() => {
            try {
              apply({ auth, variables: variableList(list) });
            } catch (e) {
              fail(e.message);
            }
          }}
        >
          Apply settings
        </button>
      </div>
    </dialog>
  );
}
