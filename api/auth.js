import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { waitUntil } from "@vercel/functions";
import { sendPasswordReset } from "../lib/invite.js";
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
  u
    ? {
        email: u.email,
        ...(u.username ? { username: u.username } : {}),
        ...(u.name ? { name: u.name } : {}),
        teams: u.teams,
        ssoLinked: !!u.oidc,
      }
    : null;
const cookie = (res, value, age) =>
  res.setHeader(
    "Set-Cookie",
    "__Host-relay=" +
      value +
      "; Path=/; HttpOnly; Secure; SameSite=Lax" +
      (age === null ? "" : "; Max-Age=" + age),
  );
async function issueReset(email) {
  const path = accountPath(email);
  const record = await read(path);
  if (!record?.data.password) return;
  const now = Date.now(),
    user = record.data;
  const recent = (user.resetRequests || []).filter((t) => now - t < 3600000);
  if (recent.length >= 3 || now - recent.at(-1) < 60000) return;
  const code = token();
  user.resetRequests = [...recent, now];
  user.reset = { digest: hash(code), until: now + 900000 };
  await write(path, user, record.etag);
  await sendPasswordReset(email, hash(email), code);
}
async function completeReset(body) {
  const { account, secret, password } = body;
  const invalid = "Invalid or expired reset link. Request a new one.";
  check(
    [account, secret].every(
      (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v),
    ),
    400,
    invalid,
  );
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 256,
    400,
    "Use 10–256 characters for your password.",
  );
  const path = "accounts/" + account + ".json";
  const record = await read(path),
    proof = record?.data.reset;
  check(
    proof &&
      proof.until > Date.now() &&
      timingSafeEqual(Buffer.from(proof.digest), Buffer.from(hash(secret))),
    400,
    invalid,
  );
  const user = record.data;
  user.salt = token();
  user.password = (await derive(password, user.salt)).toString("hex");
  user.sessions = {};
  delete user.reset;
  await write(path, user, record.etag);
}
export default endpoint(async (req, res) => {
  if (req.method === "GET") {
    let sso = false;
    if (process.env.RELAY_OIDC_ISSUER) {
      sso = !!(await import("../lib/sso.js")).siteSettings(req.headers.host);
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
  if (action === "forgot") {
    const email = normalize(req.body.email);
    check(
      process.env.BREVO_SMTP_KEY && process.env.BREVO_SMTP_LOGIN,
      503,
      "Password recovery is unavailable. Try again later.",
    );
    // The public response is the same for unknown addresses, SSO-only
    // accounts and throttled requests. Never log reset URLs or addresses.
    const task = issueReset(email).catch(() =>
      console.error("Relay recovery delivery unavailable"),
    );
    if (process.env.VERCEL === "1") waitUntil(task);
    else await task;
    return res.json({ ok: true });
  }
  if (action === "reset") {
    await completeReset(req.body);
    cookie(res, "", 0);
    return res.json({ ok: true });
  }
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
  const identity = String(req.body.email ?? "")
    .trim()
    .toLowerCase();
  const byName = action === "login" && !identity.includes("@");
  const username = byName
    ? identity
    : action === "register"
      ? String(req.body.username ?? "")
          .trim()
          .toLowerCase()
      : "";
  const usernamePath = "usernames/" + hash(username) + ".json";
  const binding = username && (await read(usernamePath));
  const email = byName ? binding?.data.email : normalize(identity);
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 256,
    400,
    "Use 10–256 characters for your password.",
  );
  const path = email && accountPath(email),
    existing = path && (await read(path));
  const salt = existing?.data.salt || token();
  const derived = await derive(password, salt);
  if (action === "register") {
    check(!existing, 409, "Email already registered. Log in instead.");
    if (username) {
      check(
        /^[a-z0-9_][a-z0-9_.-]{2,31}$/.test(username),
        400,
        "Use 3–32 letters, digits, dots, underscores or hyphens for your username.",
      );
      check(
        !binding || binding.data.email === email,
        409,
        "Username already in use.",
      );
      // Create-only reservation. Login also checks the account, so a failed
      // second write cannot enable login to a different account.
      if (!binding) await write(usernamePath, { email });
    }
  } else
    check(
      existing?.data.password &&
        (!byName || existing.data.username === username) &&
        timingSafeEqual(derived, Buffer.from(existing.data.password, "hex")),
      401,
      "Invalid email or password.",
    );
  const user = existing?.data || {
    email,
    ...(username ? { username } : {}),
    ...(typeof req.body.name === "string" && req.body.name.trim()
      ? { name: req.body.name.trim().slice(0, 64) }
      : {}),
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
  cookie(
    res,
    hash(email) + "." + key,
    req.body.remember === false ? null : 604800,
  );
  return res.json({ user: info(user) });
});
