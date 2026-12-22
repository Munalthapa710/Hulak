import { chromium } from "playwright-core";
import { checkBodyParity } from "./body-parity.browser.mjs";
import { checkCollectionParity } from "./collection-parity.browser.mjs";
import { checkResponseParity } from "./response-parity.browser.mjs";
import { checkHistoryParity } from "./history-parity.browser.mjs";
import { checkAuthorization } from "./authorization.browser.mjs";
import { isolatedApi } from "../fixtures/isolated-api.mjs";
import { importBrowserRequests } from "../fixtures/browser-requests.mjs";
import { readFile } from "node:fs/promises";
import { make } from "../src/lib/core.js";
import assert from "node:assert/strict";
import { preview } from "vite";
import { auth, team, outbox } from "./fake.test.mjs";
const { default: mocks } = await import("../api/mocks.js");
const { default: mock } = await import("../api/mock.js");
const { default: cloud } = await import("../api/cloud.js");
const fixtureBytes = Buffer.from([0, 255, 128, 1, 2, 0, 254, 172]);
process.env.CRON_SECRET = "local-only-test";
const server = await preview({
  build: { outDir: process.env.RELAY_TEST_DIST || "dist" },
  plugins: [
    {
      name: "functions",
      configurePreviewServer(s) {
        s.middlewares.use(async (req, res, next) => {
          if (!req.url.startsWith("/api/")) return next();
          const u = new URL(req.url, "http://localhost");
          if (u.pathname === "/api/isolated") return isolatedApi(req, res);
          if (u.pathname === "/api/preview-test") {
            if (u.searchParams.has("xml")) {
              res.setHeader("Content-Type", "application/xml");
              return res.end('<root><item id="23">Cyan</item></root>');
            }
            res.setHeader("Content-Type", "text/html");
            return res.end(
              '<h2>Local preview</h2><img src="/api/forbidden-preview"><script>window.previewRan = true</script><a href="/api/forbidden-preview">Link text</a>',
            );
          }
          if (u.pathname === "/api/demo" || u.pathname === "/api/demo.js")
            return next();
          if (u.pathname === "/api/bytes") {
            res.setHeader("Content-Type", "application/octet-stream");
            res.setHeader("X-Observed", req.headers["x-demo"] || "missing");
            return res.end(fixtureBytes);
          }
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
          }[u.pathname](req, res);
        });
      },
    },
  ],
  preview: { host: "127.0.0.1", port: 4167, strictPort: true },
});
const base = "http://127.0.0.1:4167";
const browser = await chromium.launch(
  process.env.RELAY_TEST_BRAVE === "1"
    ? {
        executablePath:
          "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
      }
    : { channel: "chrome" },
);
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function requestAction(page, name) {
  await click(page, "Request actions");
  await page
    .locator(".editorMenu:popover-open")
    .getByRole("button", { name, exact: true })
    .click();
}
async function respondToPopup(page, action = "Confirm", value) {
  const popup = page.locator("dialog.relayConfirm");
  await popup.waitFor();
  if (value !== undefined) await popup.locator("input").fill(value);
  await popup.getByRole("button", { name: action, exact: true }).click();
}
async function startDemo(page) {
  await importBrowserRequests(page, base);
  await click(page, "Send");
}
async function register(p, email) {
  p.setDefaultTimeout(10000);
  await click(p, "Register");
  await p.getByLabel("Email", { exact: true }).fill(email);
  await p.getByLabel("Password", { exact: true }).fill("temporary-example-4");
  await click(p, "Create account");
}
async function checkSelectionAndFolders(page, base) {
  await page.goto(base);
  await page.locator('.emptyWorkspace input[type=file]').setInputFiles(
    'fixtures/relay-isolated.postman_collection.json',
  );
  const root = page.getByRole('button', { name: 'Relay isolated check', exact: true });
  const folder = page.getByRole('button', { name: 'Writes', exact: true });
  await root.waitFor();
  await page.getByText('No open tabs').waitFor();
  assert.equal(await page.locator('.entry.selected').count(), 0);
  await folder.click();
  await root.click();
  await page.reload();
  await page.getByText('No open tabs').waitFor();
  assert.equal(await root.getAttribute('aria-expanded'), 'false');
  await root.click();
  assert.equal(await folder.getAttribute('aria-expanded'), 'false');
  await folder.click();
  await page.locator('.entry').filter({ hasText: 'Create fixture' }).click();
  await page.getByLabel('Request name').waitFor();
  assert.equal(await page.getByLabel('Request name').inputValue(), 'Create fixture');
  assert.equal(await page.getByText('Add a path parameter with a URL like', { exact: false }).count(), 0);
  await page.locator('.entry').filter({ hasText: 'Submit fixture' }).click();
  await page.reload();
  assert.equal(await page.getByLabel('Request name').inputValue(), 'Submit fixture');
  assert.equal(await page.getByTitle('Close tab', { exact: true }).count(), 2);
  await page.getByTitle('Close tab', { exact: true }).last().click();
  assert.equal(await page.getByLabel('Request name').inputValue(), 'Create fixture');
  await page.getByTitle('Close tab', { exact: true }).click();
  await page.getByText('No open tabs').waitFor();
  await page.reload();
  await page.getByText('No open tabs').waitFor();
}
async function checkScriptPaneResize(page, base) {
  await page.goto(base);
  await importBrowserRequests(page, base);
  await click(page, "Scripts");
  await click(page, "Post-response");
  await page.getByLabel("Post-response script").fill('pm.test("saved script runs", () => pm.expect(pm.response.code).to.equal(200));');
  await click(page, "Pre-request");
  const before = page.getByLabel("Pre-request script");
  assert.equal(await before.inputValue(), "");
  assert.equal(await before.getAttribute("placeholder"), null);
  assert.equal(await page.getByRole("button", { name: "Pre-request" }).locator("i").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Post-response" }).locator("i").count(), 1);
  await click(page, "Save");
  const response = Promise.withResolvers();
  await page.route("**/api/demo?*", async (route) => {
    await response.promise;
    await route.continue();
  }, { times: 1 });
  await click(page, "Send");
  await page.getByRole("status", { name: "Waiting for response" }).waitFor();
  assert.equal(await page.locator("dialog.relayConfirm").count(), 0);
  assert.equal(await page.locator(".requestSpinner").isVisible(), true);
  response.resolve();
  await page.locator(".response .badge").waitFor();
  await click(page, "Test");
  await page.locator(".code").getByText("PASS saved script runs").waitFor();
  const divider = page.getByRole("separator", { name: "Resize request editor" });
  await divider.focus();
  for (let i = 0; i < 12; i++) await divider.press("ArrowUp");
  const bounds = await page.locator(".relay-script").evaluate((editor) => {
    const rect = (element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top, bottom };
    };
    return {
      editor: rect(editor),
      toolbar: rect(editor.querySelector(".scriptToolbar")),
      response: rect(document.querySelector(".response")),
    };
  });
  assert.ok(bounds.toolbar.top >= bounds.editor.top);
  assert.ok(bounds.toolbar.bottom <= bounds.editor.bottom);
  assert.ok(bounds.toolbar.bottom <= bounds.response.top);
  await page.getByLabel("Pre-request script").fill('console.log("resized");');
  assert.equal(await page.getByLabel("Pre-request script").inputValue(), 'console.log("resized");');
}
async function checkAuthLayout(page, base) {
  await page.goto(base);
  await importBrowserRequests(page, base);
  await click(page, "Authorization");
  const type = page.getByLabel("Auth type");
  await type.selectOption("none");
  await page.getByText("This request does not use any authorization.").waitFor();
  await type.selectOption("basic");
  await page.getByLabel("Username", { exact: true }).fill("fixture-user");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await type.selectOption("bearer");
  await page.getByLabel("Token", { exact: true }).fill("{{TOKEN}}");
  await type.selectOption("apiKey");
  await page.getByLabel("Key", { exact: true }).fill("X-API-Key");
  await click(page, "OAuth 2.0 · PKCE");
  await page.getByLabel("Authorization URL").waitFor();
}
async function checkLoadingStates(page, base) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  const auth = Promise.withResolvers();
  await page.route("**/api/auth", async (route) => {
    await auth.promise;
    await route.continue();
  }, { times: 1 });
  await page.goto(base);
  const workspace = page.getByRole("status", { name: "Opening Hulak" });
  await workspace.waitFor();
  assert.equal(await workspace.locator(".skeletonSidebar").isVisible(), false);
  assert.equal(await workspace.locator("i").first().evaluate(
    (bar) => getComputedStyle(bar).animationName,
  ), "none");
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace.locator(".skeletonSidebar").waitFor();
  auth.resolve();
  await workspace.waitFor({ state: "hidden" });
  await importBrowserRequests(page, base);
  const pending = page.getByRole("status", { name: "Waiting for response" });
  for (const cancel of [false, true]) {
    const response = Promise.withResolvers();
    await page.route("**/api/demo?*", async (route) => {
      await response.promise;
      if (cancel) await route.abort();
      else await route.continue();
    }, { times: 1 });
    await click(page, "Send");
    await pending.waitFor();
    assert.equal(await page.locator(".requestSpinner").isVisible(), true);
    assert.equal(await page.locator("dialog.relayConfirm").count(), 0);
    assert.equal(await page.locator(".response .badge").count(), 0);
    if (cancel) {
      await click(page, "Cancel");
      response.resolve();
      await page.getByText("Cancelled or timed out", { exact: true }).waitFor();
    } else {
      response.resolve();
      await page.locator(".response .badge").waitFor();
    }
    await pending.waitFor({ state: "hidden" });
  }
  console.log("Workspace and response skeletons, reduced motion and cancellation passed");
}
async function checkRequestDetails(page, base) {
  await page.goto(base);
  await click(page, "New request");
  await click(page, "Settings");
  await page.getByLabel("Request timeout", { exact: true }).selectOption("5");
  await page
    .getByRole("switch", { name: "Automatically follow redirects" })
    .uncheck();
  await click(page, "Save");
  await page.reload();
  await click(page, "Settings");
  assert.equal(
    await page.getByLabel("Request timeout", { exact: true }).inputValue(),
    "5",
  );
  assert.equal(
    await page
      .getByRole("switch", { name: "Automatically follow redirects" })
      .isChecked(),
    false,
  );
  await click(page, "Reset to defaults");
  assert.equal(
    await page.getByLabel("Request timeout", { exact: true }).inputValue(),
    "30",
  );
  await click(page, "Cookies");
  await page.getByText("Sample passed the basic attribute checks.").waitFor();
  await page
    .getByLabel("Sample request URL")
    .fill("http://example.test/elsewhere");
  await page.getByText("Secure requires HTTPS.").waitFor();
  await click(page, "Close");
  await page.getByRole("button", { name: /^Params/ }).click();
  const url = page.getByLabel("Request URL");
  let sent = 0;
  page.on("request", (r) => {
    if (r.url().startsWith(base + "/api/demo")) sent++;
  });
  await url.fill(base + "/api/demo?limit=1");
  await click(page, "Send");
  await page
    .locator(".code")
    .getByText(/Maya Sharma/)
    .first()
    .waitFor();
  await url.fill(base + "/api/demo?limit=3");
  await click(page, "Send");
  await page
    .locator(".code")
    .getByText(/Alex Morgan/)
    .first()
    .waitFor();
  await click(page, "Compare");
  await page
    .locator(".diffLines .added")
    .filter({ hasText: "Alex Morgan" })
    .first()
    .waitFor();
  await page.getByLabel("Changes only").check();
  assert.equal(await page.locator(".diffLines .same").count(), 0);
  if (process.env.RELAY_UI_CHECK)
    await page.screenshot({ path: "relay-compare-check.png" });
  await page.getByLabel("Compare section").selectOption("Headers");
  assert.equal(sent, 2);
  console.log(
    "Settings persistence, offline cookie attributes and comparing responses without re-sending passed",
  );
}
async function checkAccountFlow(page, base) {
  await page.goto(base);
  await page.getByText("Start your workspace").waitFor();
  if (process.env.RELAY_UI_CHECK)
    await page.screenshot({ path: "relay-home-check.png" });
  await click(page, "Sign up");
  await page.getByText("Create your Hulak account", { exact: true }).waitFor();
  await page.getByLabel("Full name").fill("Test Account");
  await page.getByLabel("Username", { exact: true }).fill("demo.test-reader");
  const email = "browser-recovery@example.org";
  await page.getByLabel("Email", { exact: true }).fill(email);
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("test-data-only");
  await click(page, "Show password");
  assert.equal(await password.getAttribute("type"), "text");
  await click(page, "Hide password");
  await page.getByLabel("Stay signed in").uncheck();
  if (process.env.RELAY_UI_CHECK)
    await page.screenshot({ path: "relay-signup-check.png" });
  await click(page, "Create account");
  await page.getByLabel("Account", { exact: true }).waitFor();
  await click(page, "Account");
  await page.getByText("Test Account", { exact: true }).waitFor();
  await page.getByText("@demo.test-reader", { exact: true }).waitFor();
  await click(page, "Log out");
  await click(page, "Log in / Register");
  await page.getByText("Sign in to Hulak", { exact: true }).waitFor();
  if (process.env.RELAY_UI_CHECK)
    await page.screenshot({ path: "relay-login-check.png" });
  await page.setViewportSize({ width: 390, height: 790 });
  await page.getByLabel("Email or username", { exact: true }).fill(email);
  await click(page, "Forgot password?");
  await click(page, "Send reset link");
  await page.locator(".accessNotice").waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  const message = outbox.find(
    (m) => m.to === email && m.subject === "Reset your Hulak password",
  );
  assert.ok(message);
  const link = message.text.match(/#reset\/[a-f0-9]{64}\/[a-f0-9]{64}/)[0];
  await page.goto(base + "/?from=mail" + link);
  await page
    .getByLabel("New password", { exact: true })
    .fill("new-example-password");
  await page.getByLabel("Confirm new password").fill("new-example-password");
  await click(page, "Update password");
  await page.getByText(/Password updated/).waitFor();
  assert.equal(new URL(page.url()).hash, "");
  await page
    .getByLabel("Email or username", { exact: true })
    .fill("demo.test-reader");
  await password.fill("new-example-password");
  await click(page, "Log in");
  await page.getByLabel("Account", { exact: true }).waitFor();
  console.log(
    "Guest home, registration, profile, login and mock email password reset passed",
  );
}
async function checkVariableWorkflows() {
  const variablesPage = await browser.newPage({
    viewport: { width: 1440, height: 870 },
  });
  variablesPage.setDefaultTimeout(6500);
  await variablesPage.goto(base);
  const envFixture = {
    name: "Relay fixture",
    _postman_variable_scope: "environment",
    values: [
      { key: "baseUrl", value: base },
      { key: "limit", value: "2" },
      { key: "TOKEN", type: "secret", value: "relay-test-secret" },
      { key: "disabled", value: "dummy", enabled: false },
    ],
  };
  const fixtureFile = (data) => ({
    name: "scopes.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await variablesPage
    .locator(".emptyWorkspace input[type=file]")
    .setInputFiles(fixtureFile(envFixture));
  await variablesPage.getByText(/4 imported into Relay fixture/).waitFor();
  await click(variablesPage, "Close");
  await click(variablesPage, "New request");
  assert.equal(
    await variablesPage
      .getByLabel("Active environment", { exact: true })
      .inputValue(),
    "Local",
  );
  await variablesPage
    .locator("footer input[type=file]")
    .setInputFiles(fixtureFile(envFixture));
  await variablesPage.getByText(/4 imported into Relay fixture/).waitFor();
  const exported = variablesPage.waitForEvent("download");
  await click(variablesPage, "Export environment");
  const downloadEnv = await exported;
  const contents = JSON.parse(await readFile(await downloadEnv.path(), "utf8"));
  assert.equal(contents._postman_variable_scope, "environment");
  assert.deepEqual(
    contents.values.map((v) => v.key),
    ["baseUrl", "limit", "disabled"],
  );
  assert.equal(contents.values.at(-1).enabled, false);
  await variablesPage.getByLabel("Postman variable file").setInputFiles(
    fixtureFile({
      _postman_variable_scope: "globals",
      values: [
        { key: "baseUrl", value: "https://example.invalid" },
        { key: "prefix", value: "example" },
      ],
    }),
  );
  await variablesPage.getByText(/2 imported into Globals/).waitFor();
  await click(variablesPage, "Save variables");
  assert.equal(
    await variablesPage
      .getByLabel("Active environment", { exact: true })
      .inputValue(),
    "Relay fixture",
  );
  assert.ok(
    !(await variablesPage.evaluate(() =>
      JSON.stringify(localStorage).includes("relay-test-secret"),
    )),
  );
  const requestInput = variablesPage.getByLabel("Request URL");
  const completions = variablesPage.getByRole("listbox", {
    name: "Variable suggestions",
  });
  await requestInput.pressSequentially("{{");
  await completions.waitFor();
  assert.ok(!(await completions.innerText()).includes("relay-test-secret"));
  assert.ok(!(await completions.innerText()).includes("disabled"));
  assert.equal(
    await completions.getByRole("option", { name: /baseUrl/ }).count(),
    1,
  );
  await requestInput.press("ArrowDown");
  await requestInput.press("ArrowUp");
  if (process.env.RELAY_UI_CHECK)
    await variablesPage.screenshot({ path: "relay-suggest-check.png" });
  await requestInput.press("Enter");
  assert.equal(await requestInput.inputValue(), "{{baseUrl}}");
  assert.equal(await variablesPage.locator(".badge").count(), 0);
  await requestInput.fill("{{baseUrl}}/api/demo?limit={{lim");
  await completions
    .getByRole("option", { name: "limit · Environment" })
    .click();
  assert.equal(
    await requestInput.inputValue(),
    "{{baseUrl}}/api/demo?limit={{limit}}",
  );
  await click(variablesPage, "View variables");
  const pane = variablesPage.locator(".varPane");
  await pane.getByText("limit", { exact: true }).waitFor();
  assert.ok(!(await pane.innerText()).includes("relay-test-secret"));
  if (process.env.RELAY_UI_CHECK)
    await variablesPage.screenshot({ path: "relay-variables-check.png" });
  await pane.getByLabel("Search variables").fill("lim");
  assert.equal(await pane.locator(".quickValue").count(), 1);
  await click(variablesPage, "Edit limit");
  await pane.getByLabel("Value for limit").fill("1");
  await pane.getByLabel("Value for limit").press("Enter");
  await pane.waitFor({ state: "hidden" });
  const param = variablesPage.getByLabel("Parameter 0 1", { exact: true });
  await param.fill("{{li");
  await param.press("Enter");
  assert.equal(await param.inputValue(), "{{limit}}");
  await variablesPage.locator("article > .tabs").getByText("Headers").click();
  await variablesPage.getByLabel("Header key 1").fill("X-Fixture");
  const fixtureHeader = variablesPage.getByLabel("Header value 1");
  await fixtureHeader.fill("{{pre");
  await fixtureHeader.press("Tab");
  assert.equal(await fixtureHeader.inputValue(), "{{prefix}}");
  await fixtureHeader.pressSequentially("-{{$randomHex");
  await fixtureHeader.press("Enter");
  assert.equal(
    await fixtureHeader.inputValue(),
    "{{prefix}}-{{$randomHexColor}}",
  );
  const sent = variablesPage.waitForRequest(base + "/api/demo?limit=1");
  await click(variablesPage, "Send");
  assert.match((await sent).headers()["x-fixture"], /^example-#[0-9a-f]{6}$/);
  await variablesPage.locator(".badge").filter({ hasText: /200/ }).waitFor();
  await variablesPage
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  await variablesPage.getByLabel("Body type").selectOption("json");
  const rawBody = variablesPage.getByLabel("Request body", { exact: true });
  await rawBody.fill('{"n":"{{li}}"}');
  await rawBody.press("End");
  for (let i = 0; i < 4; i++) await rawBody.press("ArrowLeft");
  await rawBody.pressSequentially("m");
  await rawBody.press("Tab");
  assert.equal(await rawBody.inputValue(), '{"n":"{{limit}}"}');
  await rawBody.fill('{"n":{{limit}}}');
  await click(variablesPage, "Schema");
  await variablesPage
    .getByLabel("JSON Schema", { exact: true })
    .fill('{"type":"object","properties":{"n":{"type":"integer"}}}');
  await click(variablesPage, "Validate body");
  await variablesPage.getByText("Body matches schema.").waitFor();
  await rawBody.fill('{"n":"{{TOKEN}}"}');
  await click(variablesPage, "Validate body");
  await variablesPage.getByText(/non-private variables/).waitFor();
  assert.ok(
    !(await variablesPage.locator(".bodySchema").innerText()).includes(
      "relay-test-secret",
    ),
  );
  await click(variablesPage, "Schema");
  await rawBody.fill("");
  await click(variablesPage, "Authorization");
  await variablesPage.getByLabel("Auth type").selectOption("bearer");
  const bearer = variablesPage.getByLabel("Token", { exact: true });
  await bearer.pressSequentially("{{to");
  await completions
    .getByRole("option", { name: "TOKEN · Environment" })
    .click();
  assert.equal(await bearer.inputValue(), "{{TOKEN}}");
  await bearer.press("Escape");
  await variablesPage.getByLabel("Auth type").selectOption("none");
  await requestInput.press("Control+Shift+s");
  await variablesPage
    .getByLabel("Destination request name")
    .fill("Saved fixture");
  await click(variablesPage, "Save as");
  await variablesPage
    .locator(".tree .entry")
    .filter({ hasText: "Saved fixture" })
    .waitFor();
  await variablesPage.reload();
  await variablesPage
    .locator(".tree .entry")
    .filter({ hasText: "Saved fixture" })
    .click();
  assert.equal(await variablesPage.locator(".tree .entry").count(), 2);
  const beforePaste = await requestInput.inputValue();
  let pastedSends = 0;
  variablesPage.on("request", (req) => {
    if (req.url().includes("/api/demo")) pastedSends++;
  });
  await requestInput.evaluate((input, url) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      "text/plain",
      "curl -X POST '" + url + "/api/demo' -d 'label=fixture'",
    );
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, base);
  await variablesPage.getByLabel("cURL command").waitFor();
  assert.equal(await requestInput.inputValue(), beforePaste);
  await click(variablesPage, "Import request");
  assert.equal(await requestInput.inputValue(), base + "/api/demo");
  assert.equal(
    await variablesPage.getByLabel("HTTP method").inputValue(),
    "POST",
  );
  assert.equal(pastedSends, 0);
  await variablesPage.close();
  console.log(
    "Variable files, keyboard and pointer completion, live editing, Save as and cURL paste passed",
  );
}
try {
  for (const check of [
    checkSelectionAndFolders,
    checkScriptPaneResize,
    checkAuthLayout,
    checkLoadingStates,
    checkAccountFlow,
    checkCollectionParity,
    checkBodyParity,
    checkResponseParity,
    checkRequestDetails,
    checkHistoryParity,
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 870 },
    });
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => console.error("Browser exception", e.message));
    try {
      await check(page, base);
    } catch (error) {
      if (process.env.RELAY_UI_CHECK)
        await page.screenshot({ path: "relay-parity-error.png" });
      throw error;
    } finally {
      await page.close();
    }
  }
  await checkAuthorization(browser, base);
  await checkVariableWorkflows();
  const sandboxPage = await browser.newPage();
  sandboxPage.setDefaultTimeout(10000);
  await sandboxPage.goto(base);
  await sandboxPage
    .locator(".emptyWorkspace input[type=file]")
    .setInputFiles("fixtures/relay-isolated.postman_collection.json");
  const checks = [
    ["Read fixture", ["Read status", "Ordered query", "Variable header"]],
    ["Create fixture", ["Create status", "JSON body"]],
    ["Submit fixture", ["Form body"]],
  ];
  for (const [name, tests] of checks) {
    await sandboxPage.locator(".entry").filter({ hasText: name }).click();
    await click(sandboxPage, "Scripts");
    await click(sandboxPage, "Post-response");
    await click(sandboxPage, "Send");
    assert.equal(await sandboxPage.locator("dialog.relayConfirm").count(), 0);
    await sandboxPage.locator(".badge").waitFor();
    await click(sandboxPage, "Test");
    for (const test of tests)
      await sandboxPage
        .locator(".code")
        .getByText("PASS " + test)
        .waitFor();
  }
  await click(sandboxPage, "Organize Relay isolated check");
  const collectionDownload = sandboxPage.waitForEvent("download");
  await click(sandboxPage, "Export collection");
  await respondToPopup(sandboxPage);
  await respondToPopup(sandboxPage);
  const standalone = JSON.parse(
    await readFile(await (await collectionDownload).path(), "utf8"),
  );
  assert.equal(standalone.info.name, "Relay isolated check");
  assert.equal(
    standalone.variable.find((v) => v.key === "baseUrl").value,
    base,
  );
  assert.equal(standalone.item[1].item.length, 2);
  await click(sandboxPage, "Save as example");
  await respondToPopup(sandboxPage, "Confirm", "Offline form");
  await click(sandboxPage, "Clear response");
  await requestAction(sandboxPage, "Request settings");
  await sandboxPage.getByText("Offline form").waitFor();
  await click(sandboxPage, "Replay");
  await sandboxPage
    .locator(".badge")
    .getByText(/Example/)
    .waitFor();
  const tabAction = async (name, action) => {
    await sandboxPage
      .locator(".tabScroll")
      .getByTitle(name, { exact: true })
      .click({ button: "right" });
    await sandboxPage
      .getByRole("menuitem", { name: action, exact: true })
      .click();
  };
  await tabAction("Read fixture", "Pin tab");
  await tabAction("Create fixture", "Close other tabs");
  assert.equal(await sandboxPage.locator(".tabScroll > div").count(), 2);
  await tabAction("Read fixture", "Reopen closed tab");
  assert.equal(
    await sandboxPage.getByLabel("Request name").inputValue(),
    "Submit fixture",
  );
  await tabAction("Read fixture", "Unpin tab");
  await click(sandboxPage, "Customize sidebar");
  await sandboxPage.getByRole("checkbox", { name: "Monitors" }).check();
  await click(sandboxPage, "Close sidebar settings");
  await sandboxPage
    .getByRole("button", { name: "Open API monitor", exact: true })
    .waitFor();
  await sandboxPage.getByTitle("New request").click();
  await sandboxPage
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  await sandboxPage.getByRole("radio", { name: "binary" }).check();
  await sandboxPage.getByLabel("Upload file 1").setInputFiles({
    name: "relay-data.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("local-only"),
  });
  await click(sandboxPage, "Local files");
  await sandboxPage
    .getByPlaceholder("Search attached files")
    .fill("relay-data");
  await click(sandboxPage, "Detach relay-data.txt");
  assert.equal(await sandboxPage.getByTitle("Clear file").count(), 0);
  await sandboxPage.getByTitle("Choose file").waitFor();
  await sandboxPage.close();
  console.log(
    "Isolated collection: three HTTP requests, six Postman assertions, export and replay passed",
  );
  const probe = await browser.newPage({
    viewport: { width: 1440, height: 870 },
  });
  probe.setDefaultTimeout(15000);
  await probe.goto(base);
  await click(probe, "New request");
  await probe.getByLabel("Request name").fill("Relay fixture");
  await probe.getByLabel("HTTP method").selectOption("POST");
  const probeUrl = probe.getByLabel("Request URL");
  await probeUrl.fill(base + "/api/demo");
  await probe
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  const probeBody = probe.getByLabel("Request body", { exact: true });
  const formats = probe.getByLabel("Body type");
  await probeBody.fill(
    '{"name":"Probe","tags":["blue","orange"],"active":true}',
  );
  await click(probe, "Beautify");
  const source = await probeBody.inputValue();
  await click(probe, "Schema");
  const schema = probe.getByLabel("JSON Schema", { exact: true });
  await schema.fill('{"type":"object","required":["missing"]}');
  await click(probe, "Validate body");
  await probe.getByText(/Mismatch at/).waitFor();
  await schema.fill('{"type":"object","required":["name"]}');
  await click(probe, "Validate body");
  await probe.getByText("Body matches schema.").waitFor();
  await click(probe, "Schema");
  await formats.selectOption("xml");
  await probeBody.fill("<root><x>one</x><x>two</x></root>");
  await click(probe, "Beautify");
  assert.equal(
    await probeBody.inputValue(),
    "<root>\n  <x>one</x>\n  <x>two</x>\n</root>",
  );
  await probeBody.fill(source);
  await formats.selectOption("json");
  assert.deepEqual(
    await probeBody.evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(el).backgroundColor,
    ]),
    ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"],
  );
  assert.ok(source.includes("\n"));
  for (const format of ["html", "xml", "javascript", "text", "json"]) {
    await formats.selectOption(format);
    assert.equal(await probeBody.inputValue(), source);
  }
  if (process.env.RELAY_UI_CHECK)
    await probe.screenshot({ path: "relay-request-check.png" });
  let sentCount = 0;
  probe.on("request", (request) => {
    if (request.url().startsWith(base + "/api/")) sentCount++;
  });
  await click(probe, "Send");
  await probe.locator(".badge").filter({ hasText: /201/ }).waitFor();
  await probe.getByLabel("HTTP method").selectOption("GET");
  await probeUrl.fill(base + "/api/bytes");
  await click(probe, "Send options");
  const saved = probe.waitForEvent("download");
  await click(probe, "Send and Download");
  assert.deepEqual(await readFile(await (await saved).path()), fixtureBytes);
  const previous = probe.getByLabel("Response history");
  await previous.selectOption({ index: 1 });
  await probe.locator(".badge").filter({ hasText: /201/ }).waitFor();
  await previous.selectOption({ index: 0 });
  await probe.getByText(/Binary response/).waitFor();
  assert.equal(sentCount, 2);
  await probeUrl.fill(base + "/api/demo?limit=3&page=1");
  await click(probe, "Send");
  await probe.getByText("Maya Sharma", { exact: false }).first().waitFor();
  await click(probe, "Table");
  await probe.getByLabel("Filter response table").fill("Maya Sharma");
  assert.equal(await probe.locator(".responseTable tbody tr").count(), 1);
  await click(probe, "Filter");
  await probe.getByLabel("JSONPath").fill("$.data[*].name");
  await click(probe, "Apply");
  await probe
    .locator(".pathFilter pre")
    .getByText(/Maya Sharma/)
    .waitFor();
  await click(probe, "Close filter");
  await click(probe, "Scripts");
  await click(probe, "Post-response");
  await probe.getByLabel("More script actions").click();
  await click(probe, "Insert visualizer");
  await click(probe, "Send");
  await click(probe, "Visualize");
  await probe
    .locator(".safeMarkup td")
    .getByText("Maya Sharma", { exact: true })
    .waitFor();
  assert.equal(await probe.locator(".safeMarkup tr").count(), 3);
  await probe
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  await probe.getByLabel("Response timing").hover();
  await probe.getByText("Waiting for headers").waitFor();
  await click(probe, "Scripts");
  await click(probe, "Post-response");
  await probe.getByLabel("Post-response script").fill("");
  let unsafe = 0;
  probe.on("request", (req) => {
    if (req.url().includes("/api/forbidden-preview")) unsafe++;
  });
  await probeUrl.fill(base + "/api/preview-test");
  await click(probe, "Send");
  await probe
    .locator(".code")
    .getByText(/Local preview/)
    .waitFor();
  await click(probe, "Preview");
  await probe.getByRole("heading", { name: "Local preview" }).waitFor();
  assert.equal(await probe.locator(".safeMarkup :is(img,script,a)").count(), 0);
  assert.equal(await probe.evaluate(() => window.previewRan), undefined);
  assert.equal(unsafe, 0);
  await probeUrl.fill(base + "/api/preview-test?xml");
  await click(probe, "Send");
  await probe.locator(".code").getByText(/Cyan/).waitFor();
  await click(probe, "Filter");
  await probe.getByLabel("XPath").fill("//item/text()");
  await click(probe, "Apply");
  await probe.locator(".pathFilter pre").getByText(/Cyan/).waitFor();
  const methodPicker = probe.getByRole("combobox", {
    name: "HTTP method",
    exact: true,
  });
  await methodPicker.selectOption("custom");
  await respondToPopup(probe, "Confirm", "propfind");
  await probe.locator("dialog.relayConfirm").waitFor({ state: "detached" });
  await methodPicker
    .locator("option:checked")
    .filter({ hasText: "PROPFIND" })
    .waitFor({ state: "attached" });
  assert.equal(await methodPicker.inputValue(), "PROPFIND");
  const propfind = probe.waitForRequest(
    (req) =>
      req.method() === "PROPFIND" &&
      req.url() === base + "/api/preview-test?xml",
  );
  await click(probe, "Send");
  await propfind;
  await probe.locator(".badge").filter({ hasText: /200/ }).waitFor();
  if (process.env.RELAY_UI_CHECK)
    await probe.screenshot({ path: "relay-response-check.png" });
  await probe.close();
  console.log(
    "Raw format switching, direct download and offline response history passed",
  );
  const releaseUrl = "https://github.com/Munalthapa710/hulak-downloads/releases";
  for (const [platform, agent, touch, file] of [
    ["MacIntel", "Macintosh", 0, "Hulak-1.0.0-universal.dmg"],
    ["Linux x86_64", "Linux x86_64", 0, "Hulak-1.0.0.AppImage"],
    ["MacIntel", "Macintosh", 5, null],
    ["Linux armv8l", "Android", 5, null],
    ["", "Unknown", 0, null],
  ]) {
    const page = await browser.newPage({ userAgent: agent });
    try {
      await page.addInitScript(([platform, touch]) => {
        Object.defineProperties(navigator, {
          userAgentData: { value: undefined },
          platform: { value: platform },
          maxTouchPoints: { value: touch },
        });
      }, [platform, touch]);
      await page.goto(base);
      const link = page.locator("header .desktopDownload");
      assert.equal(await link.getAttribute("download"), file);
      assert.equal(await link.getAttribute("href"),
        file ? `${releaseUrl}/download/v1.0.0/${file}` : `${releaseUrl}/tag/v1.0.0`);
      if (file) {
        await click(page, "Install web app");
        const help = page.getByRole("dialog", { name: "Install Hulak" });
        await help.getByText(/Chrome or Edge/).waitFor();
        if (platform === "MacIntel") await help.getByText(/Add to Dock/).waitFor();
        await help.getByRole("button", { name: "Done" }).click();
        await page.route(`${releaseUrl}/download/v1.0.0/${file}`, (route) =>
          route.fulfill({
            headers: { "Content-Disposition": `attachment; filename=${file}` },
            contentType: "application/octet-stream",
            body: "desktop installer fixture",
          }),
        );
        const download = page.waitForEvent("download");
        await link.click();
        assert.equal((await download).suggestedFilename(), file);
      }
    } finally {
      await page.close();
    }
  }
  const demoPage = await browser.newPage();
  await demoPage.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { platform: "Windows" } });
  });
  let automatic = 0;
  demoPage.on("request", (req) => {
    if (req.url().startsWith(base + "/api/demo")) automatic++;
  });
  await demoPage.goto(base);
  await demoPage.getByText("Start your workspace").waitFor();
  await demoPage.evaluate(() => {
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    offer.prompt = async () => window.dispatchEvent(new Event("appinstalled"));
    window.dispatchEvent(offer);
  });
  await click(demoPage, "Install web app");
  await demoPage.locator(".installWebApp").waitFor({ state: "detached" });
  const installer = "Hulak.Setup.1.0.0.exe";
  const installerUrl = `https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/${installer}`;
  const downloadApp = demoPage.getByRole("link", { name: "Download Hulak for Windows" });
  assert.equal(await downloadApp.getAttribute("href"), installerUrl);
  // Simulate GitHub's attachment response without downloading the installer in CI.
  await demoPage.route(installerUrl, (route) => route.fulfill({
    headers: { "Content-Disposition": `attachment; filename=${installer}` },
    contentType: "application/octet-stream",
    body: "installer fixture",
  }));
  async function checkInstallerDownload() {
    const before = demoPage.url();
    const download = demoPage.waitForEvent("download");
    await downloadApp.click();
    const file = await download;
    assert.equal(file.suggestedFilename(), installer);
    assert.equal(await file.failure(), null);
    assert.equal(demoPage.url(), before);
  }
  await checkInstallerDownload();
  await demoPage.locator("header .hulakLogo").waitFor();
  await demoPage.waitForFunction(() => {
    const logo = document.querySelector("header .hulakLogo");
    return logo?.complete && logo.naturalWidth > 0;
  });
  const favicon = await demoPage.locator('link[rel="icon"]').getAttribute("href");
  assert.equal((await demoPage.request.get(new URL(favicon, base).href)).status(), 200);
  assert.equal(await demoPage.locator(".tree .entry").count(), 0);
  assert.equal(await demoPage.getByRole("button", { name: "Import Sample Collection" }).count(), 0);
  await importBrowserRequests(demoPage, base);
  await demoPage.getByLabel("Request URL").waitFor();
  await checkInstallerDownload();
  assert.equal(automatic, 0);
  assert.equal(await demoPage.locator(".tree .containerName").count(), 2);
  const tokenPage = await browser.newPage();
  tokenPage.setDefaultTimeout(10000);
  await tokenPage.goto(base);
  await importBrowserRequests(tokenPage, base);
  await tokenPage.route("**/api/demo?token-fixture=1", async (route) => {
    await route.fulfill({ json: { access_token: "fixture-access-token" } });
  });
  await tokenPage.getByLabel("Request URL").fill(base + "/api/demo?token-fixture=1");
  await click(tokenPage, "Scripts");
  await click(tokenPage, "Post-response");
  await tokenPage.getByLabel("Post-response script").fill(
    'var res = JSON.parse(responseBody);\npm.collectionVariables.set("TOKEN", res.access_token);',
  );
  await click(tokenPage, "Send");
  await tokenPage.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  assert.equal(await tokenPage.locator("dialog.relayConfirm").count(), 0);
  await tokenPage.getByLabel("Post-response script").fill("");
  await tokenPage.locator("article > .tabs").getByRole("button", { name: "Headers", exact: true }).click();
  await tokenPage.getByLabel("Header key 1").fill("Authorization");
  await tokenPage.getByLabel("Header value 1").fill("Bearer {{TOKEN}}");
  const tokenRequest = tokenPage.waitForRequest(base + "/api/demo?token-fixture=1");
  await click(tokenPage, "Send");
  assert.equal((await tokenRequest).headers().authorization, "Bearer fixture-access-token");
  await tokenPage.close();
  const blank = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  blank.setDefaultTimeout(7000);
  await blank.goto(base);
  await click(blank, "New request");
  assert.equal(await blank.getByLabel("Request URL").inputValue(), "");
  await blank.setViewportSize({ width: 1280, height: 800 });
  await blank.reload();
  await blank.getByLabel("Request URL").waitFor();
  assert.equal(await blank.locator(".tree .containerName").count(), 1);
  await importBrowserRequests(blank, base);
  await blank
    .locator(".tree .entry")
    .filter({ hasText: "List users" })
    .waitFor();
  assert.equal(await blank.locator(".tree .containerName").count(), 3);
  await blank
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  await blank.getByLabel("Body type").selectOption("json");
  const bodyInput = blank.getByLabel("Request body", { exact: true });
  const payload = JSON.stringify(
    {
      name: 'Jane "test"',
      id: -42,
      active: true,
      list: Array(50).fill(null),
      long: "x".repeat(240),
    },
    null,
    2,
  );
  await bodyInput.fill(payload);
  const mirror = blank.locator(".jsonMirror");
  assert.equal(await mirror.textContent(), payload);
  assert.equal(
    await mirror
      .locator(".jsonKey")
      .first()
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(133, 213, 255)",
  );
  assert.equal(
    await mirror
      .locator(".jsonValue")
      .first()
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(255, 145, 123)",
  );
  assert.equal(
    await blank.locator(".jsonLines").textContent(),
    payload
      .split("\n")
      .map((_, i) => i + 1)
      .join("\n"),
  );
  await bodyInput.evaluate((el) => {
    el.scrollTop = 520;
    el.scrollLeft = 105;
  });
  await blank.waitForFunction(() => {
    const input = document.querySelector(".jsonBody textarea");
    const mirror = document.querySelector(".jsonMirror");
    return (
      input.scrollTop > 0 &&
      input.scrollLeft > 0 &&
      input.scrollTop === mirror.scrollTop &&
      input.scrollLeft === mirror.scrollLeft &&
      input.scrollTop === document.querySelector(".jsonLines").scrollTop
    );
  });
  assert.equal(await bodyInput.inputValue(), payload);
  await bodyInput.fill('{"name": "in progress');
  assert.equal(
    await mirror.locator(".jsonValue").textContent(),
    '"in progress',
  );
  await bodyInput.fill("");
  await click(blank, "Authorization");
  await blank.getByLabel("Auth type").selectOption("bearer");
  const token = blank.getByLabel("Token", { exact: true });
  await token.fill("literal-only");
  assert.equal(await token.getAttribute("type"), "password");
  await click(blank, "Show token");
  assert.equal(await token.getAttribute("type"), "text");
  await click(blank, "Hide token");
  assert.equal(await token.getAttribute("type"), "password");
  await token.fill("");
  await token.pressSequentially("{{");
  assert.equal(await token.getAttribute("type"), "text");
  assert.equal(await blank.locator(".tokenEye").count(), 0);
  await token.press("Backspace");
  assert.equal(await token.getAttribute("type"), "password");
  await token.pressSequentially("{TOKEN}}");
  assert.equal(await token.inputValue(), "{{TOKEN}}");
  await token.press("Escape");
  await blank.mouse.move(0, 0);
  await token.hover();
  const secret = blank.getByLabel("Value for TOKEN");
  assert.equal(await secret.getAttribute("type"), "password");
  assert.equal(
    await blank.getByLabel("Token scope").inputValue(),
    "Collection",
  );
  await secret.pressSequentially("dummy-first");
  assert.equal(await secret.inputValue(), "dummy-first");
  await blank.reload();
  await click(blank, "Authorization");
  assert.equal(await token.inputValue(), "{{TOKEN}}");
  await token.click();
  assert.equal(await secret.inputValue(), "dummy-first");
  await click(blank, "Show token");
  assert.equal(await secret.getAttribute("type"), "text");
  await click(blank, "Hide token");
  assert.equal(await secret.getAttribute("type"), "password");
  await secret.press("Enter");
  await token.click();
  await blank
    .locator(".tokenCard")
    .getByText("Collection", { exact: true })
    .waitFor();
  assert.equal(await secret.inputValue(), "dummy-first");
  assert.equal(await secret.getAttribute("type"), "password");
  await click(blank, "Show token");
  assert.equal(await secret.getAttribute("type"), "text");
  assert.equal(await secret.inputValue(), "dummy-first");
  await secret.fill("dummy-second");
  await click(blank, "Save token");
  await token.click();
  const pasteToken = (text) => secret.evaluate((input, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    input.dispatchEvent(new ClipboardEvent("paste", {
      clipboardData, bubbles: true, cancelable: true,
    }));
  }, text);
  await secret.focus();
  await pasteToken("   ");
  assert.equal(await secret.inputValue(), "dummy-second");
  assert.equal(await secret.getAttribute("type"), "password");
  await pasteToken("x".repeat(8193));
  await blank.locator(".tokenCard [role=alert]").waitFor();
  await pasteToken("  dummy-pasted\n");
  await secret.waitFor({ state: "detached" });
  assert.equal(await token.inputValue(), "{{TOKEN}}");
  const sentToken = blank.waitForRequest(base + "/api/demo?limit=3&page=1");
  await click(blank, "Send");
  assert.equal(
    (await sentToken).headers().authorization,
    "Bearer dummy-pasted",
  );
  assert.ok(
    await blank.evaluate(
      () => !/dummy-first|dummy-second|dummy-pasted/.test(JSON.stringify(localStorage)),
    ),
  );
  await blank.reload();
  await click(blank, "Authorization");
  assert.equal(await token.inputValue(), "{{TOKEN}}");
  await token.click();
  await blank.getByText("Saved privately in this tab", { exact: true }).waitFor();
  assert.equal(await secret.getAttribute("type"), "password");
  await click(blank, "Show token");
  assert.equal(await secret.inputValue(), "dummy-pasted");
  await pasteToken("dummy-replacement");
  await secret.waitFor({ state: "detached" });
  await blank.reload();
  const afterRefresh = blank.waitForRequest(base + "/api/demo?limit=3&page=1");
  await click(blank, "Send");
  assert.equal((await afterRefresh).headers().authorization, "Bearer dummy-replacement");
  await blank.locator(".badge").waitFor();
  assert.ok(await blank.evaluate(() => !JSON.stringify(localStorage).includes("dummy-replacement")));
  await click(blank, "Organize Users");
  await click(blank, "Delete collection");
  assert.match(
    await blank.locator("dialog.relayConfirm p").innerText(),
    /Users.*5 requests/,
  );
  await respondToPopup(blank, "Cancel");
  assert.equal(await blank.locator(".tree .containerName").count(), 3);
  for (const group of ["Users", "Projects", "My collection"]) {
    if (group !== "Users") await click(blank, "Organize " + group);
    await click(blank, "Delete collection");
    await respondToPopup(blank);
    await blank
      .getByRole("button", { name: "Organize " + group, exact: true })
      .waitFor({ state: "detached" });
    if (group === "Users") {
      assert.ok(await blank.evaluate(() => !JSON.stringify(sessionStorage).includes("dummy-replacement")));
      assert.equal(await blank.locator(".tree .containerName").count(), 2);
      assert.equal(
        await blank.getByLabel("Request name").inputValue(),
        "New request",
      );
    }
  }
  assert.equal(await blank.getByRole("button", { name: "Save", exact: true }).count(), 0);
  await blank.reload();
  await blank.getByText("Start your workspace").waitFor();
  await blank.close();
  await demoPage.addStyleTag({ content: "button{transition:none!important}" });
  const response = demoPage.waitForResponse(base + "/api/demo?limit=3&page=1");
  await click(demoPage, "Send");
  const usersResponse = await response;
  await demoPage.mouse.move(0, 0);
  assert.equal(usersResponse.status(), 200);
  assert.match(usersResponse.headers()["content-type"], /^application\/json/);
  assert.equal((await usersResponse.json()).data.length, 3);
  await demoPage.getByText("Maya Sharma", { exact: false }).first().waitFor();
  const posted = await demoPage.request.post(base + "/api/demo", {
    data: { name: "Local" },
  });
  assert.equal(posted.status(), 201);
  assert.deepEqual(await posted.json(), {
    method: "POST",
    received: { name: "Local" },
  });
  assert.equal(
    (await demoPage.request.get(base + "/api/demo.js")).status(),
    404,
  );
  assert.deepEqual(
    await demoPage.evaluate(() =>
      ["article", "aside", ".bar .primary", ".tabs .active"].map(
        (selector) =>
          getComputedStyle(document.querySelector(selector)).backgroundColor,
      ),
    ),
    [
      "rgb(33, 33, 33)",
      "rgb(38, 38, 38)",
      "rgb(48, 104, 197)",
      "rgb(48, 48, 48)",
    ],
  );
  const draft = demoPage.getByLabel("Request name");
  await draft.fill("Unsaved demo draft");
  await click(demoPage, "Toggle sidebar");
  assert.ok(!(await demoPage.locator("aside").isVisible()));
  await click(demoPage, "Collections");
  assert.ok(await demoPage.locator("aside").isVisible());
  await click(demoPage, "Side-by-side response");
  const left = await demoPage.locator(".editor").boundingBox(),
    right = await demoPage.locator(".response").boundingBox();
  assert.ok(right.x >= left.x + left.width - 1);
  await click(demoPage, "Side-by-side response");
  await demoPage.getByRole("button", { name: /^Console/ }).click();
  await demoPage.getByText("Request console", { exact: true }).waitFor();
  await click(demoPage, "Close console");
  await click(demoPage, "View variables");
  await click(demoPage, "Close");
  for (const width of [1024, 768, 390, 360]) {
    await demoPage.setViewportSize({ width, height: 844 });
    assert.ok(
      await demoPage.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("article").scrollWidth <=
            document.querySelector("article").clientWidth,
      ),
      "Workbench width " + width,
    );
    assert.equal(await draft.inputValue(), "Unsaved demo draft");
    assert.ok(
      await demoPage
        .getByRole("button", { name: "Send", exact: true })
        .isVisible(),
    );
  }
  await click(demoPage, "Envs");
  await click(demoPage, "Close");
  assert.equal(await draft.inputValue(), "Unsaved demo draft");
  await demoPage.close();
  console.log(
    "Workspace rail, split view, console, mobile breakpoints and draft preservation passed",
  );
  const library = await browser.newPage();
  library.setDefaultTimeout(7000);
  const legacy = JSON.stringify(
    ["Alpha", "Beta", "Gamma", "Delta"].map((name, i) =>
      make(name, i === 3 ? "Archive" : "Books", "GET", base + "/api/demo"),
    ),
  );
  await library.addInitScript((raw) => {
    if (!localStorage.getItem("relay-v1"))
      localStorage.setItem("relay-v1", raw);
  }, legacy);
  await library.goto(base);
  const folderButton = (name) =>
    library.locator(".tree .containerName").filter({ hasText: name });
  const entry = (name) =>
    library.locator(".tree .entry").filter({ hasText: name });
  const treeOrder = (page) =>
    page.locator(".collectionNode > button:first-child span").allTextContents();
  async function createFolder(parent, name) {
    await click(library, "Organize " + parent);
    await library.getByLabel("New folder name").fill(name);
    await click(library, "Create folder");
    await folderButton(name).waitFor();
  }
  await createFolder("Books", "Inventory");
  await createFolder("Inventory", "Details");
  await createFolder("Books", "Vacant");
  await library.reload();
  await folderButton("Vacant").waitFor();
  await folderButton("Details").waitFor();
  await entry("Alpha").dragTo(folderButton("Details"));
  await library
    .locator('.collectionNode[data-level="3"] .entry')
    .filter({ hasText: "Alpha" })
    .waitFor();
  await entry("Gamma").press("Alt+ArrowUp");
  assert.deepEqual(await treeOrder(library), [
    "Books",
    "Gamma",
    "Beta",
    "Inventory",
    "Details",
    "Alpha",
    "Vacant",
    "Archive",
    "Delta",
  ]);
  await entry("Gamma").dragTo(entry("Beta"), {
    targetPosition: {
      x: 30,
      y: (await entry("Beta").boundingBox()).height - 4,
    },
  });
  assert.deepEqual((await treeOrder(library)).slice(1, 3), ["Beta", "Gamma"]);
  await folderButton("Vacant").press("Alt+ArrowUp");
  await folderButton("Inventory").dragTo(folderButton("Archive"));
  await entry("Alpha").click();
  assert.equal(
    await library.getByLabel("Move or copy request").getAttribute("title"),
    "Archive / Inventory / Details",
  );
  await click(library, "Organize Beta");
  await library
    .getByRole("combobox", { name: "Move to" })
    .selectOption({ label: "Archive / Inventory / Details" });
  await click(library, "Move here");
  await entry("Beta").press("Alt+ArrowLeft");
  assert.equal(
    await entry("Beta").locator("..").getAttribute("data-level"),
    "2",
  );
  await entry("Beta").press("Alt+ArrowRight");
  assert.equal(
    await entry("Beta").locator("..").getAttribute("data-level"),
    "3",
  );
  await folderButton("Archive").press("Alt+ArrowUp");
  const expectedTree = [
    "Archive",
    "Delta",
    "Inventory",
    "Details",
    "Alpha",
    "Beta",
    "Books",
    "Gamma",
    "Vacant",
  ];
  assert.deepEqual(await treeOrder(library), expectedTree);
  await library.reload();
  await entry("Alpha").waitFor();
  assert.equal(
    await library.evaluate(() => localStorage.getItem("relay-v1")),
    legacy,
  );
  assert.deepEqual(await treeOrder(library), expectedTree);
  await folderButton("Details").click();
  assert.equal(await entry("Alpha").count(), 0);
  await library.getByPlaceholder("Search requests").fill("Alpha");
  await entry("Alpha").waitFor();
  await library.getByPlaceholder("Search requests").fill("Details");
  assert.deepEqual(
    await library.locator(".tree .entry span").allTextContents(),
    ["Alpha", "Beta"],
  );
  await library.getByPlaceholder("Search requests").fill("");
  await folderButton("Details").click();
  const exported = library.waitForEvent("download");
  await click(library, "Export");
  const buffer = await readFile(await (await exported).path());
  const imported = await browser.newPage();
  imported.setDefaultTimeout(7000);
  await imported.goto(base);
  await imported.locator(".emptyWorkspace input[type=file]").setInputFiles({
    name: "fixture.json",
    mimeType: "application/json",
    buffer,
  });
  await imported.locator(".entry").filter({ hasText: "Alpha" }).waitFor();
  assert.deepEqual(
    (await treeOrder(imported)).slice(-expectedTree.length),
    expectedTree,
  );
  await imported.close();
  await library.setViewportSize({ width: 390, height: 844 });
  await click(library, "Toggle collections");
  await click(library, "Organize Alpha");
  const organizer = library.getByRole("dialog", {
    name: "Organize collection",
  });
  assert.ok(
    await organizer.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().right <= innerWidth,
    ),
  );
  await click(library, "Move down");
  assert.deepEqual((await treeOrder(library)).slice(4, 6), ["Beta", "Alpha"]);
  assert.ok(
    await library.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector(".tree").scrollWidth <=
          document.querySelector(".tree").clientWidth,
    ),
  );
  await library.close();
  console.log(
    "Legacy migration, nested drags, keyboard and mobile ordering, reload and exported folder reimport passed",
  );
  const scoped = await browser.newPage();
  scoped.setDefaultTimeout(8500);
  await scoped.goto(base);
  await startDemo(scoped);
  await scoped.locator(".badge").waitFor();
  const sampleRequest = (name, auth) => ({
    name,
    request: { method: "GET", url: base + "/api/demo?zone={{zone}}", auth },
  });
  const scopeFixture = {
    info: { name: "Scoped" },
    auth: {
      type: "bearer",
      bearer: [{ key: "token", value: "{{dummyToken}}" }],
    },
    variable: [{ key: "zone", value: "root" }],
    item: [
      {
        name: "Outer",
        variable: [{ key: "zone", value: "outer" }],
        item: [
          {
            name: "Inner",
            item: [
              sampleRequest("Scoped list"),
              sampleRequest("Public list", { type: "noauth" }),
            ],
          },
        ],
      },
    ],
  };
  await scoped.locator("footer input[type=file]").setInputFiles({
    name: "scopes.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(scopeFixture)),
  });
  await scoped.locator(".entry").filter({ hasText: "Scoped list" }).click();
  const dialog = scoped.locator(".scopeEditor");
  async function settings() {
    await click(scoped, "Organize Inner");
    await click(scoped, "Folder settings");
    await dialog.waitFor();
  }
  await settings();
  for (const [index, key, value] of [
    [0, "zone", "inner"],
    [1, "dummyToken", "dummy-only"],
  ]) {
    await click(scoped, "Add folder variable");
    const field = dialog.locator("fieldset").nth(index);
    await field.getByLabel("Name").fill(key);
    await field.getByLabel("Value").fill(value);
  }
  await click(scoped, "Apply settings");
  const observations = [];
  scoped.on("request", (req) => {
    if (req.url().includes("/api/demo?zone="))
      observations.push([
        new URL(req.url()).searchParams.get("zone"),
        req.headers().authorization,
      ]);
  });
  const sendScoped = async () => {
    const response = scoped.waitForResponse((r) =>
      r.url().includes("/api/demo?zone="),
    );
    await click(scoped, "Send");
    await response;
    await scoped.getByRole("button", { name: "Send", exact: true }).waitFor();
  };
  const fieldURL = scoped.getByLabel("Request URL");
  const hint = scoped.locator(".urlHint");
  async function hoverToken(page, key) {
    const box = await page
      .locator('.urlMirror mark[data-key="' + key + '"]')
      .first()
      .boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator(".urlHint").waitFor();
  }
  await hoverToken(scoped, "zone");
  await hint.getByText("inner", { exact: true }).waitFor();
  await hint.getByText("Folder", { exact: true }).waitFor();
  await click(scoped, "Variables in request");
  await hint.locator(".urlVariableList button").first().click();
  await dialog.waitFor();
  await click(scoped, "Cancel");
  const originalURL = await fieldURL.inputValue();
  await fieldURL.fill("{{dummyToken}}/path/{{missing}}");
  await fieldURL.press("Home");
  await fieldURL.press("Alt+ArrowDown");
  await hint.getByText("Hidden", { exact: true }).waitFor();
  assert.ok(!(await hint.innerText()).includes("dummy-only"));
  await fieldURL.press("Escape");
  await hoverToken(scoped, "missing");
  assert.equal(await hint.locator("#urlValueHint span").first().textContent(), "");
  await click(scoped, "Edit missing");
  await hint.getByLabel("Variable scope").selectOption("Collection");
  await hint.getByLabel("Value for missing").fill(base);
  await fieldURL.click();
  await hoverToken(scoped, "missing");
  await hint.getByText("Collection", { exact: true }).waitFor();
  await hint.getByText(base, { exact: true }).waitFor();
  await click(scoped, "Edit missing");
  await hint.getByLabel("Value for missing").fill(base + "/v2");
  await hint.getByLabel("Value for missing").press("Enter");
  await hoverToken(scoped, "missing");
  await hint.getByText(base + "/v2", { exact: true }).waitFor();
  await click(scoped, "Edit missing");
  await hint.getByLabel("Value for missing").fill("discard");
  await hint.getByLabel("Value for missing").press("Escape");
  await hoverToken(scoped, "missing");
  await hint.getByText(base + "/v2", { exact: true }).waitFor();
  await fieldURL.fill("{{missing}}/api/demo");
  await hoverToken(scoped, "missing");
  await click(scoped, "Edit missing");
  await hint.getByLabel("Value for missing").fill(base);
  const autoSavedRequest = scoped.waitForRequest(base + "/api/demo");
  await click(scoped, "Send");
  await autoSavedRequest;
  await scoped.getByRole("button", { name: "Send", exact: true }).waitFor();
  observations.pop();
  await fieldURL.fill(originalURL);
  await sendScoped();
  assert.deepEqual(observations.pop(), ["inner", "Bearer dummy-only"]);
  await requestAction(scoped, "Run collection");
  await click(scoped, "Run 2 requests");
  await scoped.getByText("PASS", { exact: true }).nth(1).waitFor();
  assert.deepEqual(observations.splice(0), [
    ["inner", "Bearer dummy-only"],
    ["inner", undefined],
  ]);
  await click(scoped, "Close");
  await scoped
    .locator(".entry")
    .filter({ hasText: "Scoped list" })
    .press("Alt+ArrowLeft");
  await respondToPopup(scoped, "Cancel");
  assert.equal(
    await scoped
      .locator(".entry")
      .filter({ hasText: "Scoped list" })
      .locator("..")
      .getAttribute("data-level"),
    "3",
  );
  await settings();
  await dialog.getByLabel("Auth type").selectOption("none");
  await click(scoped, "Apply settings");
  await click(scoped, "Save");
  assert.ok(
    !(await scoped.evaluate(() => JSON.stringify(localStorage))).includes(
      "dummy-only",
    ),
  );
  await scoped.reload();
  await scoped.locator(".entry").filter({ hasText: "Scoped list" }).click();
  await sendScoped();
  assert.deepEqual(observations.pop(), ["inner", undefined]);
  const scopedDownload = scoped.waitForEvent("download");
  await click(scoped, "Export");
  await respondToPopup(scoped);
  const scopedFile = await readFile(
    await (await scopedDownload).path(),
    "utf8",
  );
  assert.ok(!scopedFile.includes("dummy-only"));
  const inner = JSON.parse(scopedFile).item.at(-1).item[0].item[0];
  assert.equal(inner.auth.type, "noauth");
  assert.equal(inner.variable[0].value, "inner");
  await scoped.setViewportSize({ width: 390, height: 844 });
  await fieldURL.press("Home");
  await fieldURL.press("Alt+ArrowDown");
  await hint.waitFor();
  assert.ok(
    await hint.evaluate(
      (el) =>
        el.getBoundingClientRect().left >= 0 &&
        el.getBoundingClientRect().right <= innerWidth,
    ),
  );
  await fieldURL.press("Escape");
  const savedBeforePreview = await scoped.evaluate(() =>
    JSON.stringify(localStorage),
  );
  const longDraft = "{{zone}}/api/demo?draft=" + "x".repeat(85);
  await fieldURL.fill(longDraft);
  await fieldURL.press("End");
  await scoped.waitForFunction(
    () => document.querySelector(".urlEditor input").scrollLeft > 0,
  );
  await fieldURL.press("Alt+ArrowDown");
  await fieldURL.evaluate((input) => input.dispatchEvent(new Event("scroll")));
  await click(scoped, "Variables in request");
  await hint.locator(".urlVariableList button").first().click();
  await dialog.waitFor();
  await click(scoped, "Cancel");
  assert.equal(await fieldURL.inputValue(), longDraft);
  assert.equal(
    await scoped.evaluate(() => JSON.stringify(localStorage)),
    savedBeforePreview,
  );
  await fieldURL.fill(originalURL);
  await click(scoped, "Toggle collections");
  await settings();
  assert.ok(
    await dialog.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().right <= innerWidth,
    ),
  );
  await dialog.getByLabel("Auth type").selectOption("inherit");
  await click(scoped, "Apply settings");
  await scoped.close();
  console.log(
    "Folder editor, private overrides, runner, move cancellation, persistence, mobile and export passed",
  );
  const editor = await browser.newPage();
  editor.setDefaultTimeout(10000);
  await editor.goto(base);
  await startDemo(editor);
  await editor.locator(".badge").waitFor();
  await editor.getByLabel("Active environment").selectOption("Staging");
  await editor.getByLabel("Request URL").fill(base + "/api/bytes");
  await editor.locator("article > .tabs").getByText("Headers").click();
  await editor.getByLabel("Header key 1").fill("X-Demo");
  await editor.getByLabel("Header value 1").fill("present");
  await editor.getByLabel("Header description 1").fill("Local only");
  await editor.getByLabel("Enable header 1").uncheck();
  await requestAction(editor, "Request settings");
  await editor.getByLabel("Use request-specific settings").check();
  await editor.getByLabel("Timeout").selectOption("5");
  await editor.getByLabel("Follow redirects").uncheck();
  await click(editor, "Close");
  await click(editor, "Save");
  await editor.reload();
  assert.equal(
    await editor.getByLabel("Active environment").inputValue(),
    "Staging",
  );
  await requestAction(editor, "Request settings");
  assert.equal(await editor.getByLabel("Timeout").inputValue(), "5");
  assert.equal(await editor.getByLabel("Follow redirects").isChecked(), false);
  await click(editor, "Close");
  await click(editor, "Send");
  await editor.getByText(/Binary response/).waitFor();
  const download = editor.waitForEvent("download");
  await editor.getByTitle("Download response").click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "response.bin");
  assert.deepEqual(await readFile(await file.path()), fixtureBytes);
  await click(editor, "Expand response");
  await editor.locator(".response .tabs").getByText("Headers").click();
  await editor
    .getByRole("row")
    .filter({ hasText: "x-observed" })
    .getByText("missing")
    .waitFor();
  await click(editor, "Restore editor");
  const divider = editor.getByRole("separator", {
    name: "Resize request editor",
  });
  const before = await editor.locator(".editor").boundingBox();
  await divider.press("ArrowDown");
  assert.ok(
    (await editor.locator(".editor").boundingBox()).height > before.height,
  );
  await click(editor, "Clear response");
  await editor.getByText("Send + Get a successful response").waitFor();
  await editor.locator("article > .tabs").getByText("Headers").click();
  assert.equal(
    await editor.getByLabel("Header description 1").inputValue(),
    "Local only",
  );
  await editor.getByLabel("Enable header 1").check();
  await click(editor, "Send");
  await editor.getByText(/Binary response/).waitFor();
  await editor.locator(".response .tabs").getByText("Headers").click();
  await editor
    .getByRole("row")
    .filter({ hasText: "x-observed" })
    .getByText("present")
    .waitFor();
  await click(editor, "Move or copy request");
  await editor.getByLabel("Existing or new collection").fill("Checks");
  await click(editor, "Create copy");
  assert.equal(
    await editor.getByLabel("Move or copy request").innerText(),
    "Checks",
  );
  await click(editor, "Move or copy request");
  await editor.getByLabel("Existing or new collection").fill("Moved");
  await click(editor, "Move or rename");
  await click(editor, "Save");
  await click(editor, "History");
  await click(editor, "Restore copy of List users");
  assert.equal(
    await editor.getByLabel("Request name").inputValue(),
    "List users (history)",
  );
  assert.equal(
    await editor.getByLabel("Request URL").inputValue(),
    base + "/api/bytes",
  );
  await editor.locator("article > .tabs").getByText("Headers").click();
  assert.equal(await editor.getByLabel("Enable header 1").isChecked(), false);
  await editor.getByText("Send + Get a successful response").waitFor();
  console.log(
    "Restoring a historical request keeps the pre-edit header state without resending",
  );
  await editor.getByTitle("New request").click();
  await requestAction(editor, "Request settings");
  assert.equal(await editor.getByLabel("Timeout").inputValue(), "30");
  await click(editor, "Close");
  await editor.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await editor.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await editor.close();
  console.log(
    "Header toggles, environment, per-request settings, move/copy, response controls and byte-exact download passed",
  );
  const a = await browser.newPage();
  a.setDefaultTimeout(10000);
  await a.goto(base);
  await startDemo(a);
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
  await click(a, "Save");
  await a.reload();
  await click(a, "Send");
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
  await click(a, "Start test");
  await respondToPopup(a);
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
  await click(a, "Run flow");
  await respondToPopup(a);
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
  await click(a, "Send");
  await click(a, "Send once");
  await click(a, "Test");
  await a
    .locator(".code")
    .getByText(/PASS Approved nested request/)
    .waitFor();
  await a.getByLabel("Pre-request script").fill("");
  await click(a, "Post-response");
  await a.getByLabel("More script actions").click();
  await click(a, "Insert example");
  assert.equal(await a.locator(".scriptActions").isVisible(), false);
  await click(a, "Send");
  await click(a, "Test");
  await a
    .locator(".code")
    .getByText(/Successful response/)
    .waitFor();
  await click(a, "Scripts");
  await click(a, "Post-response");
  await a.getByLabel("Post-response script").fill("");
  console.log(
    "Advanced tools, monitor, two-step flow and isolated script passed",
  );
  await requestAction(a, "Variables");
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
  await a.getByRole("button", { name: /^Params/ }).click();
  const template = "{{baseurl}}/api/:resource?limit=1";
  const pathValue = a.getByLabel("Path parameter resource value");
  const pathDescription = a.getByLabel("Path parameter resource description");
  await a.getByLabel("Request URL").fill(template);
  await hoverToken(a, "baseurl");
  await a.locator("#urlValueHint").getByText(base, { exact: true }).waitFor();
  await a.locator(".urlHintRow button").first().click();
  await a
    .locator(".dialog .switch .on")
    .getByText("Collection")
    .or(a.locator(".dialog .switch .on").filter({ hasText: "Collection" }))
    .first()
    .waitFor();
  await click(a, "Close");
  assert.equal(await a.getByLabel("Request URL").inputValue(), template);
  await click(a, "Send");
  await a
    .locator(".code")
    .getByText(/path parameter :resource/)
    .waitFor();
  await pathValue.fill("demo");
  await pathDescription.fill("Sample endpoint");
  await a.getByLabel("Parameter 0 1", { exact: true }).fill("2");
  await click(a, "Save");
  await a.reload();
  assert.equal(await pathValue.inputValue(), "demo");
  assert.equal(await pathDescription.inputValue(), "Sample endpoint");
  const sent = a.waitForRequest(base + "/api/demo?limit=2");
  await click(a, "Send");
  await sent;
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  assert.equal(
    await a.getByLabel("Request URL").inputValue(),
    "{{baseurl}}/api/:resource?limit=2",
  );
  await a.getByLabel("Request URL").fill("{{baseurl}}/api/:other");
  assert.equal(await pathValue.count(), 0);
  await a.getByLabel("Request URL").fill(template);
  assert.equal(await pathValue.inputValue(), "");
  console.log(
    "Path parameter validation, persistence, query editing and loopback send passed",
  );
  await a.getByLabel("Request URL").fill("{{baseurl}}/api/demo");
  await click(a, "Save");
  await a.reload();
  await click(a, "Send");
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await requestAction(a, "Run collection");
  await click(a, "Run 2 requests");
  await a.getByText("PASS", { exact: true }).nth(1).waitFor();
  await click(a, "Close");
  await requestAction(a, "cURL");
  assert.ok(
    (await a.getByLabel("cURL template").inputValue()).includes("{{baseurl}}"),
  );
  await click(a, "Close");
  await click(a, "Authorization");
  await a.locator(".auth-editor select").first().waitFor();
  await requestAction(a, "Tests");
  await a.getByLabel("Expected HTTP status").fill("200");
  await click(a, "Send");
  await click(a, "Save response as variable");
  await a.getByRole("dialog").getByLabel("Variable name").fill("firstId");
  await a.getByLabel("JSON path (optional)").fill("data[0].id");
  await click(a, "Save variable");
  await a.getByLabel("Request URL").fill("{{baseurl}}/api/demo?id={{firstId}}");
  await click(a, "Send");
  await click(a, "Request actions");
  await a
    .locator(".references")
    .getByRole("button", { name: "firstId", exact: true })
    .waitFor();
  await a.keyboard.press("Escape");
  await a.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await requestAction(a, "Request settings");
  await click(a, "Save current response");
  await respondToPopup(a, "Confirm", "Demo example");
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
  await importBrowserRequests(a, base);
  await click(a, "Save");
  await tools("Cloud runs");
  await click(a, "Schedule daily");
  await respondToPopup(a);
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
  await click(a, "Revoke");
  await respondToPopup(a);
  await a.locator(".relayPanel section").waitFor({ state: "detached" });
  assert.equal((await a.request.get(mockURL)).status(), 404);
  await click(a, "Close");
  console.log("Mock publish, public response and revocation passed");
  await click(a, "Share");
  await click(a, "Create team workspace");
  await a.locator(".statusBar").getByText("Synced").waitFor();
  await a.locator(".tree .entry").filter({ hasText: "List users" }).click();
  await click(a, "Share");
  await a.getByLabel("Team member email").fill("member@example.org");
  await click(a, "Send invitation");
  await a.getByText(/Invitation sent/).waitFor();
  const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const invitationEmail = outbox.find(
    (m) =>
      m.to === "member@example.org" &&
      m.subject === "Invitation to a Hulak API workspace",
  );
  assert.ok(invitationEmail);
  await b.goto(base + "/" + invitationEmail.text.match(/#invite\/\S+/)[0]);
  await register(b, "member@example.org");
  await click(b, "Accept invitation");
  await click(b, "Toggle collections");
  await b.locator(".tree .entry").filter({ hasText: "List users" }).click();
  await b.getByText("View only").waitFor();
  assert.equal(await b.locator(".nodeActions").count(), 0);
  assert.equal(await b.locator('.collectionNode[draggable="true"]').count(), 0);
  assert.ok(
    await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click(a, "Close");
  await requestAction(a, "Variables");
  await click(a, "Add variable");
  await a
    .getByRole("textbox", { name: "Variable name", exact: true })
    .fill("baseurl");
  await a.getByLabel("Variable value", { exact: true }).fill(base);
  await a.getByLabel("Variable storage").selectOption("Team");
  await click(a, "Save variables");
  await a.getByRole("dialog").waitFor({ state: "hidden" });
  await a.getByLabel("Request name").fill("Live edit");
  const sharedBranch = b.locator(".tree .containerName").filter({ hasText: "Team fixture" });
  await a.getByTitle("New collection", { exact: true }).click();
  await respondToPopup(a, "Confirm", "Team fixture");
  await sharedBranch.waitFor({ state: "attached" });
  assert.notEqual(await b.getByLabel("Request name").inputValue(), "Live edit");
  await click(a, "Organize Team fixture");
  await click(a, "Delete collection");
  await respondToPopup(a);
  await sharedBranch.waitFor({ state: "detached" });
  assert.equal(await a.getByLabel("Request name").inputValue(), "Live edit");
  assert.notEqual(await b.getByLabel("Request name").inputValue(), "Live edit");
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
  await requestAction(b, "Variables");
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
  await a
    .getByRole("dialog")
    .getByRole("button", { name: "Compare", exact: true })
    .first()
    .click();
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
  await click(a, "Merge changes");
  await respondToPopup(a);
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
  await a
    .getByLabel("Email or username", { exact: true })
    .fill("owner@example.org");
  await a.getByLabel("Password", { exact: true }).fill("temporary-example-4");
  await a.locator("form").getByRole("button", { name: "Log in" }).click();
  await click(a, "Account");
  await a.getByRole("link", { name: "Team workspace" }).waitFor();
  console.log("Login, logout and saved membership passed");
} finally {
  await browser.close();
  await server.close();
}
