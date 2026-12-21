import { endpoint, hash, session, check } from "../lib/storage.js";
import {
  config,
  dashboard,
  execute,
  schedule,
  setPaused,
} from "../lib/cloud.js";
export default endpoint(async (req, res) => {
  const user = await session(req);
  check(user, 401, "Sign in to run cloud tests.");
  const owner = hash(user.data.email);
  if (req.method !== "GET") {
    check(req.method === "POST", 405, "POST required.");
    const body = req.body || {};
    if (body.action === "run") await execute(owner, config(body));
    else if (body.action === "schedule") await schedule(owner, config(body));
    else if (body.action === "paused") await setPaused(owner, body.paused);
    else if (body.action === "remove") await schedule(owner, null);
    else check(false, 400, "Unknown operation.");
  }
  return res.json(await dashboard(owner));
});
