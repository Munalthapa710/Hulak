import assert from "node:assert/strict";
export async function checkResponseParity(page, base) {
  page.setDefaultTimeout(10000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(base);
  await click("New request");
  const url = page.getByLabel("Request URL");
  await url.fill(base + "/api/demo?limit=3");
  await click("Send");
  await page
    .locator(".code")
    .getByText(/Maya Sharma/)
    .first()
    .waitFor();
  await click("Filter");
  const input = page.getByLabel("JSONPath");
  const output = page.locator(".pathFilter pre");
  await input.fill("$.data.na");
  await page.getByRole("option", { name: "$.data[*].name" }).waitFor();
  await input.press("Tab");
  assert.equal(await input.inputValue(), "$.data[*].name");
  await output.filter({ hasText: /Alex Morgan/ }).waitFor();
  await input.fill("$..data[?(@.active == true && @.id >= 2)].name");
  await page
    .locator(".filterState")
    .filter({ hasText: /1 match$/ })
    .waitFor();
  assert.equal(await output.textContent(), '"Alex Morgan"');
  await input.fill("$..name");
  await page
    .locator(".filterState")
    .filter({ hasText: /3 matches$/ })
    .waitFor();
  await input.press("Control+f");
  await page.getByLabel("Search filtered text").fill("am");
  await page.locator(".pathFilter mark.selectedHit").waitFor();
  assert.equal(
    await page.locator(".pathFilter mark.selectedHit").textContent(),
    "am",
  );
  await click("Close search");
  await click("Close filter");
  await click("Filter");
  assert.equal(await input.inputValue(), "$..name");
  await input.fill("$.data[?(@.id > 3)]");
  await page.locator(".pathFilter input.emptyPath").waitFor();
  assert.equal(await output.innerText(), "No matches");
  await input.fill("$.data[?(@.id())]");
  await page.locator(".pathFilter input.invalidPath").waitFor();
  await click("Clear filter");
  await output.filter({ hasText: /Maya Sharma/ }).waitFor();
  await click("Close filter");
  let fetched = 0;
  page.on("request", (req) => {
    if (req.url().includes("forbidden-preview")) fetched++;
  });
  await url.fill(base + "/api/preview-test");
  await click("Send");
  await page
    .locator(".code")
    .getByText(/Local preview/)
    .first()
    .waitFor();
  await click("Filter");
  const xpath = page.getByLabel("XPath");
  await xpath.fill("//a/@href");
  await output.filter({ hasText: /^"\/api\/forbidden-preview"$/ }).waitFor();
  await xpath.fill("//script");
  await output.filter({ hasText: /No matches/ }).waitFor();
  assert.equal(await page.evaluate(() => window.previewRan), undefined);
  assert.equal(fetched, 0);
  console.log(
    "Response filter completion, predicates, find, feedback and inert HTML XPath passed",
  );
}
