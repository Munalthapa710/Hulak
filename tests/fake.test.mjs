import { mock } from "node:test";
import { createHash } from "node:crypto";
const docs = new Map();
export const outbox = [];
process.env.BREVO_SMTP_KEY = "mock";
process.env.BREVO_SMTP_LOGIN = "mock";
for (const k of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"])
  delete process.env[k];
mock.module("@vercel/blob", {
  namedExports: {
    get: async (path) => {
      const value = docs.get(path);
      return value
        ? {
            blob: { etag: "W/" + value.etag },
            stream: new Response(value.body).body,
          }
        : null;
    },
    head: async (path) => ({ etag: docs.get(path)?.etag }),
    put: async (path, body, options) => {
      if (options.ifMatch !== docs.get(path)?.etag)
        throw Error("Precondition failed");
      const etag = '"' + createHash("sha256").update(body).digest("hex") + '"';
      docs.set(path, { body, etag });
      return { etag };
    },
  },
});
mock.module("nodemailer", {
  defaultExport: {
    createTransport: () => ({ sendMail: async (msg) => outbox.push(msg) }),
  },
});
// The deployed handler schedules email after returning the HTTP response.
// Wait for the simulated runtime's work before reading the mock mailbox.
const scheduled = new Set();
mock.module("@vercel/functions", {
  namedExports: {
    waitUntil(task) {
      scheduled.add(task);
      task.finally(() => scheduled.delete(task));
    },
  },
});
const { default: authHandler } = await import("../api/auth.js");
export async function auth(req, res) {
  await authHandler(req, res);
  await Promise.all([...scheduled]);
}
export const { default: team } = await import("../api/team.js");
