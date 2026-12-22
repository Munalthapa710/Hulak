import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownAZ,
  ArrowDownZA,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  FolderPlus,
  FolderOpen,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
  Star,
  Trash2,
} from "lucide-react";

export function CollectionMenu({
  point,
  name,
  entry,
  item,
  readOnly,
  searching,
  starred,
  close,
  action,
  canDuplicate,
  canConfigure,
}) {
  const menu = useRef(null);
  useLayoutEffect(() => {
    const el = menu.current;
    const rect = el.getBoundingClientRect();
    el.style.left =
      Math.max(6, Math.min(point.x, innerWidth - rect.width - 6)) + "px";
    el.style.top =
      Math.max(6, Math.min(point.y, innerHeight - rect.height - 6)) + "px";
    el.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e) => {
      if (!el.contains(e.target)) close(false);
    };
    const dismiss = () => close(false);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", outside, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [point]);
  function navigate(e) {
    const buttons = Array.from(menu.current.querySelectorAll("button"));
    const current = buttons.indexOf(document.activeElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      close(true);
      return;
    }
    const index = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      Home: 0,
      End: buttons.length - 1,
    }[e.key];
    if (typeof index !== "number") return;
    e.preventDefault();
    buttons[(index + buttons.length) % buttons.length].focus();
  }
  const choice = (id, Icon, label, shortcut) => (
    <button
      role="menuitem"
      tabIndex={-1}
      type="button"
      className={id === "delete" ? "treeDelete" : undefined}
      onClick={() => action(id)}
    >
      <Icon aria-hidden="true" />
      {label}
      {shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}
    </button>
  );
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={"Actions for " + name}
      className="treeMenu"
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={navigate}
    >
      {item ? (
        <>
          {choice("open", FolderOpen, "Open request")}
          {choice(
            "star",
            Star,
            starred ? "Remove from favorites" : "Add to favorites",
          )}
        </>
      ) : (
        <>
          {!readOnly && choice("add", Plus, "Add request")}
          {!readOnly && choice("folder", FolderPlus, "Add folder")}
          {!searching && (
            <>
              {choice("expand", ChevronsUpDown, "Expand all")}
              {choice("collapse", ChevronsDownUp, "Collapse all")}
            </>
          )}
          {!readOnly && !searching && entry.node.children.length > 1 && (
            <>
              <hr role="separator" />
              {choice("asc", ArrowDownAZ, "Sort A to Z")}
              {choice("desc", ArrowDownZA, "Sort Z to A")}
            </>
          )}
        </>
      )}
      {!readOnly && (
        <>
          <hr role="separator" />
          {entry.parent && choice("rename", Pencil, "Rename", "F2")}
          {item && choice("folder", FolderPlus, "Move into new folder")}
          {item &&
            canDuplicate &&
            choice("duplicate", Copy, "Duplicate", "Ctrl D")}
          {!item &&
            canConfigure &&
            choice(
              "settings",
              Settings2,
              entry.parent ? "Folder settings" : "Collection authorization",
            )}
          {choice("organize", SlidersHorizontal, "Organize and reorder")}
        </>
      )}
      {!entry.parent &&
        entry.count > 0 &&
        choice("export", Download, "Export collection")}
      {!readOnly && (
        <>
          <hr role="separator" />
          {choice(
            "delete",
            Trash2,
            item
              ? "Delete request"
              : entry.parent
                ? "Delete folder"
                : "Delete collection",
          )}
        </>
      )}
    </div>,
    document.body,
  );
}
