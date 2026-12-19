import { check, endpoint, session } from "../lib/storage.js";
import {
  settings,
  start,
  identify,
  bindAccount,
  txCookie,
} from "../lib/sso.js";

export default endpoint(async (req, res) => {
  const c = settings();
  check(
    c && req.headers.host === new URL(c.origin).host,
    503,
    "Single sign-on is not configured for this site.",
  );
  if (req.method === "POST") {
    check(
      req.headers.origin === c.origin,
      403,
      "Start from the Relay account menu.",
    );
    const user = await session(req);
    check(
      req.body?.action === (user ? "link" : "login"),
      409,
      "Reload your account and retry.",
    );
    const { cookie, url } = await start(c, user);
    res.setHeader("Set-Cookie", cookie);
    return res.json({ url });
  }
  check(req.method === "GET", 405, "Invalid method.");
  const cookies = [txCookie("", 0)];
  let outcome = "failed";
  try {
    const user = await session(req);
    const identity = await identify(c, req, user);
    const cookie = await bindAccount(identity, user);
    if (cookie) {
      cookies.push(cookie);
      outcome = user ? "linked" : "success";
    } else outcome = "link";
  } catch {
    // Provider details, tokens and claims must never appear on the redirect.
  }
  res.setHeader("Set-Cookie", cookies);
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Location", "/?sso=" + outcome);
  return res.status(303).end();
});
