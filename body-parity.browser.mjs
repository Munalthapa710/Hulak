import assert from "node:assert/strict";

export async function checkBodyParity(page, base) {
  page.setDefaultTimeout(8000);
  await page.goto(base);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("New request");
  const tabs = page.locator("article > .tabs");
  assert.deepEqual(
    (await tabs.getByRole("button").allTextContents()).map((v) => v.trim()),
    ["Docs", "Params", "Authorization", "Headers", "Body", "Scripts", "Settings", "Cookies"],
  );
  await page.getByLabel("Request URL").fill(base + "/api/demo");
  await click("Send + Visualize response");
  await page.locator(".responsePreview").waitFor();
  await click("Clear response");
  await click("Send + Write tests");
  await page.getByLabel("Expected HTTP status").waitFor();
  await click("Clear response");
  await click("Send + Get a successful response");
  await page.locator(".badge").filter({ hasText: /^200/ }).waitFor();
  await click("Clear response");
  await click("Save options");
  await page.getByRole("button", { name: "Save current tab" }).waitFor();
  await page.keyboard.press("Escape");
  await click("Request actions");
  await click("Notes");
  await page.getByText("Shared request notes").waitFor();
  await page
    .locator("article > .tabs")
    .getByRole("button", { name: "Body", exact: true })
    .click();
  if (!(await page.getByLabel("Body type").count()))
    await page.getByRole("radio", { name: "raw", exact: true }).check();
  await page.getByLabel("Body type").selectOption("json");
  const body = page.getByLabel("Request body", { exact: true });
  const find = page.getByLabel("Find in request body", { exact: true });
  const replace = page.getByLabel("Replace with", { exact: true });
  const original = '{"a":"Echo","b":"echo","c":"Echo"}';
  await body.fill(original);
  await body.press("Control+f");
  await find.fill("echo");
  const counter = page.locator(".bodyFindRow span").first();
  assert.equal(await counter.textContent(), "1 / 3");
  assert.equal(await page.locator(".jsonMirror mark").textContent(), "Echo");
  await find.press("Shift+Enter");
  assert.equal(await counter.textContent(), "3 / 3");
  await click("Next match");
  assert.equal(await counter.textContent(), "1 / 3");
  await click("Match case");
  assert.equal(await counter.textContent(), "1 / 1");
  await click("Toggle replace");
  await replace.fill("Pilot");
  await replace.press("Enter");
  assert.equal(await body.inputValue(), '{"a":"Echo","b":"Pilot","c":"Echo"}');
  await click("Match case");
  await replace.fill("$&");
  await click("Replace all matches");
  const updated = '{"a":"$&","b":"Pilot","c":"$&"}';
  assert.equal(await body.inputValue(), updated);
  await click("Close body search");
  assert.equal(await page.locator(".jsonMirror").textContent(), updated);
  await click("Body editor options");
  await page.getByLabel("Body indentation").selectOption("    ");
  await click("Beautify");
  assert.equal(
    await body.inputValue(),
    JSON.stringify(JSON.parse(updated), null, 4),
  );
  await body.fill("{}");
  await body.press("Home");
  await body.press("ArrowRight");
  await body.press("Enter");
  assert.equal(await body.inputValue(), "{\n    \n}");
  await body.fill("one\ntwo");
  await body.press("Control+a");
  await body.press("Tab");
  assert.equal(await body.inputValue(), "    one\n    two");
  await body.press("Shift+Tab");
  assert.equal(await body.inputValue(), "one\ntwo");
  await body.fill("    example");
  await body.press("Home");
  await body.press("Shift+Tab");
  assert.equal(await body.inputValue(), "example");
  await page.setViewportSize({ width: 390, height: 844 });
  const buttons = await tabs.locator(":scope > button").evaluateAll((items) =>
    items.map((item) => {
      const rect = item.getBoundingClientRect();
      return rect.width + 1 >= item.scrollWidth && rect.right <= innerWidth;
    }),
  );
  assert.ok(buttons.every(Boolean), "Mobile tab labels fit without overlap");
  await body.press("Control+h");
  await replace.waitFor();
  assert.ok(
    await page
      .locator(".bodyFind")
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  await find.press("Escape");
  assert.equal(await page.locator(".bodyFind").count(), 0);
  console.log(
    "Raw request find, replace, multi-line editing, indentation and narrow layout passed",
  );
}
