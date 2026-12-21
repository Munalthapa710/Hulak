import React, { useEffect, useId, useRef, useState } from "react";
import {
  ChartNoAxesCombined,
  CircleCheck,
  Ellipsis,
  FlaskConical,
} from "lucide-react";

// Native popovers escape both the toolbar's and the editor's scroll areas.
export function EditorMenu({
  label,
  icon,
  disabled,
  children,
  className = "",
}) {
  const trigger = useRef(null);
  const menu = useRef(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  function place() {
    const box = trigger.current.getBoundingClientRect();
    const el = menu.current;
    const left = Math.max(
      6,
      Math.min(box.right, innerWidth - 6) - el.offsetWidth,
    );
    const above =
      innerHeight - box.bottom < el.offsetHeight + 8 &&
      box.top > innerHeight - box.bottom;
    el.style.left = left + "px";
    el.style.top =
      Math.max(
        6,
        Math.min(
          innerHeight - el.offsetHeight - 6,
          above ? box.top - el.offsetHeight - 4 : box.bottom + 4,
        ),
      ) + "px";
  }
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [open]);

  function move(e) {
    if (e.target.closest("select")) return;
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    if (!menu.current.matches(":popover-open")) menu.current.showPopover();
    const choices = [...menu.current.querySelectorAll("button:enabled")];
    const index = choices.indexOf(document.activeElement);
    const down = e.key === "ArrowDown";
    const next =
      e.key === "Home" || e.key === "End" || index === -1
        ? e.key === "Home" || down
          ? 0
          : choices.length - 1
        : (index + (down ? 1 : -1) + choices.length) % choices.length;
    choices[next]?.focus();
  }
  return (
    <>
      <button
        type="button"
        ref={trigger}
        popoverTarget={id}
        className={"editorMenuToggle " + className}
        title={label}
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onKeyDown={move}
      >
        {icon ?? <Ellipsis />}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        onKeyDown={move}
        className="editorMenu"
        onToggle={(e) => {
          setOpen(e.newState === "open");
          if (e.newState === "open") place();
        }}
        onClickCapture={(e) => {
          if (e.target.closest("button:enabled")) menu.current.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}

export function ResponseActions({ send, inspect, writeTests }) {
  const pane = useRef(null);
  async function run(action) {
    const node = pane.current?.closest("[data-request]");
    const result = await send();
    // The response replaces these controls. Ignore navigation to another tab.
    if (result?.hasResponse && node?.isConnected) action(result);
  }
  return (
    <div className="responseStart" ref={pane}>
      <button onClick={send}>
        <CircleCheck /> Send + Get a successful response
      </button>
      <button onClick={() => run(inspect)}>
        <ChartNoAxesCombined /> Send + Visualize response
      </button>
      <button onClick={() => run(writeTests)}>
        <FlaskConical /> Send + Write tests
      </button>
    </div>
  );
}
