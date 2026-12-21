import { check, hash, token, write } from "./storage.js";
import { log, revision, snapshot } from "./collaboration.js";
import { publish } from "./events.js";
import { composerMethod } from "../src/lib/http-method.js";
import { pathParamsFor } from "../src/lib/path-params.js";

const fields = ["name", "method", "url", "headers", "body", "expected", "note"];
function text(value, max) {
  check(
    typeof value === "string" && value.trim() && value.length <= max,
    400,
    "Missing or oversized review text.",
  );
  return value.trim();
}
function newReview(data, actor, body) {
  check(
    body.version === revision(data.doc),
    409,
    "Workspace changed. Start a fresh fork to review the latest requests.",
  );
  const { changes } = body;
  check(
    Array.isArray(changes) && changes.length && changes.length <= 100,
    400,
    "Change between 1 and 100 requests.",
  );
  const seen = new Set();
  const patches = changes.map((change) => {
    const matches = data.doc.items.filter((i) => i.id === change?.id);
    check(
      matches.length === 1 && !seen.has(change.id),
      400,
      "Missing or duplicate request.",
    );
    const original = matches[0];
    seen.add(original.id);
    const props = Object.entries(change.values || {});
    check(
      props.length &&
        props.every(
          ([k, v]) =>
            fields.includes(k) && typeof v === "string" && v !== original[k],
        ),
      400,
      "Invalid or unchanged fields.",
    );
    if (change.values.method !== undefined)
      check(composerMethod(change.values.method), 400, "Invalid method.");
    if (change.values.name !== undefined) text(change.values.name, 250);
    return {
      id: original.id,
      name: original.name,
      group: original.group,
      base: revision(original),
      fields: props.map(([key, value]) => ({
        key,
        from: original[key],
        to: value,
      })),
    };
  });
  check(
    patches.every((p) => p.group === patches[0].group),
    400,
    "Choose one collection.",
  );
  const review = {
    id: token(),
    author: actor,
    at: Date.now(),
    status: "Open",
    title: text(body.title, 120),
    group: patches[0].group,
    patches,
    notes: [],
  };
  check(
    Buffer.byteLength(JSON.stringify(review)) <= 100000,
    413,
    "Each pull request must fit within 100 KB.",
  );
  return review;
}
function conflicts(doc, review) {
  return review.patches
    .filter((p) => {
      const found = doc.items.filter((i) => i.id === p.id);
      return found.length !== 1 || revision(found[0]) !== p.base;
    })
    .map((p) => p.name);
}
export async function reviews({ req, res, user, role, id, record, path }) {
  const data = record.data;
  check(user && data.members?.[hash(user.data.email)], 403, "Members only.");
  const actor = user.data.email;
  const list = (data.reviews ??= []);
  const respond = () =>
    res.json({
      reviews: list.map((r) => ({
        ...r,
        conflicts: r.status === "Open" ? conflicts(data.doc, r) : [],
      })),
      version: revision(data.doc),
    });
  if (req.method === "GET") return respond();
  check(req.method === "POST", 405, "POST required.");
  const body = req.body || {};
  const { op } = body;
  const editor = role === "editor" || role === "owner";
  if (op === "open") {
    check(editor, 403, "Editor access required.");
    check(
      list.filter((r) => r.status === "Open").length < 12,
      409,
      "Close an open review first.",
    );
    list.unshift(newReview(data, actor, body));
    log(data, actor, "Opened a pull request");
  } else {
    const review = list.find((r) => r.id === body.reviewId);
    check(review, 404, "Review not found.");
    check(review.status === "Open", 409, "Review already completed.");
    if (op === "comment") {
      check(review.notes.length < 30, 409, "Review discussion full.");
      review.notes.push({
        author: actor,
        at: Date.now(),
        message: text(body.message, 1000),
      });
      log(data, actor, "Commented on a pull request");
    } else {
      check(editor, 403, "Editor access required.");
      check(op === "merge" || op === "close", 400, "Invalid decision.");
      if (op === "merge") {
        check(
          role === "owner" || review.author !== actor,
          403,
          "Another editor or owner must merge this review.",
        );
        check(
          body.version === revision(data.doc) &&
            !conflicts(data.doc, review).length,
          409,
          "Workspace changed. Refresh and check for conflicts.",
        );
        const next = {
          ...data.doc,
          items: data.doc.items.map((i) => {
            const patch = review.patches.find((p) => p.id === i.id);
            if (!patch) return i;
            const updated = { ...i };
            for (const f of patch.fields) {
              updated[f.key] = f.to;
              if (f.key === "headers") delete updated.headerRows;
              if (f.key === "url") {
                delete updated.params;
                if (updated.pathParams)
                  updated.pathParams = pathParamsFor(updated);
              }
            }
            return updated;
          }),
        };
        check(
          Buffer.byteLength(JSON.stringify(next)) <= 500000,
          413,
          "Workspace exceeds 500 KB.",
        );
        snapshot(data, actor);
        data.doc = next;
      }
      review.status = op === "merge" ? "Merged" : "Closed";
      review.decidedBy = actor;
      review.decidedAt = Date.now();
      log(data, actor, review.status + " a pull request");
    }
  }
  // Retain all open requests and discard completed ones first.
  const finished = list
    .filter((r) => r.status !== "Open")
    .sort((a, b) => a.decidedAt - b.decidedAt);
  while (
    finished.length &&
    (finished.length > 8 || Buffer.byteLength(JSON.stringify(list)) > 600000)
  )
    list.splice(list.indexOf(finished.shift()), 1);
  check(
    Buffer.byteLength(JSON.stringify(list)) <=
      (op === "open" ? 500000 : 600000),
    413,
    "Review storage full. Close a review first.",
  );
  await write(path, data, record.etag);
  await publish(id);
  return respond();
}
