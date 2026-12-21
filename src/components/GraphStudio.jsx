import React, { useMemo, useState, useEffect, useRef } from "react";
import { expand } from "../lib/variables.js";
import {
  readGraph,
  selectable,
  operation,
  verifyGraph,
  subscribeGraph,
} from "../lib/graph-schema.js";
import { make } from "../lib/core.js";
const demo =
  "type Query { user(id: ID!): User, users: [User!]! }\ntype User { id: ID!, name: String!, email: String }";
export default function GraphStudio({ r, view, add, result, values = {} }) {
  const stop = useRef(null);
  const [events, setEvents] = useState([]),
    [params, paramsSet] = useState("{}"),
    [connected, setConnected] = useState(false);
  useEffect(() => () => stop.current?.(), []);
  function subscribe() {
    clear();
    setEvents([]);
    try {
      const endpoint = expand(url, values).replace(/^http(s?):/, "ws$1:");
      const formatted = verifyGraph(schema, query);
      stop.current = subscribeGraph(
        endpoint,
        formatted,
        JSON.parse(expand(vars, values)),
        JSON.parse(expand(params, values)),
        (payload) =>
          setEvents((prev) =>
            [JSON.stringify(payload, null, 2), ...prev].slice(0, 30),
          ),
        (status, live) => {
          M(status);
          setConnected(live);
        },
      );
      setConnected(true);
      M("Connecting…");
    } catch {
      E(
        "Check the subscription document, WebSocket endpoint, variables and connection parameters.",
      );
    }
  }
  const [text, S] = useState(demo),
    [kind, K] = useState("query"),
    [name, N] = useState(""),
    [picked, P] = useState([]),
    [query, Q] = useState(""),
    [vars, V] = useState("{}"),
    [msg, M] = useState(""),
    [error, E] = useState(""),
    [url, U] = useState(r.bodyMode === "graphql" ? r.url : "");
  const { schema, issue } = useMemo(() => {
    try {
      return { schema: readGraph(text) };
    } catch (e) {
      return { issue: e.message };
    }
  }, [text]);
  const roots = {
    query: schema?.getQueryType(),
    mutation: schema?.getMutationType(),
    subscription: schema?.getSubscriptionType(),
  };
  const fields = Object.values(roots[kind]?.getFields() || {});
  const field = fields.find((f) => f.name === name) || fields[0],
    names = field ? selectable(field) : [];
  function clear() {
    M("");
    E("");
  }
  function reset() {
    K("query");
    N("");
    P([]);
    clear();
  }
  function validate(create) {
    clear();
    try {
      const formatted = verifyGraph(schema, query);
      const variables = JSON.parse(vars);
      if (
        !variables ||
        typeof variables !== "object" ||
        Array.isArray(variables)
      )
        throw Error("Use a JSON object for variables.");
      Q(formatted);
      if (create) {
        if (!url.trim()) throw Error("Enter an endpoint or URL template.");
        add({
          ...make(
            "GraphQL · " + (field?.name || "operation"),
            r.group,
            "POST",
            url.trim(),
            JSON.stringify({ query: formatted, variables }),
          ),
          bodyMode: "graphql",
        });
      } else
        M(
          "Operation matches the schema. Variable values are checked by the server.",
        );
    } catch (e) {
      E(e.message);
    }
  }
  return (
    <div className="relayPanel">
      <p>
        Paste SDL or an introspection JSON response. The example is local.
        Creating a request does not send it.
      </p>
      {result?.raw && (
        <button
          className="outline"
          onClick={() => {
            try {
              readGraph(result.raw);
              S(result.raw);
              reset();
              U(r.url);
              M("Loaded schema from the current response.");
            } catch {
              E(
                "The latest response must be a valid SDL or introspection document under 300 KB.",
              );
            }
          }}
        >
          Use response as schema
        </button>
      )}
      <label>
        GraphQL schema
        <textarea
          spellCheck={false}
          maxLength={300000}
          value={text}
          onChange={(e) => {
            S(e.target.value);
            reset();
          }}
        />
      </label>
      <input
        aria-label="Open schema file"
        type="file"
        accept=".graphql,.gql,.graphqls,.json"
        onChange={async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try {
            if (f.size > 300000) throw Error("Use a schema under 300 KB.");
            S(await f.text());
            reset();
          } catch (e) {
            E(e.message);
          }
        }}
      />
      {issue && <p role="alert">{issue}</p>}
      {schema && (
        <>
          <div className="relayFields">
            <label>
              Operation
              <select
                value={kind}
                disabled={connected}
                onChange={(e) => {
                  K(e.target.value);
                  N("");
                  P([]);
                  clear();
                }}
              >
                <option value="query">Query</option>
                <option value="mutation" disabled={!roots.mutation}>
                  Mutation
                </option>
                <option value="subscription" disabled={!roots.subscription}>
                  Subscription
                </option>
              </select>
            </label>
            <label>
              Root field
              <select
                value={field?.name || ""}
                onChange={(e) => {
                  N(e.target.value);
                  P([]);
                  clear();
                }}
              >
                {fields.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name} → {String(f.type)}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={!field}
              className="outline"
              onClick={() => {
                const doc = operation(kind, field, picked);
                Q(doc.query);
                V(JSON.stringify(doc.variables, null, 2));
                clear();
              }}
            >
              Build operation
            </button>
          </div>
          {field?.description && <small>{field.description}</small>}
          <div className="graphPick">
            {names.map((n) => (
              <button
                key={n}
                aria-pressed={picked.includes(n)}
                className={picked.includes(n) ? "on" : "outline"}
                onClick={() =>
                  P(
                    picked.includes(n)
                      ? picked.filter((k) => k !== n)
                      : [...picked, n],
                  )
                }
              >
                {n}
              </button>
            ))}
          </div>
        </>
      )}
      <small>
        Choose scalar fields, then build. Edit nested selections below and
        replace required null placeholders before sending.
      </small>
      <label>
        Operation document
        <textarea
          value={query}
          maxLength={100000}
          onChange={(e) => {
            Q(e.target.value);
            clear();
          }}
        />
      </label>
      <label>
        Variables JSON
        <textarea
          value={vars}
          onChange={(e) => {
            V(e.target.value);
            clear();
          }}
        />
      </label>
      <label>
        GraphQL endpoint
        <input
          value={url}
          placeholder="{{baseurl}}/graphql"
          onChange={(e) => U(e.target.value)}
        />
      </label>
      <div className="row">
        <button disabled={!schema || !query} onClick={() => validate(false)}>
          Validate operation
        </button>
        {kind === "subscription" ? (
          <button
            className="primary"
            disabled={!connected && (!schema || !query || !url)}
            onClick={() => (connected ? stop.current?.() : subscribe())}
          >
            {connected ? "Unsubscribe" : "Subscribe"}
          </button>
        ) : (
          !view && (
            <button
              className="primary"
              disabled={!schema || !query}
              onClick={() => validate(true)}
            >
              Create POST request
            </button>
          )
        )}
      </div>
      {kind === "subscription" && (
        <>
          <label>
            Connection parameters (JSON)
            <textarea
              value={params}
              disabled={connected}
              onChange={(e) => paramsSet(e.target.value)}
            />
          </label>
          <small>
            Uses graphql-transport-ws. HTTPS becomes WSS. Verify the destination
            before using private variables. The newest 30 events stay here until
            closed.
          </small>
          {events.map((text, i) => (
            <pre
              key={i}
              style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {text}
            </pre>
          ))}
        </>
      )}
      {msg && <p role="status">{msg}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
