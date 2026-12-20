import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { previewValues, tokens } from "./url-preview.js";
import "./url-editor.css";

export function UrlEditor({ r, env, rows, path, policies, manage, children }) {
  const ref = useRef(null),
    mirror = useRef(null),
    timer = useRef(null);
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
    show(null);
    showList(false);
  }
  function later() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!ref.current?.querySelector(".urlHint:focus-within")) hide();
    }, 180);
  }
  function select(marker) {
    clearTimeout(timer.current);
    const rect = marker.getBoundingClientRect(),
      parent = ref.current.getBoundingClientRect();
    const left =
      Math.max(10, Math.min(rect.left, window.innerWidth - 350)) - parent.left;
    show({
      key: marker.dataset.key,
      left,
      above: parent.bottom > window.innerHeight - 150 && parent.top > 150,
    });
  }
  function point(event) {
    if (event.target !== input()) return;
    const marker = markers().find((el) => {
      const rect = el.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right;
    });
    if (marker) select(marker);
    else if (active) later();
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
    if (marker) select(marker);
    else hide();
  }
  useLayoutEffect(() => {
    sync();
    hide();
  }, [r.url, r.id]);
  useEffect(() => {
    function outside(e) {
      if (!ref.current?.contains(e.target)) hide();
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("resize", hide);
    return () => {
      clearTimeout(timer.current);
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
          if (!ref.current.querySelector(".urlHint:focus-within")) hide();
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
          <div id="urlValueHint" aria-live="polite">
            <span>{popup.value}</span>
            {popup.masked && <ShieldCheck aria-label="Private value" />}
          </div>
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
