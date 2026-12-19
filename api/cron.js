import { endpoint, check } from "../lib/storage.js";
import { tick } from "../lib/cloud.js";
export default endpoint(async (req, res) => {
  check(
    req.method === "GET" &&
      process.env.CRON_SECRET &&
      req.headers.authorization === "Bearer " + process.env.CRON_SECRET,
    401,
    "Unauthorized.",
  );
  return res.json(await tick());
});
