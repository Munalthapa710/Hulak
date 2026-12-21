import React, { useState, useMemo } from "react";
import { History, Settings2, ArrowRight, RotateCcw } from "lucide-react";
import { timeouts } from "../lib/request-fields.js";
import { responseDiff, inspectSample } from "../lib/response-diff.js";
import "../styles/request-details.css";

export function InlineSettings({
  defaults,
  options,
  custom,
  readOnly,
  change,
  more,
}) {
  return (
    <div className="inlineSettings">
      <div className="row">
        <strong>
          <Settings2 />
          Request settings
        </strong>
        <span className="grow" />
        <button onClick={more}>
          Examples and log <ArrowRight />
        </button>
      </div>
      <label>
        <span>
          Automatically follow redirects
          <small>
            Applies to browser requests. Vault and agent requests use stricter
            redirect rules.
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Automatically follow redirects"
          checked={options.redirect}
          disabled={readOnly}
          onChange={(e) => change({ ...options, redirect: e.target.checked })}
        />
      </label>
      <label>
        <span>
          Disable cookie jar
          <small>
            Skip capture and sending for this request in the Desktop Agent.
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Disable cookie jar"
          disabled={readOnly}
          checked={!!options.disableCookies}
          onChange={(e) =>
            change({ ...options, disableCookies: e.target.checked })
          }
        />
      </label>
      <label>
        <span>
          Request timeout
          <small>Cancel the request after the selected interval.</small>
        </span>
        <select
          aria-label="Request timeout"
          value={options.timeout}
          disabled={readOnly}
          onChange={(e) =>
            change({ ...options, timeout: Number(e.target.value) })
          }
        >
          {timeouts.map((n) => (
            <option key={n} value={n}>
              {n} seconds
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <small>
          {custom
            ? "These overrides apply to this request."
            : "Using session defaults"}
        </small>
        <span className="grow" />
        <button
          disabled={!custom || readOnly}
          title={
            "Restore " +
            defaults.timeout +
            " seconds and redirects " +
            (defaults.redirect ? "on" : "off")
          }
          onClick={() => change(undefined)}
        >
          <RotateCcw />
          Reset to defaults
        </button>
      </div>
    </div>
  );
}
export function CompareResponses({ latest, previous, selected }) {
  const [id, pick] = useState(selected?.key || previous[0].key),
    [part, choose] = useState("Body"),
    [only, limit] = useState(false);
  const older = (previous.find((v) => v.key === id) || previous[0]).data;
  const diff = useMemo(() => {
    const content = (x) =>
      part === "Headers"
        ? x.headers || ""
        : part === "Raw"
          ? x.raw || x.hex || ""
          : x.hex || x.body || x.raw || "";
    try {
      return responseDiff(content(older), content(latest));
    } catch (e) {
      return { error: e.message };
    }
  }, [older, latest, part]);
  return (
    <div className="compareResponses">
      <div className="compareToolbar">
        <History />
        <select
          aria-label="Compare earlier response"
          value={id}
          onChange={(e) => pick(e.target.value)}
        >
          {previous.map((v) => (
            <option key={v.key} value={v.key}>
              {new Date(v.at).toLocaleTimeString()} · {v.data.status}
            </option>
          ))}
        </select>
        <ArrowRight />
        <strong>Latest · {latest.status}</strong>
        <span className="grow" />
        <select
          aria-label="Compare section"
          value={part}
          onChange={(e) => choose(e.target.value)}
        >
          {["Body", "Headers", "Raw"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => limit(e.target.checked)}
          />{" "}
          Changes only
        </label>
      </div>
      <div className="compareInfo">
        <span>
          {older.time} ms → {latest.time} ms
        </span>
        <span>
          {older.size} B → {latest.size} B
        </span>
        {!diff.error && (
          <>
            <span className="plus">+{diff.added} added</span>
            <span className="minus">−{diff.removed} removed</span>
          </>
        )}
      </div>
      {diff.error ? (
        <p role="alert">{diff.error}</p>
      ) : !diff.rows.length ? (
        <p>No changes in {part.toLowerCase()}.</p>
      ) : (
        <div className="diffLines" aria-label="Response differences">
          {diff.rows.map((r, i) =>
            only && r.kind === "same" ? null : (
              <div key={i} className={r.kind}>
                <span>{r.old}</span>
                <span>{r.current}</span>
                <span>
                  {r.kind === "added" ? "+" : r.kind === "removed" ? "−" : " "}
                </span>
                <code>{r.value}</code>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
const sample = "theme=dark; Path=/api; Secure; HttpOnly; SameSite=Lax";
export function SampleCookies() {
  const [line, set] = useState(sample),
    [url, target] = useState("https://example.test/api/items");
  const info = useMemo(() => {
    try {
      return inspectSample(line, url);
    } catch (e) {
      return { error: e.message };
    }
  }, [line, url]);
  return (
    <div className="cookieCheck">
      <strong>Check a sample Set-Cookie header</strong>
      <p>
        Offline only. Use test data. This tool never reads browser cookies,
        saves the sample or sends a request.
      </p>
      <label>
        Sample request URL
        <input
          autoComplete="off"
          spellCheck="false"
          value={url}
          onChange={(e) => target(e.target.value)}
        />
      </label>
      <label>
        Sample Set-Cookie
        <textarea
          spellCheck="false"
          autoComplete="off"
          rows={3}
          value={line}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {info.error ? (
        <p role="alert">{info.error}</p>
      ) : (
        <>
          <dl>
            {Object.entries({
              Name: info.name,
              Domain: info.domain,
              Path: info.path,
              Expires:
                info.expires === null
                  ? "Session"
                  : new Date(info.expires).toUTCString(),
              Secure: info.secure ? "Yes" : "No",
              HttpOnly: info.httpOnly ? "Yes" : "No",
              SameSite: info.sameSite,
            }).map(([k, v]) => (
              <React.Fragment key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          {info.flags.length ? (
            info.flags.map((msg) => (
              <p role="alert" key={msg}>
                {msg}
              </p>
            ))
          ) : (
            <p className="sampleOk">
              Sample passed the basic attribute checks.
            </p>
          )}
          <small>
            This checks a single example. Actual browser policies may also
            restrict cookies.
          </small>
        </>
      )}
    </div>
  );
}
