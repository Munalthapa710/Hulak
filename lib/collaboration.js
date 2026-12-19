import { check, read, write, hash, token } from "./storage.js";
import { publish } from "./events.js";
export const revision = (doc) => hash(JSON.stringify(doc));
export function log(data, actor, action) {
  data.log = [{ actor, action, at: Date.now() }, ...(data.log || [])].slice(
    0,
    80,
  );
}
export function snapshot(data, actor) {
  if (!data.doc) return;
  const previous = {
    id: token(),
    at: data.modified || Date.now(),
    actor: data.author || "Workspace",
    doc: data.doc,
  };
  const entries = [previous, ...(data.history || [])];
  let bytes = 0;
  data.history = [];
  for (const entry of entries.slice(0, 15)) {
    bytes += Buffer.byteLength(JSON.stringify(entry));
    if (bytes > 1250000) break;
    data.history.push(entry);
  }
  data.modified = Date.now();
  data.author = actor;
}
export function overview(data, role) {
  return {
    comments: data.comments || [],
    history: (data.history || []).map(({ doc, ...rest }) => ({
      ...rest,
      count: doc.items.length,
    })),
    log: data.log || [],
    modified: data.modified,
    author: data.author,
    people:
      role === "owner"
        ? Object.entries(data.members || {}).map(([account, role]) => ({
            account,
            role,
            email: data.labels?.[account] || null,
          }))
        : [],
    pending:
      role === "owner"
        ? Object.entries(data.invites || {})
            .filter(([, v]) => v.until > Date.now())
            .map(([id, v]) => ({
              id,
              email: v.email,
              role: v.role,
              until: v.until,
            }))
        : [],
  };
}
export async function collaborate({
  req,
  res,
  user,
  role,
  id,
  record,
  path,
  action,
}) {
  const data = record.data;
  check(user && data.members?.[hash(user.data.email)], 403, "Members only.");
  const actor = user.data.email,
    body = req.body || {};
  if (action === "members" && req.method === "GET") {
    check(role === "owner", 403, "Only the owner can manage access.");
    const people = overview(data, role).people;
    for (const member of people)
      if (!member.email)
        member.email =
          (await read("accounts/" + member.account + ".json"))?.data.email ||
          "Member";
    return res.json({ people });
  }
  if (action === "revision" && req.method === "GET") {
    const entry = data.history?.find((v) => v.id === req.query.revision);
    check(entry, 404, "Revision no longer available.");
    return res.json({ entry });
  }
  check(req.method === "POST", 405, "POST required.");
  let removed;
  if (action === "comment") {
    const { requestId, text, replyTo } = body;
    check(
      data.doc.items.some((i) => i.id === requestId),
      400,
      "Save this request before commenting.",
    );
    check(
      typeof text === "string" && text.trim() && text.length <= 1500,
      400,
      "Write a comment under 1500 characters.",
    );
    const comments = data.comments || [];
    if (replyTo)
      check(
        comments.some(
          (c) =>
            c.id === replyTo &&
            c.requestId === requestId &&
            !c.replyTo &&
            !c.resolved,
        ),
        409,
        "Thread unavailable.",
      );
    check(
      comments.length < 300,
      409,
      "Comment limit reached. Remove old discussions.",
    );
    data.comments = [
      ...comments,
      {
        id: token(),
        requestId,
        text: text.trim(),
        by: actor,
        at: Date.now(),
        replyTo: replyTo || null,
      },
    ];
    log(data, actor, replyTo ? "Replied to a comment" : "Added a comment");
  } else if (["resolve", "delete-comment"].includes(action)) {
    const c = data.comments?.find((v) => v.id === body.commentId);
    check(c, 404, "Comment unavailable.");
    check(
      c.by === actor ||
        role === "owner" ||
        (action === "resolve" && role === "editor"),
      403,
      "Not permitted.",
    );
    if (action === "resolve") {
      c.resolved = !c.resolved;
      log(data, actor, c.resolved ? "Resolved a thread" : "Reopened a thread");
    } else {
      data.comments = data.comments.filter(
        (x) => x.id !== c.id && x.replyTo !== c.id,
      );
      log(data, actor, "Removed a comment");
    }
  } else if (action === "restore") {
    check(role !== "viewer", 403, "View only.");
    check(
      body.version === revision(data.doc),
      409,
      "The workspace has changed. Refresh before restoring.",
    );
    const entry = data.history?.find((v) => v.id === body.revision);
    check(entry, 404, "Revision unavailable.");
    snapshot(data, actor);
    data.doc = entry.doc;
    log(data, actor, "Restored a workspace version");
  } else {
    check(role === "owner", 403, "Only the owner can manage access.");
    if (action === "cancel-invite") {
      check(
        Object.hasOwn(data.invites || {}, body.inviteId),
        404,
        "Invitation unavailable.",
      );
      delete data.invites[body.inviteId];
      log(data, actor, "Cancelled an invitation");
    } else {
      const { account, access } = body;
      check(
        action === "access" &&
          typeof account === "string" &&
          Object.hasOwn(data.members, account) &&
          data.members[account] !== "owner" &&
          ["editor", "viewer", "remove"].includes(access),
        400,
        "Invalid role change.",
      );
      if (access === "remove") {
        delete data.members[account];
        if (data.labels) delete data.labels[account];
        removed = account;
      } else data.members[account] = access;
      log(
        data,
        actor,
        removed ? "Removed a member" : "Changed member role to " + access,
      );
    }
  }
  await write(path, data, record.etag);
  await publish(id);
  if (removed) {
    const accountPath = "accounts/" + removed + ".json";
    try {
      const account = await read(accountPath);
      if (account) {
        delete account.data.teams[id];
        await write(accountPath, account.data, account.etag);
      }
    } catch {
      /* Workspace membership remains authoritative. */
    }
  }
  return res.json({
    ok: true,
    version: revision(data.doc),
    social: overview(data, role),
  });
}
