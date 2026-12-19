import { get, put } from "@vercel/blob";
import { createHash, randomBytes } from "node:crypto";
const hash = (x) => createHash("sha256").update(x).digest("hex");
export default async function team(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (status, error) => res.status(status).json({ error });
  if (!process.env.BLOB_READ_WRITE_TOKEN)
    return fail(503, "Team storage is not connected.");
  try {
    const create = req.method === "POST";
    const key = create
      ? randomBytes(32).toString("hex")
      : req.headers.authorization?.split(" ")[1];
    if (!/^[a-f0-9]{64}$/.test(key)) return fail(403, "Invalid link");
    const viewer = hash("view" + key);
    const id = create ? hash(key) : req.query.id;
    if (!/^[a-f0-9]{64}$/.test(id)) return fail(400, "Invalid workspace");
    const path = "teams/" + id + ".json";
    let prior;
    if (!create) {
      prior = await get(path, { access: "private", useCache: false });
      if (!prior) return fail(404, "Workspace unavailable");
      // Compressed GET responses prefix the storage ETag with W/.
      prior.blob.etag = prior.blob.etag.replace(/^W\//, "");
      const data = await new Response(prior.stream).json();
      const edit = id === hash(key);
      if (!edit && hash(key) !== data.read) return fail(403, "Access denied");
      if (req.method === "GET")
        return res.json({
          doc: data.doc,
          version: prior.blob.etag,
          viewer: edit ? viewer : null,
        });
      if (!edit || req.method !== "PUT") return fail(403, "View only");
      if (prior.blob.etag !== req.body.version)
        return fail(
          409,
          "Another member saved first. Reload or export your draft.",
        );
    }
    const doc = req.body?.doc;
    if (
      !Array.isArray(doc?.items) ||
      !doc.items.length ||
      !doc.items.every((r) =>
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
      )
    )
      return fail(400, "Invalid requests");
    const body = JSON.stringify({
      doc: { items: doc.items },
      read: hash(viewer),
    });
    if (Buffer.byteLength(body) > 500000)
      return fail(413, "Workspace exceeds 500 KB");
    const saved = await put(path, body, {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/json",
      ...(create ? {} : { allowOverwrite: true, ifMatch: prior.blob.etag }),
    });
    return res.json({ id, key, viewer, version: saved.etag });
  } catch (e) {
    if (/precondition|etag/i.test(e.name + e.message))
      return fail(409, "Workspace changed. Reload before saving.");
    return fail(500, "Workspace storage failed. Retry shortly.");
  }
}
