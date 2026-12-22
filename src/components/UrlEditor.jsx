import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import { ArrowRight, ShieldCheck, Check, Pencil } from "lucide-react";
import { previewValues, tokens } from "../lib/url-preview.js";
import "../styles/url-editor.css";

export function ValueField({
  name,
  info,
  update,
  close,
  group,
  env,
  readOnly,
  startEditing = false,
}) {
  const [draft, edit] = useState(startEditing ? (info.raw ?? "") : null);
  const [scope, choose] = useState(
    info.missing ? (group ? "Collection" : "Global") : info.scope,
  );
  const [error, report] = useState("");
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const saving = useRef(false);
  async function save() {
    if (saving.current || readOnly || draft === null) return;
    if (draft === (info.raw ?? "") && !info.missing) return;
    if (info.missing && !draft) return;
    saving.current = true;
    setBusy(true);
    try {
      const target = info.missing
        ? { Global: "", Collection: group, Environment: env }[scope]
        : info.target;
      await update({
        key: name,
        scope,
        target,
        shared: info.shared,
        value: draft,
      });
      close();
    } catch (e) {
      report(e.message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  if (draft === null)
    return (
      <div id="urlValueHint">
        {info.editable && !readOnly ? (
          <button
            type="button"
            aria-label={"Edit " + name}
            onClick={() => edit(info.raw ?? "")}
          >
            <span>{info.value}</span>
            <Pencil />
          </button>
        ) : (
          <span>{info.value}</span>
        )}
        {info.masked && <ShieldCheck aria-label="Private value" />}
      </div>
    );
  return (
    <>
      <div id="urlValueHint">
        <input
          autoFocus
          aria-label={"Value for " + name}
          autoComplete="off"
          placeholder={"Set " + name}
          maxLength={8192}
          value={draft}
          readOnly={busy || readOnly}
          onChange={(e) => {
            edit(e.target.value);
            report("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") cancelled.current = true;
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              save();
            }
          }}
          onBlur={(e) => {
            if (cancelled.current) return;
            if (
              e.relatedTarget?.closest(
                "#urlValueHint, select[aria-label='Variable scope']",
              )
            )
              return;
            save();
          }}
        />
        <button
          type="button"
          disabled={busy || readOnly}
          aria-label="Save variable"
          title="Save variable (Enter)"
          onClick={save}
        >
          <Check />
        </button>
      </div>
      {info.missing && (
        <select
          aria-label="Variable scope"
          value={scope}
          onChange={(e) => choose(e.target.value)}
        >
          {group && <option value="Collection">Collection · {group}</option>}
          {env && <option value="Environment">Environment · {env}</option>}
          <option>Global</option>
        </select>
      )}
      {info.shared && <small>Saving updates the shared workspace.</small>}
      {error && <div role="alert">{error}</div>}
    </>
  );
}

export function UrlEditor({
  r,
  env,
  rows,
  path,
  policies,
  manage,
  children,
  readOnly,
  updateVariable,
}) {
  const ref = useRef(null),
    mirror = useRef(null),
    timer = useRef(null),
    hoverTimer = useRef(null),
    hovering = useRef(null);
  const [active, show] = useState(null),
    [list, showList] = useState(false);
  const parts = tokens(r.url);
  const preview = previewValues(rows, r.group, env, path, policies);
  const names = [
    ...new Set(
      [r.url, r.headers, r.body].flatMap((text) =>
        tokens(text || "")
          .filter((p) => p.key)
          .map((p) => p.key),
      ),
    ),
  ];
  const popup = active && preview(active.key);
  const input = () => ref.current.querySelector("input");
  const markers = () => Array.from(mirror.current.querySelectorAll("mark"));
  function sync() {
    mirror.current.scrollLeft = input().scrollLeft;
  }
  function hide() {
    clearTimeout(timer.current);
    clearTimeout(hoverTimer.current);
    hovering.current = null;
    show(null);
    showList(false);
  }
  function later() {
    if (active?.keyboard) return;
    clearTimeout(timer.current);
    clearTimeout(hoverTimer.current);
    hovering.current = null;
    timer.current = setTimeout(() => {
      if (!ref.current?.querySelector(".urlHint:focus-within")) hide();
    }, 180);
  }
  function select(marker, keyboard = false) {
    clearTimeout(timer.current);
    clearTimeout(hoverTimer.current);
    hovering.current = null;
    const rect = marker.getBoundingClientRect(),
      parent = ref.current.getBoundingClientRect();
    const left =
      Math.max(10, Math.min(rect.left, window.innerWidth - 350)) - parent.left;
    show({
      key: marker.dataset.key,
      keyboard,
      left,
      above: parent.bottom > window.innerHeight - 150 && parent.top > 150,
    });
  }
  function point(event) {
    if (event.target !== input()) return;
    if (ref.current.querySelector(".urlHint:focus-within")) return;
    const marker = markers().find((el) => {
      const rect = el.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right;
    });
    if (marker) {
      if (active?.key === marker.dataset.key || hovering.current === marker) return;
      clearTimeout(hoverTimer.current);
      clearTimeout(timer.current);
      hovering.current = marker;
      hoverTimer.current = setTimeout(() => {
        hovering.current = null;
        if (marker.isConnected) select(marker);
      }, 600);
    } else if (active || hovering.current) later();
  }
  function caret(force = false) {
    const pos = input().selectionStart;
    const all = markers();
    const marker =
      all.find(
        (el) =>
          pos >= Number(el.dataset.start) && pos <= Number(el.dataset.end),
      ) ||
      (force && all[0]);
    if (marker) select(marker, force);
    else hide();
  }
  useLayoutEffect(() => {
    sync();
    hide();
  }, [r.url, r.id, r.group, env]);
  useEffect(() => {
    function outside(e) {
      if (
        !ref.current?.contains(e.target) &&
        !ref.current?.querySelector(".urlHint:focus-within")
      )
        hide();
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("resize", hide);
    return () => {
      clearTimeout(timer.current);
      clearTimeout(hoverTimer.current);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", hide);
    };
  }, []);
  function open(key) {
    const info = preview(key);
    hide();
    manage(info);
  }
  return (
    <div
      className="urlEditor"
      ref={ref}
      onPointerMove={point}
      onPointerLeave={later}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) hide();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && active) {
          e.preventDefault();
          input().focus();
          hide();
        }
        if (e.altKey && e.key === "ArrowDown") {
          e.preventDefault();
          caret(true);
        }
      }}
    >
      <div ref={mirror} aria-hidden="true" className="urlMirror">
        {parts.map((p, i) =>
          p.key ? (
            <mark
              key={i}
              data-key={p.key}
              data-start={p.start}
              data-end={p.end}
              style={{ letterSpacing: `${-3 / p.text.length}px` }}
              className={preview(p.key).missing ? "unresolved" : ""}
            >
              {p.text}
            </mark>
          ) : (
            p.text
          ),
        )}
      </div>
      {React.cloneElement(children, {
        onScroll: () => {
          sync();
          // Chromium resets a long input's scroll position when a card
          // button takes focus. Keep that button and its list mounted.
          // A pending scroll event from End can arrive after Alt+Down.
          if (!active?.keyboard && !ref.current.querySelector(".urlHint:focus-within")) hide();
        },
        onClick: () => caret(),
        onFocus: () => caret(),
        onKeyUp: (e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
            caret();
        },
        "aria-keyshortcuts": "Alt+ArrowDown",
        "aria-describedby": active ? "urlValueHint" : undefined,
      })}
      {popup && (
        <div
          className="urlHint"
          role="group"
          aria-label={"Variable " + active.key}
          style={{
            left: active.left,
            ...(active.above ? { bottom: "100%" } : { top: "100%" }),
          }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onFocus={() => clearTimeout(timer.current)}
        >
          <ValueField
            key={JSON.stringify([
              active.key,
              popup.scope,
              popup.target,
              popup.shared,
              popup.raw,
            ])}
            name={active.key}
            info={popup}
            update={updateVariable}
            group={r.group}
            env={env}
            readOnly={readOnly}
            close={hide}
          />
          <div className="urlHintRow">
            <button
              disabled={popup.scope === "Dynamic"}
              onClick={() => open(active.key)}
            >
              <b aria-hidden="true">{popup.scope[0]}</b>
              <span>{popup.scope}</span>
            </button>
            <button aria-expanded={list} onClick={() => showList(!list)}>
              Variables in request <ArrowRight />
            </button>
          </div>
          {list && (
            <div className="urlVariableList">
              {names.map((key) => (
                <button
                  key={key}
                  disabled={preview(key).scope === "Dynamic"}
                  onClick={() => open(key)}
                >
                  <span>{key}</span>
                  <small>{preview(key).scope}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
