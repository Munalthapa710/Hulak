import { read } from "../lib/storage.js";
export default async function mock(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  );
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Api-Key",
  );
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") return res.status(204).end();
  const id = req.query.id;
  const row =
    typeof id === "string" && /^[a-f0-9]{64}$/.test(id)
      ? (await read("mock-data/" + id + ".json"))?.data
      : null;
  if (!row || row.revoked || row.expires <= Date.now())
    return res.status(404).json({ error: "Mock unavailable" });
  if (req.method !== row.method) {
    res.setHeader("Allow", row.method);
    return res.status(405).json({ error: "Expected " + row.method });
  }
  if (row.delay) await new Promise((resolve) => setTimeout(resolve, row.delay));
  return res
    .status(row.status)
    .end([204, 205].includes(row.status) ? undefined : row.body);
}
