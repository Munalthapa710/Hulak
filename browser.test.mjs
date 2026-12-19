import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { preview } from "vite";
import demo from "./api/demo.js";
import { auth, team, outbox } from "./fake.test.mjs";
const server = await preview({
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
          await { "/api/team": team, "/api/auth": auth, "/api/demo": demo }[
            u.pathname
          ](req, res);
        });
      },
    },
  ],
  preview: { host: "127.0.0.1", port: 4167, strictPort: true },
});
const base = "http://127.0.0.1:4167";
const browser = await chromium.launch({ channel: "chrome" });
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function register(p, email) {
  p.setDefaultTimeout(10000);
  await click(p, "Register");
  await p.getByLabel("Email", { exact: true }).fill(email);
  await p.getByLabel("Password").fill("temporary-example-4");
  await click(p, "Create account");
}
try {
  const a = await browser.newPage();
  a.setDefaultTimeout(10000);
  await a.goto(base);
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await a.getByText("Create user", { exact: false }).first().click();
  await click(a, "Send");
  await a.locator(".badge").filter({ hasText: /^201/ }).waitFor();
  await click(a, "Save");
  await click(a, "Log in / Register");
  await register(a, "owner@example.org");
  await a.getByLabel("Account", { exact: true }).waitFor();
  await click(a, "Share");
  await click(a, "Create team workspace");
  await a.getByText("Synced").waitFor();
  await click(a, "Share");
  await a.getByLabel("Team member email").fill("member@example.org");
  await click(a, "Send invitation");
  await a.getByText(/Invitation sent/).waitFor();
  const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await b.goto(base + "/" + outbox[0].text.match(/#invite\/\S+/)[0]);
  await register(b, "member@example.org");
  await click(b, "Accept invitation");
  await b.getByText("View only").waitFor();
  assert.ok(
    await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click(a, "Close");
  await a.getByLabel("Request name").fill("Live edit");
  const start = Date.now();
  await click(a, "Save");
  await b.waitForFunction(
    () =>
      document.querySelector('[aria-label="Request name"]')?.value ===
      "Live edit",
    null,
    { timeout: 5000 },
  );
  console.log(
    "Two accounts, mock Brevo, mobile viewer and live update passed in",
    Date.now() - start,
    "ms",
  );
  await click(a, "Account");
  await click(a, "Log out");
  await click(a, "Log in / Register");
  await a.getByLabel("Email", { exact: true }).fill("owner@example.org");
  await a.getByLabel("Password").fill("temporary-example-4");
  await a.locator("form").getByRole("button", { name: "Log in" }).click();
  await click(a, "Account");
  await a.getByRole("link", { name: "Team workspace" }).waitFor();
  console.log("Login, logout and saved membership passed");
} finally {
  await browser.close();
  await server.close();
}
