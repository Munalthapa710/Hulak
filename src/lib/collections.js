// A folder contains ordered folder objects and request ID strings. Requests
// remain in the flat list used by the runner, scripts and older workspaces.
export const folder = (name) => ({
  id: "folder:" + crypto.randomUUID(),
  name,
  children: [],
});
export const nodeId = (node) => (typeof node === "string" ? node : node.id);
export const maxDepth = 100;

// A tree operation commits membership, order and explicit renames, never the
// unfinished contents of an existing tab (including an unsaved cURL import).
export function treeSnapshot(base, before, next) {
  const original = new Map(base.items.map((i) => [i.id, i]));
  const drafts = new Map(before.items.map((i) => [i.id, i]));
  const items = [];
  for (const item of next.items) {
    const draft = drafts.get(item.id);
    const saved = original.get(item.id);
    if (!draft) items.push(item);
    else if (saved) {
      const name = draft.name !== item.name ? item.name : saved.name;
      items.push(name === saved.name && item.group === saved.group
        ? saved
        : { ...saved, name, group: item.group });
    }
  }
  const tree = organize(items, next.layout);
  const policies = {};
  for (const { id, node } of entries(tree.layout)) {
    const source = typeof node === "string" && drafts.has(id)
      ? base.policies
      : next.policies;
    if (Object.hasOwn(source, id)) policies[id] = source[id];
  }
  return { ...tree, policies };
}

// Apply only the active tab to the last committed tree.
export function tabSnapshot(base, current, request) {
  const path = entries(current.layout).find(
    (e) => e.id === request.id,
  )?.parents;
  if (!path?.length) throw Error("Select a request to save.");
  const layout = structuredClone(base.layout);
  const saved = entries(layout);
  const original = saved.find((e) => e.id === request.id);
  if (original && original.parent.id !== path.at(-1).id)
    throw Error("Request location changed. Check its folder and try again.");
  let list = layout;
  const policies = { ...base.policies };
  for (const folder of path) {
    let target = list.find((x) => x.id === folder.id);
    if (!target) {
      if (
        saved.some((x) => x.id === folder.id) ||
        (list === layout && layout.some((x) => x.name === folder.name))
      )
        throw Error("Folder conflict. Check the collection and try again.");
      target = { ...folder, children: [] };
      list.push(target);
      if (current.policies?.[folder.id])
        policies[folder.id] = current.policies[folder.id];
    }
    if (target.name !== folder.name)
      throw Error("Folder name changed. Check the collection and try again.");
    list = target.children;
  }
  if (!original) list.push(request.id);
  if (current.policies?.[request.id])
    policies[request.id] = current.policies[request.id];
  else delete policies[request.id];
  const items = [...base.items.filter((x) => x.id !== request.id), request];
  return { ...organize(items, layout), policies };
}

export function entries(layout) {
  const result = [];
  function visit(list, parents) {
    let count = 0;
    list.forEach((node, index) => {
      const entry = {
        node,
        id: nodeId(node),
        parents,
        index,
        list,
        parent: parents.at(-1),
        depth: parents.length,
      };
      result.push(entry);
      entry.count =
        typeof node === "string" ? 1 : visit(node.children, [...parents, node]);
      count += entry.count;
    });
    return count;
  }
  visit(layout, []);
  return result;
}

// Reconcile after legacy loads, adds, deletes, and collection changes. Never
// infer parentage from a display name or discard a request missing from a tree.
export function organize(items, layout = []) {
  const requests = new Map(items.map((r) => [r.id, r]));
  if (requests.size !== items.length)
    throw Error("Duplicate request ID in workspace.");
  const used = new Set(),
    roots = new Map(),
    found = new Set();
  function clean(nodes, group, depth) {
    if (!Array.isArray(nodes) || depth > maxDepth + 1)
      throw Error("Invalid folder depth or contents.");
    const out = [];
    for (const node of nodes) {
      if (typeof node === "string") {
        if (depth && !found.has(node) && requests.get(node)?.group === group) {
          found.add(node);
          out.push(node);
        }
        continue;
      }
      if (
        !node ||
        typeof node.id !== "string" ||
        !node.id.startsWith("folder:") ||
        used.has(node.id) ||
        requests.has(node.id) ||
        typeof node.name !== "string" ||
        !node.name.trim()
      )
        throw Error("Invalid or duplicate folder.");
      used.add(node.id);
      const copy = {
        ...node,
        children: clean(node.children, group ?? node.name, depth + 1),
      };
      if (!depth) {
        if (roots.has(copy.name)) throw Error("Duplicate collection name.");
        roots.set(copy.name, copy);
      }
      out.push(copy);
    }
    return out;
  }
  const tree = clean(layout, undefined, 0);
  for (const r of items) {
    if (found.has(r.id)) continue;
    if (!roots.has(r.group)) {
      const root = folder(r.group);
      tree.push(root);
      roots.set(r.group, root);
    }
    roots.get(r.group).children.push(r.id);
  }
  return {
    layout: tree,
    items: entries(tree)
      .filter((e) => typeof e.node === "string")
      .map((e) => requests.get(e.id)),
  };
}

export function loadWorkspace(stored, legacy, defaults) {
  if (!stored) return organize(legacy ? JSON.parse(legacy) : defaults);
  const doc = JSON.parse(stored);
  if (
    doc.version !== 2 ||
    !Array.isArray(doc.items) ||
    !Array.isArray(doc.layout)
  )
    throw Error("Unsupported workspace format.");
  return {
    ...organize(doc.items, doc.layout),
    ...(doc.policies && { policies: doc.policies }),
  };
}

export function addFolder(doc, parentId, name) {
  const layout = structuredClone(doc.layout);
  const target = entries(layout).find((e) => e.id === parentId);
  if (!target || target.depth > maxDepth || (target.node.children && target.depth === maxDepth))
    throw Error("Choose a folder below the depth limit.");
  if (!name.trim()) throw Error("Enter a folder name.");
  const next = folder(name.trim());
  if (typeof target.node === "string") {
    // Wrap a request in place so runner and export order stay unchanged.
    next.children.push(target.node);
    target.list[target.index] = next;
  } else target.node.children.push(next);
  return { ...doc, layout };
}

// Request IDs and folder IDs are stable across renames. Collection names also
// identify variable scopes, so changing those requires a workspace migration.
export function renameEntry(doc, id, value) {
  const name = value.trim();
  if (!name) throw Error("Enter a name.");
  const layout = structuredClone(doc.layout);
  const entry = entries(layout).find((e) => e.id === id);
  if (!entry?.parent) throw Error("Select a folder or request.");
  if (typeof entry.node === "string")
    return {
      ...doc,
      items: doc.items.map((item) =>
        item.id === id ? { ...item, name } : item,
      ),
    };
  entry.node.name = name;
  return { ...doc, layout };
}

export function sortChildren(doc, id, descending = false) {
  const layout = structuredClone(doc.layout);
  const folder = entries(layout).find((e) => e.id === id)?.node;
  if (!folder?.children) throw Error("Select a collection or folder.");
  const names = new Map(doc.items.map((item) => [item.id, item.name]));
  const label = (node) =>
    typeof node === "string" ? names.get(node) : node.name;
  const collator = new Intl.Collator("en", {
    numeric: true,
    sensitivity: "base",
  });
  folder.children.sort(
    (a, b) => (descending ? -1 : 1) * collator.compare(label(a), label(b)),
  );
  // The collection runner and export must use the same order as the sidebar.
  return { ...doc, ...organize(doc.items, layout) };
}

export function disclose(nodes, collapsed, close, branchId) {
  const next = new Set(collapsed);
  for (const entry of nodes) {
    if (!entry.node.children) continue;
    if (
      branchId &&
      entry.id !== branchId &&
      !entry.parents.some((p) => p.id === branchId)
    )
      continue;
    if (close) next.add(entry.id);
    else next.delete(entry.id);
  }
  return [...next];
}

// Index is a position in the destination AFTER removal. A null parent is
// reserved for reordering whole collections.
export function moveNode(doc, id, parentId, index) {
  const layout = structuredClone(doc.layout);
  const flat = entries(layout);
  const source = flat.find((e) => e.id === id);
  const target = flat.find((e) => e.id === parentId);
  if (
    !source ||
    (parentId !== null && !target?.node.children) ||
    !source.parent !== (parentId === null)
  )
    throw Error("Invalid destination.");
  if (parentId === id || target?.parents.some((p) => p.id === id))
    throw Error("A folder cannot contain itself.");
  const children = target ? target.node.children : layout;
  source.list.splice(source.index, 1);
  const position = index ?? children.length;
  if (!Number.isInteger(position) || position < 0 || position > children.length)
    throw Error("Invalid position.");
  children.splice(position, 0, source.node);
  const requests = new Map(doc.items.map((r) => [r.id, r]));
  const items = [];
  for (const e of entries(layout)) {
    if (typeof e.node !== "string") {
      if (e.depth > maxDepth) throw Error("Folder depth limit exceeded.");
      continue;
    }
    const r = requests.get(e.id),
      group = e.parents[0].name;
    items.push(group === r.group ? r : { ...r, group });
  }
  return { items, layout };
}

export function dropPosition(layout, id, targetId, edge) {
  const flat = entries(layout);
  const source = flat.find((e) => e.id === id),
    target = flat.find((e) => e.id === targetId);
  if (!source || !target || source === target)
    throw Error("Choose another destination.");
  if (edge === "inside") return [targetId, undefined];
  const offset =
    source.list === target.list && source.index < target.index ? 1 : 0;
  return [
    target.parent?.id ?? null,
    target.index + (edge === "after" ? 1 : 0) - offset,
  ];
}
