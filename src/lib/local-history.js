import { useEffect, useRef, useState } from "react";
import { confirmDialog } from "./dialogs.js";
import { sensitive } from "./core.js";
import { headerRows } from "./request-fields.js";

let pending;
function database() {
  if (!pending)
    pending = new Promise((resolve, reject) => {
      const request = indexedDB.open("relay-local-history", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("workspaces");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  return pending;
}
async function record(key, data) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "workspaces",
      data === undefined ? "readonly" : "readwrite",
    );
    const store = tx.objectStore("workspaces");
    const change =
      data === undefined
        ? store.get(key)
        : data === null
          ? store.delete(key)
          : store.put(data, key);
    tx.oncomplete = () => resolve(change.result);
    tx.onabort = () => reject(tx.error);
  });
}
function storedData(history, snapshots, examples) {
  return {
    history: history.filter(
      (x) => !x.sessionOnly && !headerRows(x.template).some((h) => sensitive(h.key)),
    ),
    snapshots: snapshots.filter((x) => !x.data.sessionOnly),
    examples: Object.fromEntries(
      Object.entries(examples).map(([id, list]) => [
        id,
        list.filter((x) => !x.sessionOnly),
      ]),
    ),
  };
}
export function useLocalHistory(
  key,
  allowed,
  { history, H, snapshots, setSnapshots, examples, Examples },
  toast,
) {
  const [remember, setRemember] = useState(false),
    [ready, setReady] = useState(false);
  const enabled = useRef(false);
  const flag = key + ":remember-history";
  useEffect(() => {
    let active = true;
    enabled.current = false;
    setReady(false);
    setRemember(false);
    if (!allowed) return;
    if (localStorage.getItem(flag) !== "on") {
      setReady(true);
      return;
    }
    record(key)
      .then((data) => {
        if (!active) return;
        if (data) {
          H((prev) => [...prev, ...data.history].slice(0, 50));
          setSnapshots((prev) => [...prev, ...data.snapshots].slice(0, 20));
          Examples((prev) => ({ ...data.examples, ...prev }));
        }
        enabled.current = true;
        setRemember(true);
      })
      .catch(() => {
        if (active) toast("Could not restore local history.");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [key, allowed]);
  useEffect(() => {
    if (!ready || !allowed || !remember || !enabled.current) return;
    record(key, storedData(history, snapshots, examples)).catch(() =>
      toast("Unable to save history. Check browser storage space."),
    );
  }, [remember, ready, allowed, history, examples, snapshots, key]);
  async function clear() {
    // Finish the IndexedDB transaction before showing an empty history. A
    // reload immediately after clearing must not bring old responses back.
    if (enabled.current && allowed) {
      try {
        await record(key, storedData([], [], examples));
      } catch {
        toast("Unable to clear history. Check browser storage and try again.");
        return false;
      }
    }
    H((current) => current.filter((item) => !history.includes(item)));
    setSnapshots((current) => current.filter((item) => !snapshots.includes(item)));
    return true;
  }
  async function toggle() {
    if (!ready || !allowed) return;
    const next = !remember;
    if (
      next &&
      !(await confirmDialog(
        "Keep request templates, response bodies and examples on this device after reload? These can include private API data and are stored unencrypted in this browser. Vault requests stay session-only.",
      ))
    )
      return;
    try {
      if (next) localStorage.setItem(flag, "on");
      else localStorage.removeItem(flag);
      enabled.current = next;
      setRemember(next);
      if (!next) await record(key, null);
      toast(
        next
          ? "Local history enabled"
          : "Saved history and examples removed from this device",
      );
    } catch {
      toast("Could not update browser storage. Check site permissions.");
    }
  }
  return { remember, ready, toggle, clear, canClear: !allowed || ready };
}
