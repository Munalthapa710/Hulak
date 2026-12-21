import { checkRows } from "../src/lib/variables.js";
import { organize } from "../src/lib/collections.js";
import {
  check,
  endpoint,
  hash,
  read,
  remember,
  session,
  token,
  write,
} from "../lib/storage.js";
import { stream, publish } from "../lib/events.js";
import { invite, accept } from "../lib/invite.js";
import { reviews } from "../lib/reviews.js";
import {
  revision,
  snapshot,
  overview,
  collaborate,
  log,
} from "../lib/collaboration.js";
export default endpoint(async (req, res) => {
  const action = req.query.action;
  const create = req.method === "POST" && !action;
  const id = create ? token() : req.query.id;
  check(
    typeof id === "string" && /^[a-f0-9]{64}$/.test(id),
    400,
    "Invalid workspace.",
  );
  const path = "teams/" + id + ".json";
  const [user, record] = await Promise.all([
    session(req),
    create ? null : read(path),
  ]);
  if (create || action === "invite" || action === "accept")
    check(user, 401, "Log in to continue.");
  const account = user && hash(user.data.email);
  const data = create
    ? {
        name: String(req.body.name || "Team workspace").slice(0, 64),
        members: { [account]: "owner" },
        labels: { [account]: user.data.email },
        modified: Date.now(),
        author: user.data.email,
        invites: {},
      }
    : record?.data;
  check(data, 404, "Workspace not found.");
  if (action === "accept" && req.method === "POST") {
    await accept(req, user, record, id, path);
    await publish(id);
    return res.json({ id });
  }
  const key = req.headers.authorization?.split(" ")[1];
  const legacy = data.read && key && /^[a-f0-9]{64}$/.test(key);
  const role =
    data.members?.[account] ||
    (legacy &&
      (hash(key) === id
        ? "editor"
        : hash(key) === data.read
          ? "viewer"
          : null));
  check(
    role,
    user || key ? 403 : 401,
    user ? "Access denied." : "Log in with a member account.",
  );
  if (action === "invite" && req.method === "POST") {
    check(role === "owner", 403, "Only owners can invite members.");
    await invite(req, user, record, id, path);
    await publish(id);
    return res.json({ sent: true });
  }
  if (action === "reviews")
    return reviews({ req, res, user, role, id, record, path });
  if (action && action !== "stream")
    return collaborate({ req, res, user, role, id, record, path, action });
  if (req.method === "GET") {
    if (action === "stream") return stream(res, id, record.etag);
    return res.json({
      doc: data.doc,
      social: data.members ? overview(data, role) : null,
      version: revision(data.doc),
      role,
      name: data.name,
      viewer: legacy && role === "editor" ? hash("view" + key) : null,
    });
  }
  check(role !== "viewer", 403, "View only");
  check(create || req.method === "PUT", 405, "Invalid method.");
  if (!create)
    check(
      revision(data.doc) === req.body?.version,
      409,
      "Another member saved first. Export your draft before reloading.",
    );
  const items = req.body?.doc?.items;
  check(
    Array.isArray(items) &&
      items.length &&
      items.every((r) =>
        [
          "id",
          "name",
          "group",
          "url",
          "method",
          "headers",
          "body",
          "note",
          "expected",
        ].every((k) => typeof r?.[k] === "string"),
      ),
    400,
    "Invalid request list.",
  );
  const variables = req.body.doc.variables ?? record?.data.doc.variables ?? [];
  try {
    checkRows(variables, true);
  } catch (e) {
    check(false, 400, e.message);
  }
  const actor = user?.data.email || "Link editor";
  const old = data.doc;
  const nextDoc = {
    items,
    variables: variables.map(({ scope, target, key, value, enabled }) => ({
      scope,
      target,
      key,
      value,
      enabled,
    })),
  };
  if (req.body.doc.layout !== undefined) {
    try {
      const normalized = organize(items, req.body.doc.layout);
      nextDoc.layout = normalized.layout;
      nextDoc.items = normalized.items;
    } catch {
      check(false, 400, "Invalid collection layout.");
    }
  } else if (old?.layout) {
    // A legacy client saving request fields must not discard the folders.
    const normalized = organize(items, old.layout);
    nextDoc.layout = normalized.layout;
    nextDoc.items = normalized.items;
  }
  check(
    Buffer.byteLength(JSON.stringify(nextDoc)) <= 500000,
    413,
    "Workspace exceeds 500 KB.",
  );
  if (data.members && (!old || revision(old) !== revision(nextDoc))) {
    snapshot(data, actor);
    log(data, actor, old ? "Saved workspace" : "Created workspace");
  }
  data.doc = nextDoc;
  await write(path, data, record?.etag);
  if (create) await remember(user, id, data.name);
  else await publish(id);
  return res.json({ id, version: revision(data.doc) });
});
