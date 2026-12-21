import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  Search,
  Pencil,
  ShieldCheck,
  Settings2,
} from "lucide-react";
import { dynamic, selectRows } from "../lib/variables.js";
import { previewValues, tokens } from "../lib/url-preview.js";
import { ValueField } from "./UrlEditor.jsx";
import "../styles/request-assist.css";

function variableIndex({ rows, r, env, path, policies }) {
  const names = new Set(Object.keys(selectRows(rows, r.group, env)));
  for (const node of path)
    for (const v of policies[node.id]?.variables || [])
      if (!v.disabled) names.add(v.key);
  const preview = previewValues(rows, r.group, env, path, policies);
  const cache = new Map();
  return {
    names: [...names].sort((a, b) =>
      a.localeCompare(b, "en", { sensitivity: "base" }),
    ),
    get(key) {
      if (!cache.has(key)) cache.set(key, preview(key));
      return cache.get(key);
    },
  };
}

function Badge({ scope }) {
  return (
    <span
      aria-hidden="true"
      className={"scopeBadge badge" + scope}
      title={scope}
    >
      {scope === "Unresolved" ? "?" : scope === "Dynamic" ? "$" : scope[0]}
    </span>
  );
}

function anchor(field, pos) {
  const box = field.getBoundingClientRect();
  const style = getComputedStyle(field);
  let left = box.left,
    top = box.bottom;
  if (field.tagName === "TEXTAREA") {
    const mirror = document.createElement("div");
    const marker = document.createElement("span");
    for (const key of [
      "font",
      "lineHeight",
      "letterSpacing",
      "tabSize",
      "whiteSpace",
      "wordBreak",
      "overflowWrap",
      "padding",
    ])
      mirror.style[key] = style[key];
    Object.assign(mirror.style, {
      position: "fixed",
      top: 0,
      left: 0,
      width: field.clientWidth + "px",
      visibility: "hidden",
      pointerEvents: "none",
    });
    mirror.textContent = field.value.slice(0, pos);
    marker.textContent = "\u200b";
    mirror.append(marker);
    document.body.append(mirror);
    left += marker.offsetLeft - field.scrollLeft;
    top = box.top + marker.offsetTop + marker.offsetHeight - field.scrollTop;
    mirror.remove();
  } else if (field.type !== "password") {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = style.font;
    left += Math.max(
      0,
      ctx.measureText(field.value.slice(0, pos)).width +
        parseFloat(style.paddingLeft) -
        field.scrollLeft,
    );
  }
  return {
    left: Math.max(8, Math.min(left, window.innerWidth - 366)),
    ...(top > window.innerHeight - 215 && top > 245
      ? { bottom: window.innerHeight - top + 24 }
      : { top: top + 4 }),
  };
}

function queryAt(field) {
  const pos = field.selectionStart;
  if (pos == null || field.selectionEnd !== pos) return;
  const match = field.value.slice(0, pos).match(/{{\s*([-$\w.]*)$/);
  if (!match) return;
  const suffix = field.value.slice(pos).match(/^[-$\w.]*\s*}}|^}/)?.[0] || "";
  return {
    term: match[1].toLowerCase(),
    start: pos - match[0].length,
    end: pos + suffix.length,
  };
}

export function RequestAssist({ children, className, context, tab }) {
  const [menu, set] = useState(null);
  const list = useRef(null);
  const { r, env } = context;
  useEffect(() => set(null), [r.id, env, tab]);
  useEffect(() => {
    const dismiss = () => set(null);
    window.addEventListener("resize", dismiss);
    return () => window.removeEventListener("resize", dismiss);
  }, []);
  useLayoutEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [menu]);
  function input(e) {
    const field = e.target;
    if (
      e.nativeEvent.isComposing ||
      field.readOnly ||
      !field.matches(
        ".urlEditor > input, .paramsEditor input, .paramsEditor textarea, .request-field input, .editor textarea, .graphql-fields input, .bearerField .tokenInput input",
      ) ||
      field.closest(".tokenCard,.bodySchema,.urlHint") ||
      (field.closest(".editor") &&
        !["Params", "Headers", "Body", "Auth"].includes(tab))
    )
      return set(null);
    const q = queryAt(field);
    if (!q) return set(null);
    const { names, get } = variableIndex(context);
    const choices = names
      .concat(Object.keys(dynamic))
      .filter((k) => k.toLowerCase().includes(q.term))
      .sort(
        (a, b) =>
          Number(b.toLowerCase().startsWith(q.term)) -
          Number(a.toLowerCase().startsWith(q.term)),
      );
    if (!choices.length) return set(null);
    set({ field, choices, get, index: 0, ...q, style: anchor(field, q.start) });
  }
  function choose(key) {
    const { field, start, end } = menu;
    set(null);
    if (document.activeElement !== field || queryAt(field)?.start !== start)
      return;
    const text = "{{" + key + "}}";
    field.setRangeText(text, start, end, "end");
    field.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertReplacementText",
        data: text,
      }),
    );
  }
  function keyboard(e) {
    if (!menu || e.nativeEvent.isComposing || e.target !== menu.field) return;
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      !["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)
    )
      return set(null);
    e.preventDefault();
    e.stopPropagation();
    const { choices, index } = menu;
    if (e.key === "Escape") set(null);
    else if (e.key === "Enter" || e.key === "Tab") choose(choices[index]);
    else
      set({
        ...menu,
        index:
          (index + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
          choices.length,
      });
  }
  return (
    <article
      className={className}
      onInputCapture={input}
      onKeyDownCapture={keyboard}
      onBlurCapture={() => set(null)}
      onPointerDownCapture={(e) => {
        if (!list.current?.contains(e.target)) set(null);
      }}
      onScrollCapture={(e) => {
        if (
          menu &&
          e.target !== menu.field &&
          !list.current?.contains(e.target)
        )
          set(null);
      }}
    >
      {children}
      {menu &&
        createPortal(
          <div
            className="varSuggest"
            role="listbox"
            aria-label="Variable suggestions"
            ref={list}
            style={menu.style}
            onMouseDown={(e) => e.preventDefault()}
          >
            {menu.choices.map((name, i) => {
              const info = menu.get(name);
              return (
                <button
                  type="button"
                  tabIndex={-1}
                  key={name}
                  role="option"
                  aria-label={name + " · " + info.scope}
                  aria-selected={i === menu.index}
                  onClick={() => choose(name)}
                >
                  <Badge scope={info.scope} />
                  <span>{name}</span>
                  <small>{info.masked ? "••••••••" : info.value}</small>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </article>
  );
}

export function VariablePane({
  context,
  auth,
  params,
  readOnly,
  update,
  manage,
}) {
  const { r, env } = context;
  const { names, get } = variableIndex(context);
  const [filter, search] = useState("");
  const [editing, edit] = useState("");
  const used = new Set(
    [
      r.url,
      r.headers,
      r.body,
      ...params.map((v) => v.value),
      ...Object.values(auth || {}),
    ].flatMap((s) =>
      tokens(String(s ?? ""))
        .filter((x) => x.key)
        .map((x) => x.key),
    ),
  );
  const matches = (k) => k.toLowerCase().includes(filter.trim().toLowerCase());
  const groups = [
    ["Variables in request", [...used]],
    ...["Environment", "Folder", "Collection", "Global"].map((scope) => [
      scope,
      names.filter((k) => !used.has(k) && get(k).scope === scope),
    ]),
  ];
  return (
    <div
      className="varPane"
      onKeyDown={(e) => {
        if (e.key === "Escape" && editing) {
          e.stopPropagation();
          edit("");
        }
      }}
    >
      <label className="varSearch">
        <Search />
        <input
          autoFocus
          aria-label="Search variables"
          placeholder="Search variables"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="varGroups">
        {groups.map(([title, keys]) => {
          const filtered = keys.filter(matches);
          if (!filtered.length && title !== "Variables in request") return null;
          return (
            <details key={title} open>
              <summary>
                <ChevronRight />
                {title}
                <small>{filtered.length}</small>
              </summary>
              {!filtered.length && (
                <p>
                  {filter
                    ? "No matching request variables"
                    : "Type {{ in a request to insert a variable."}
                </p>
              )}
              {filtered.map((name) => {
                const info = get(name);
                const editable = info.editable && !readOnly;
                return (
                  <div className="quickValue" key={name}>
                    <button
                      disabled={info.scope === "Dynamic"}
                      className="varIdentity"
                      title={"Manage " + info.scope + " variables"}
                      onClick={() => manage(info)}
                    >
                      <Badge scope={info.scope} />
                      <span>{name}</span>
                      <small>{info.scope}</small>
                    </button>
                    {editing === name && editable ? (
                      <ValueField
                        startEditing
                        name={name}
                        info={info}
                        update={update}
                        env={env}
                        group={r.group}
                        close={() => edit("")}
                      />
                    ) : (
                      <button
                        className={
                          "varShown" + (info.missing ? " varMissing" : "")
                        }
                        disabled={info.scope === "Dynamic"}
                        aria-label={(editable ? "Edit " : "Manage ") + name}
                        onClick={() => (editable ? edit(name) : manage(info))}
                      >
                        <span>{info.masked ? "••••••••" : info.value}</span>
                        {info.masked ? (
                          <ShieldCheck />
                        ) : editable ? (
                          <Pencil />
                        ) : null}
                      </button>
                    )}
                  </div>
                );
              })}
            </details>
          );
        })}
      </div>
      <button
        className="outline"
        onClick={() => manage({ scope: "Environment" })}
      >
        <Settings2 />
        Manage variables
      </button>
    </div>
  );
}
