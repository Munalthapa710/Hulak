import { get, put } from "@vercel/blob";
import { createHash, randomBytes } from "node:crypto";
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("hex");
export function check(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
export async function read(path) {
  const blob = await get(path, { access: "private", useCache: false });
  if (!blob) return null;
  return {
    data: await new Response(blob.stream).json(),
    etag: blob.blob.etag.replace(/^W\//, ""),
  };
}
export async function write(path, data, etag) {
  try {
    const result = await put(path, JSON.stringify(data), {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/json",
      ...(etag ? { ifMatch: etag } : {}),
    });
    return result.etag;
  } catch (e) {
    check(
      !/etag|precondition|already exists|overwrite/i.test(e.message),
      409,
      "Update conflict. Refresh and retry.",
    );
    throw e;
  }
}
export function endpoint(fn) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      if (req.method !== "GET") {
        check(
          req.headers["content-type"]?.startsWith("application/json"),
          415,
          "JSON required",
        );
        check(
          !req.headers.origin ||
            new URL(req.headers.origin).host === req.headers.host,
          403,
          "Invalid origin",
        );
      }
      await fn(req, res);
    } catch (e) {
      if (res.headersSent) return res.end();
      res
        .status(e.status || 500)
        .json({
          error: e.status ? e.message : "Service unavailable. Please retry.",
        });
    }
  };
}
export function normalize(email) {
  const addr = String(email || "")
    .trim()
    .toLowerCase();
  check(
    addr.length <= 254 && /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(addr),
    400,
    "Enter a valid email address.",
  );
  return addr;
}
export function accountPath(email) {
  return "accounts/" + hash(email) + ".json";
}
export async function session(req) {
  const cookie = req.headers.cookie?.match(
    /(?:^|; )__Host-relay=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/,
  );
  if (!cookie) return null;
  const path = "accounts/" + cookie[1] + ".json",
    user = await read(path);
  const sid = hash(cookie[2]);
  if (!user || !(user.data.sessions[sid] > Date.now())) return null;
  return { ...user, path, sid };
}
export async function remember(user, id, name) {
  for (let i = 0; i < 3; i++) {
    const fresh = await read(user.path);
    fresh.data.teams[id] = name;
    try {
      await write(user.path, fresh.data, fresh.etag);
      return;
    } catch (e) {
      if (e.status !== 409 || i === 2) throw e;
    }
  }
}
