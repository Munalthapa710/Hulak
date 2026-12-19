import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import {
  accountPath,
  check,
  endpoint,
  hash,
  normalize,
  read,
  session,
  token,
  write,
} from "../lib/storage.js";
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  });
const info = (u) =>
  u ? { email: u.email, teams: u.teams, ssoLinked: !!u.oidc } : null;
const cookie = (res, value, age) =>
  res.setHeader(
    "Set-Cookie",
    "__Host-relay=" +
      value +
      "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
      age,
  );
export default endpoint(async (req, res) => {
  if (req.method === "GET") {
    let sso = false;
    if (process.env.RELAY_OIDC_ISSUER) {
      const config = (await import("../lib/sso.js")).settings();
      sso = !!config && new URL(config.origin).host === req.headers.host;
    }
    return res.json({
      user: info((await session(req))?.data),
      sso,
      google:
        sso && process.env.RELAY_OIDC_ISSUER === "https://accounts.google.com",
    });
  }
  check(req.method === "POST", 405, "POST required");
  const { action, password } = req.body || {};
  if (action === "logout") {
    const u = await session(req);
    if (u) {
      delete u.data.sessions[u.sid];
      await write(u.path, u.data, u.etag);
    }
    cookie(res, "", 0);
    return res.json({ user: null });
  }
  check(["register", "login"].includes(action), 400, "Invalid operation");
  const email = normalize(req.body.email);
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 256,
    400,
    "Use 10–256 characters for your password.",
  );
  const path = accountPath(email),
    existing = await read(path);
  const salt = existing?.data.salt || token();
  const derived = await derive(password, salt);
  if (action === "register")
    check(!existing, 409, "Email already registered. Log in instead.");
  else
    check(
      existing?.data.password &&
        timingSafeEqual(derived, Buffer.from(existing.data.password, "hex")),
      401,
      "Invalid email or password.",
    );
  const user = existing?.data || {
    email,
    password: derived.toString("hex"),
    salt,
    teams: {},
    sessions: {},
  };
  const key = token();
  user.sessions = Object.fromEntries(
    Object.entries(user.sessions)
      .filter(([, exp]) => exp > Date.now())
      .slice(-7),
  );
  user.sessions[hash(key)] = Date.now() + 604800000;
  await write(path, user, existing?.etag);
  cookie(res, hash(email) + "." + key, 604800);
  return res.json({ user: info(user) });
});
