import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { preview } from "vite";
import demo from "./api/demo.js";
import team from "./api/team.js";
import { del } from "@vercel/blob";
const live = process.argv[2];
const server = live
  ? null
  : await preview({
      plugins: [
        {
          name: "functions",
          configurePreviewServer(s) {
            s.middlewares.use(async (req, res, next) => {
              if (!req.url.startsWith("/api/")) return next();
              const u = new URL(req.url, "http://localhost");
              req.query = Object.fromEntries(u.searchParams);
              let body = "";
              for await (const chunk of req) body += chunk;
              req.body = body ? JSON.parse(body) : null;
              res.status = (n) => {
                res.statusCode = n;
                return res;
              };
              res.json = (data) => {
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(data));
              };
              await (u.pathname === "/api/team" ? team : demo)(req, res);
            });
          },
        },
      ],
      preview: { host: "127.0.0.1", port: 4167, strictPort: true },
    });
const base = live || "http://127.0.0.1:4167";
const browser = await chromium.launch({ channel: "chrome" });
let path;
try {
  const a = await browser.newPage();
  a.setDefaultTimeout(12000);
  a.on("pageerror", (e) => console.log(e.message));
  await a.goto(base);
  await a.locator(".badge").filter({hasText:/^200/}).waitFor();
  await a.getByText("Create user", { exact: false }).first().click();
  await a.getByText("Send", { exact: true }).click();
  await a.getByText(/201/).first().waitFor();
  await a.getByText("Save", { exact: true }).click();
  await a.reload();
  await a.getByText("List users", { exact: false }).first().waitFor();
  console.log("GET POST local save passed");
  await a.getByText("Share", { exact: true }).click();
  const response = a.waitForResponse(
    (r) => r.url().includes("/api/team") && r.request().method() === "POST",
  );
  await a.getByText("Create team workspace").click();
  const created = await response;
  assert.equal(created.status(), 200, "create workspace");
  await a.waitForURL(/#team/);
  const [, id, key] = new URL(a.url()).hash.split("/");
  const { viewer, version } = await (
    await a.request.get(base + "/api/team?id=" + id, {
      headers: { Authorization: "Bearer " + key },
    })
  ).json();
  path = "teams/" + id + ".json";
  await a.waitForURL(/#team/);
  await a.getByText("Synced").waitFor();
  const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await b.goto(base + "/#team/" + id + "/" + viewer);
  await b.getByText("View only").waitFor({ timeout: 10000 });
  assert.ok(
    await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await a.getByLabel("Request name").fill("Sync verification");
  await a.getByText("Save", { exact: true }).click();
  await b.waitForFunction(
    () =>
      document.querySelector('[aria-label="Request name"]')?.value ===
      "Sync verification",
    null,
    { timeout: 16000 },
  );
  for (const [token, status] of [
    [viewer, 403],
    [key, 409],
    ["a".repeat(64), 403],
  ]) {
    const res = await a.request.put(base + "/api/team?id=" + id, {
      headers: { Authorization: "Bearer " + token },
      data: { version },
    });
    assert.equal(res.status(), status);
  }
  console.log(
    "Mobile viewer, team sync, stale writes and access checks passed",
  );
} finally {
  await browser.close();
  await server?.close();
  if (path && process.env.BLOB_READ_WRITE_TOKEN) await del(path);
}
