import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { preview } from "vite";
import demo from "./api/demo.js";
import { auth, team, outbox } from "./fake.test.mjs";
const { default: mocks } = await import("./api/mocks.js");
const { default: mock } = await import("./api/mock.js");
const { default: cloud } = await import("./api/cloud.js");
process.env.CRON_SECRET = "local-only-test";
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
          await {
            "/api/mocks": mocks,
            "/api/mock": mock,
            "/api/team": team,
            "/api/auth": auth,
            "/api/cloud": cloud,
            "/api/demo": demo,
          }[u.pathname](req, res);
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
  await click(a, "Tree");
  await a.locator(".jsonField").filter({ hasText: "data" }).click();
  await a.locator(".jsonField").first().click();
  await a.getByPlaceholder("Filter keys at this level").fill("name");
  assert.equal(await a.locator(".jsonField").count(), 1);
  await a
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  await click(a, "Copy path /data/0/name");
  assert.equal(
    await a.evaluate(() => navigator.clipboard.readText()),
    "/data/0/name",
  );
  await click(a, "Copy value /data/0/name");
  assert.equal(
    await a.evaluate(() => navigator.clipboard.readText()),
    "Maya Sharma",
  );
  await click(a, "Root");
  await click(a, "History");
  await a.getByPlaceholder("Search history or status").fill("404");
  await a.getByText("No matching history.").waitFor();
  await a.getByPlaceholder("Search history or status").fill("200 users");
  assert.equal(await a.locator(".tree button").count(), 1);
  await click(a, "Clear history");
  await a.getByText("No requests sent yet.").waitFor();
  await click(a, "Collections");
  await a.getByPlaceholder("Search requests").fill("");
  await click(a, "Favorite Get user by ID");
  await a.reload();
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await click(a, "Favorites only");
  assert.equal(await a.locator(".tree .entry").count(), 1);
  await click(a, "Favorites only");
  await a.keyboard.press("Control+k");
  await a.keyboard.press("Enter");
  assert.equal(
    await a.getByLabel("Request name").inputValue(),
    "Get user by ID",
  );
  await click(a, "Quick search");
  await a
    .getByRole("combobox", { name: "Find requests and tools" })
    .fill("get list users");
  await a.keyboard.press("Enter");
  assert.equal(await a.getByLabel("Request name").inputValue(), "List users");
  await a.keyboard.press("Control+k");
  await a
    .getByRole("combobox", { name: "Find requests and tools" })
    .fill("vault");
  await a.keyboard.press("Enter");
  await a.getByLabel("Vault passphrase").waitFor();
  await click(a, "Close");
  console.log(
    "JSON navigation and clipboard, history, favorites and quick search passed",
  );
  const tools = async (name) => {
    await click(a, "Tools");
    await a.locator(".toolGrid button").filter({ hasText: name }).click();
  };
  for (const name of [
    "Desktop Agent",
    "WebSocket",
    "OAuth 2.0",
    "SSE",
    "Socket.IO",
    "MQTT",
    "gRPC-Web",
    "AI Assistant",
  ]) {
    await tools(name);
    await a
      .locator("[role=dialog] .row strong")
      .first()
      .filter({ hasText: name })
      .waitFor();
    await click(a, "Close");
  }
  await tools("Newman");
  await a.getByLabel("Open Newman results").setInputFiles({
    name: "report.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        run: {
          executions: [
            {
              item: { name: "Example" },
              response: { code: 200, responseTime: 42 },
            },
          ],
          failures: [],
          stats: { assertions: { total: 2 } },
        },
      }),
    ),
  });
  await a.getByText(/2 assertions · 0 failures/).waitFor();
  await click(a, "Close");
  await tools("GraphQL Studio");
  await a.locator(".graphPick").getByText("name", { exact: true }).click();
  await click(a, "Build operation");
  await click(a, "Validate operation");
  await a.getByText(/Operation matches the schema/).waitFor();
  await click(a, "Close");
  await tools("gRPC-Web");
  await a.getByLabel(/Load a local .proto file/).setInputFiles({
    name: "echo.proto",
    mimeType: "text/plain",
    buffer: Buffer.from(
      'syntax="proto3";message Msg { string name=1; } service Echo{rpc Watch(Msg) returns(stream Msg);}',
    ),
  });
  await a.getByLabel(/RPC method/).waitFor();
  await click(a, "Close");
  await tools("Performance");
  await a.getByLabel("Virtual users").fill("2");
  await a.getByLabel("Requests per user").fill("2");
  a.once("dialog", (d) => d.accept());
  await click(a, "Start test");
  await a.getByRole("dialog").getByText("PASS", { exact: true }).waitFor();
  await click(a, "Close");
  await tools("Scheduled checks");
  await a.getByText("Preview workflow").click();
  await a.locator("code").filter({ hasText: "RELAY_HEALTH_URL" }).waitFor();
  await click(a, "Close");
  console.log(
    "GraphQL, proto import, performance run and workflow export passed",
  );
  await tools("Vault");
  await a.getByLabel("Vault passphrase").fill("temporary-example-4");
  await a.getByLabel("Confirm passphrase").fill("temporary-example-4");
  await click(a, "Create vault");
  await a.getByLabel("Secret name").fill("test_token");
  await a.getByLabel("Allowed origin").fill(base);
  await a.getByLabel("Secret value").fill("local-fixture-only");
  await click(a, "Save secret");
  await a.getByLabel("Copy reference test_token").waitFor();
  await click(a, "Lock vault");
  assert.ok(
    !(await a.evaluate(() =>
      JSON.stringify(localStorage).includes("local-fixture-only"),
    )),
  );
  await click(a, "Close");
  await tools("Spec Studio");
  await click(a, "From collection");
  await click(a, "Format JSON");
  await a.getByText(/API governance ·/).click();
  await a.getByLabel("Explicit security policy").uncheck();
  assert.ok(
    JSON.parse(await a.getByLabel("OpenAPI editor").inputValue()).paths[
      "/api/demo"
    ],
  );
  await click(a, "Close");
  console.log("Vault, OpenAPI generation and four protocol dialogs passed");
  await tools("AI Assistant");
  await click(a, "Analyze response");
  await a.locator(".aiAnswer").waitFor();
  await click(a, "Add selected checks to Tests");
  await a.getByLabel("Check 1", { exact: true }).waitFor();
  await tools("API monitor");
  await click(a, "Start monitoring");
  await a.locator(".relayLog").getByText("PASS").waitFor();
  await click(a, "Stop monitoring");
  await click(a, "Close");
  await tools("Flows");
  a.once("dialog", (d) => d.accept());
  await click(a, "Run flow");
  await a
    .locator(".relay-flow")
    .getByText(/Passed/)
    .nth(1)
    .waitFor();
  await click(a, "Close");
  await click(a, "Scripts");
  await a
    .getByLabel("Pre-request script")
    .fill(
      'const result = await pm.sendRequest("' +
        base +
        '/api/demo"); pm.test("Approved nested request",()=>pm.expect(result.json().total).to.equal(3));',
    );
  a.once("dialog", (d) => d.accept());
  await click(a, "Enable once");
  await click(a, "Send");
  await click(a, "Send once");
  await click(a, "Test");
  await a
    .locator(".code")
    .getByText(/PASS Approved nested request/)
    .waitFor();
  await a.getByLabel("Pre-request script").fill("");
  await click(a, "Post-response");
  await click(a, "Insert example");
  a.once("dialog", (d) => d.accept());
  await click(a, "Enable once");
  await click(a, "Send");
  await click(a, "Test");
  await a
    .locator(".code")
    .getByText(/Successful response/)
    .waitFor();
  console.log(
    "Advanced tools, monitor, two-step flow and isolated script passed",
  );
  await click(a, "Variables");
  await click(a, "Add variable");
  await a
    .getByRole("textbox", { name: "Variable name", exact: true })
    .fill("baseurl");
  await a
    .getByLabel("Variable value", { exact: true })
    .fill("https://example.invalid");
  await click(a, "Collection");
  await click(a, "Add variable");
  await a
    .getByRole("textbox", { name: "Variable name", exact: true })
    .fill("baseurl");
  await a.getByLabel("Variable value", { exact: true }).fill(base);
  await click(a, "Save variables");
  await a.getByLabel("Request URL").fill("{{baseurl}}/api/demo");
  await click(a, "Save");
  await a.reload();
  await click(a, "Send");
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await click(a, "Run collection");
  await click(a, "Run 2 requests");
  await a.getByText("PASS", { exact: true }).nth(1).waitFor();
  await click(a, "Close");
  await click(a, "cURL");
  assert.ok(
    (await a.getByLabel("cURL template").inputValue()).includes("{{baseurl}}"),
  );
  await click(a, "Close");
  await click(a, "Auth");
  await a.locator(".auth-editor select").first().waitFor();
  await click(a, "Tests");
  await a.getByLabel("Expected HTTP status").fill("200");
  await click(a, "Send");
  await click(a, "Save response as variable");
  await a.getByRole("dialog").getByLabel("Variable name").fill("firstId");
  await a.getByLabel("JSON path (optional)").fill("data[0].id");
  await click(a, "Save variable");
  await a.getByLabel("Request URL").fill("{{baseurl}}/api/demo?id={{firstId}}");
  await click(a, "Send");
  await a.getByText("firstId · Environment").waitFor();
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await click(a, "Request settings");
  a.once("dialog", (d) => d.accept("Demo example"));
  await click(a, "Save current response");
  await click(a, "Replay");
  await a
    .locator(".badge")
    .filter({ hasText: /Example/ })
    .waitFor();
  await a.getByRole("button", { name: /^Params/ }).click();
  await a.getByLabel("Enable parameter 0").uncheck();
  assert.equal(
    await a.getByLabel("Request URL").inputValue(),
    "{{baseurl}}/api/demo",
  );
  await click(a, "Bulk edit");
  await a.getByLabel("Bulk parameters").fill("page:2");
  await click(a, "Apply");
  assert.equal(
    await a.getByLabel("Request URL").inputValue(),
    "{{baseurl}}/api/demo?page=2",
  );
  await click(a, "Import");
  await a.getByLabel("cURL command").fill("curl '" + base + "/api/demo'");
  await click(a, "Import request");
  await click(a, "Send");
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await a.locator(".tree .entry").filter({ hasText: "Create user" }).click();
  await a
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  await a.getByLabel("Body type").selectOption("json");
  await click(a, "Send");
  await a.locator(".badge").filter({ hasText: /^201/ }).waitFor();
  await click(a, "Save");
  await click(a, "Log in / Register");
  await register(a, "owner@example.org");
  await a.getByLabel("Account", { exact: true }).waitFor();
  await tools("Cloud runs");
  a.once("dialog", (d) => d.accept());
  await click(a, "Schedule daily");
  await a.getByText("Daily schedule saved.").waitFor();
  await click(a, "Close");
  await tools("Cloud runs");
  await click(a, "Remove schedule");
  await a.getByText("Daily schedule removed.").waitFor();
  await click(a, "Close");
  console.log("Cloud schedule create, reload and removal passed");
  await tools("Hosted mocks");
  await a.getByLabel("Mock name").fill("Health");
  await click(a, "Publish mock");
  const mockURL = await a.locator(".relayPanel section code").innerText();
  assert.deepEqual(await (await a.request.get(mockURL)).json(), { ok: true });
  a.once("dialog", (d) => d.accept());
  await click(a, "Revoke");
  await a.locator(".relayPanel section").waitFor({ state: "detached" });
  assert.equal((await a.request.get(mockURL)).status(), 404);
  await click(a, "Close");
  console.log("Mock publish, public response and revocation passed");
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
  await click(a, "Variables");
  await click(a, "Add variable");
  await a
    .getByRole("textbox", { name: "Variable name", exact: true })
    .fill("baseurl");
  await a.getByLabel("Variable value", { exact: true }).fill(base);
  await a.getByLabel("Variable storage").selectOption("Team");
  await click(a, "Save variables");
  await a.getByRole("dialog").waitFor({ state: "hidden" });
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
  await click(b, "Variables");
  assert.equal(
    await b.getByLabel("Variable value", { exact: true }).inputValue(),
    base,
  );
  assert.ok(
    await b
      .getByLabel("Variable value", { exact: true })
      .evaluate((el) => el.readOnly),
  );
  await click(b, "Close");
  await click(b, "Team discussion");
  await click(a, "Team discussion");
  await b.getByLabel("Team comment").fill("Please review");
  await click(b, "Post comment");
  await a
    .getByText("Please review", { exact: true })
    .waitFor({ timeout: 8000 });
  await click(a, "Resolve");
  await b.getByText("Resolved", { exact: true }).waitFor({ timeout: 8000 });
  await click(a, "Versions");
  await a.getByRole("button", { name: "Compare", exact: true }).first().click();
  await a.getByRole("button", { name: "Restore version" }).waitFor();
  await click(a, "Members");
  await a.getByLabel("Access for member@example.org").waitFor();
  await click(a, "Close");
  await click(b, "Close");
  console.log("Live viewer comment and resolution passed");
  await tools("Pull requests");
  await click(a, "Fork collection");
  await a.getByLabel("Pull request title").fill("Update a shared request");
  await a
    .locator(".reviews")
    .getByLabel("name", { exact: true })
    .fill("Reviewed request");
  await click(a, "Open pull request");
  await click(b, "Tools");
  await b
    .locator(".toolGrid button")
    .filter({ hasText: "Pull requests" })
    .click();
  await b
    .locator(".reviewEntry")
    .filter({ hasText: "Update a shared request" })
    .click();
  await b.getByLabel("Review comment").fill("Reviewed by viewer");
  await click(b, "Add review comment");
  await a.getByText("Reviewed by viewer", { exact: true }).waitFor();
  await click(b, "Close");
  a.once("dialog", (d) => d.accept());
  await click(a, "Merge changes");
  for (const page of [a, b])
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Request name"]')?.value ===
        "Reviewed request",
    );
  console.log("Two-account review, merge and live update passed");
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
