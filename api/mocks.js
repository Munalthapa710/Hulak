import {
  session,
  read,
  write,
  check,
  token,
  hash,
  endpoint,
} from "../lib/storage.js";
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
export default endpoint(async (req, res) => {
  const user = await session(req);
  check(user, 401, "Sign in to manage hosted mocks.");
  const owner = hash(user.data.email);
  const path = "mock-index/" + owner + ".json";
  const prior = await read(path);
  const records = (prior?.data || []).filter((r) => r.expires > Date.now());
  if (req.method === "GET") return res.json({ records });
  check(req.method === "POST", 405, "POST required");
  const { action, id, name, method, status, delay, body } = req.body || {};
  if (action === "revoke") {
    const index = records.findIndex((r) => r.id === id);
    check(index >= 0, 404, "Mock not found.");
    const target = "mock-data/" + id + ".json";
    const existing = await read(target);
    if (existing) await write(target, { revoked: true }, existing.etag);
    records.splice(index, 1);
  } else {
    check(
      action === "create" &&
        typeof name === "string" &&
        name.trim() &&
        name.length <= 80,
      400,
      "Choose a name up to 80 characters.",
    );
    check(
      records.length < 12,
      400,
      "Revoke an existing mock first. Limit 12 active mocks.",
    );
    check(
      methods.includes(method) &&
        Number.isInteger(status) &&
        ((status >= 200 && status <= 299) ||
          (status >= 400 && status <= 599)) &&
        Number.isInteger(delay) &&
        delay >= 0 &&
        delay <= 3000,
      400,
      "Choose an HTTP method, status and 0–3000 ms delay.",
    );
    check(
      typeof body === "string" && Buffer.byteLength(body) <= 32000,
      400,
      "Limit the JSON body to 32 KB.",
    );
    try {
      JSON.parse(body);
    } catch {
      check(false, 400, "Enter valid JSON.");
    }
    const row = {
      id: token(),
      name: name.trim(),
      method,
      status,
      delay,
      expires: Date.now() + 7 * 86400000,
    };
    await write("mock-data/" + row.id + ".json", { ...row, body });
    records.unshift(row);
  }
  await write(path, records, prior?.etag);
  return res.json({ records });
});
