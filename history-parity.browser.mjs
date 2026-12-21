import assert from "node:assert/strict";
import { importBrowserRequests } from "./fixtures/browser-requests.mjs";

export async function checkHistoryParity(page, base) {
  page.setDefaultTimeout(10000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const menu = async (name, entry) => {
    await click(name);
    await page
      .locator(".editorMenu:popover-open")
      .getByRole("button", { name: entry, exact: true })
      .click();
  };
  const consent = page.getByLabel("Keep history and examples on this device");
  const confirm = page
    .locator("dialog.relayConfirm")
    .getByRole("button", { name: "Confirm", exact: true });
  const records = page.locator(".historyRow");
  const past = page.getByLabel("Response history");
  const list = (name) =>
    page.locator(".tree").getByText(name, { exact: true }).click();
  const url = page.getByLabel("Request URL");
  let calls = 0;
  page.on("request", (request) => {
    if (request.url().startsWith(base + "/api/demo")) calls++;
  });
  await page.goto(base);
  await importBrowserRequests(page, base);
  await click("Save");
  await click("History");
  assert.equal(await consent.isChecked(), false);
  await consent.click();
  await confirm.click();
  await page.getByText("Local history enabled", { exact: true }).waitFor();
  assert.ok(await consent.isChecked());
  await click("Send");
  await records.filter({ hasText: "List users" }).waitFor();
  await click("Save as example");
  await page.locator("dialog.relayConfirm input").fill("Stored users example");
  await confirm.click();
  await page
    .getByText("Example saved on this device.", { exact: true })
    .waitFor();
  await page.reload();
  await click("History");
  await records.filter({ hasText: "List users" }).waitFor();
  assert.ok(await consent.isChecked());
  assert.equal(await records.count(), 1);
  assert.ok(await past.isEnabled());
  await past.selectOption({ index: 1 });
  await page
    .locator(".code")
    .filter({ hasText: "Maya Sharma" })
    .first()
    .waitFor();
  await click("Clear history");
  await page.getByText("No requests sent yet.", { exact: true }).waitFor();
  assert.ok(await past.isDisabled());
  await page.reload();
  await click("History");
  await consent.waitFor();
  await page.getByText("No requests sent yet.", { exact: true }).waitFor();
  assert.equal(await records.count(), 0);
  assert.ok(await past.isDisabled());
  await menu("Request actions", "Request settings");
  await page.getByText("Stored users example", { exact: true }).waitFor();
  await click("Replay");
  await page
    .locator(".badge")
    .filter({ hasText: /Example/ })
    .waitFor();
  await page
    .locator(".code")
    .filter({ hasText: "Maya Sharma" })
    .first()
    .waitFor();
  assert.equal(calls, 1, "A replay must not send a live request");
  await consent.uncheck();
  await page
    .getByText("Saved history and examples removed from this device", {
      exact: true,
    })
    .waitFor();
  await page.reload();
  await menu("Request actions", "Request settings");
  assert.equal(
    await page.getByText("Stored users example", { exact: true }).count(),
    0,
  );
  await click("Close");

  const original = await url.inputValue();
  const draft = base + "/api/demo?limit=2";
  const saved = base + "/api/demo?id=3";
  await url.fill(draft);
  await list("Get user by ID");
  await url.fill(saved);
  await menu("Save options", "Save current tab");
  await page.getByText("Request saved", { exact: true }).waitFor();
  await list("List users");
  assert.equal(await url.inputValue(), draft);
  const acceptReload = (dialog) => dialog.accept();
  page.on("dialog", acceptReload);
  try {
    await page.reload();
  } finally {
    page.off("dialog", acceptReload);
  }
  await list("List users");
  assert.equal(await url.inputValue(), original);
  await list("Get user by ID");
  assert.equal(await url.inputValue(), saved);
  console.log(
    "Opt-in history, persisted snapshots, offline examples, erasure and single-tab saves passed",
  );
}
