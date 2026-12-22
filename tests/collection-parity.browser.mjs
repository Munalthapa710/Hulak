import assert from "node:assert/strict";
import { make } from "../src/lib/core.js";
import { addFolder, organize, moveNode } from "../src/lib/collections.js";

export async function checkCollectionParity(page, base) {
  const items = ["Zebra", "Route 10", "Route 2"].map((name) =>
    make(name, "Tree fixture", "GET", base + "/api/demo"),
  );
  let doc = organize(items);
  doc = addFolder(doc, doc.layout[0].id, "Test folder");
  const folder = doc.layout[0].children.at(-1);
  for (const item of items) doc = moveNode(doc, item.id, folder.id);
  await page.addInitScript(
    (data) => {
      if (!localStorage.getItem("relay-v1:tree-v2"))
        localStorage.setItem("relay-v1:tree-v2", data);
    },
    JSON.stringify({ ...doc, version: 2 }),
  );
  await page.goto(base);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const request = (text) =>
    page.locator(".tree .entry").filter({ hasText: text });
  const branch = page
    .locator(".tree .containerName")
    .filter({ hasText: "Test folder" });
  const menu = page.getByRole("menu", { name: /Actions for / });
  const pick = (name) =>
    menu.getByRole("menuitem", { name, exact: true }).click();
  await branch.waitFor();
  await click("Collapse all collections");
  assert.equal(await page.locator(".tree .entry").count(), 0);
  await click("Expand all collections");
  await branch.click({ button: "right" });
  await pick("Sort A to Z");
  await page
    .locator("dialog.relayConfirm")
    .getByRole("button", { name: "Confirm" })
    .click();
  await page
    .locator(".tree .entry")
    .first()
    .filter({ hasText: "Route 2" })
    .waitFor();
  const order = () => page.locator(".tree .entry span").allTextContents();
  assert.deepEqual(await order(), ["Route 2", "Route 10", "Zebra"]);
  await request("Zebra").press("F2");
  const name = page.getByLabel("Rename Zebra", { exact: true });
  await name.fill("Unsaved change");
  await name.press("Escape");
  await request("Zebra").press("Shift+F10");
  await pick("Rename");
  await name.fill("Revised");
  await name.press("Enter");
  await request("Revised").waitFor();
  await request("Revised").click({ button: "right" });
  await pick("Duplicate");
  await request("Revised copy").waitFor();
  assert.deepEqual(await order(), [
    "Route 2",
    "Route 10",
    "Revised",
    "Revised copy",
  ]);
  assert.equal(
    await request("Revised copy").locator("..").getAttribute("data-level"),
    "2",
  );
  await page.reload();
  await request("Revised copy").waitFor();
  assert.deepEqual(await order(), [
    "Route 2",
    "Route 10",
    "Revised",
    "Revised copy",
  ]);
  await branch.press("ArrowLeft");
  assert.equal(await page.locator(".tree .entry").count(), 0);
  await branch.press("ArrowRight");
  await request("Route 2").waitFor();
  await branch.press("Shift+F10");
  await menu.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await page.getByTitle("Close tab", { exact: true }).click();
  await request("Route 2").click();
  const url = page.getByLabel("Request URL");
  await url.fill(base + "/api/demo?draft=1");
  await page.getByTitle("Close tab", { exact: true }).click();
  await page.getByText("No open tabs").waitFor();
  assert.equal(await url.count(), 0);
  assert.equal(await page.locator(".tree .entry").count(), 4);
  await click("Reopen closed tab");
  assert.equal(await url.inputValue(), base + "/api/demo?draft=1");
  await page.locator(".tabScroll button").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Close tab", exact: true }).click();
  await request("Route 2").click();
  assert.equal(await url.inputValue(), base + "/api/demo?draft=1");
  await page.getByTitle("New collection", { exact: true }).click();
  await page.locator("dialog.relayConfirm input").fill("New group");
  await page
    .locator("dialog.relayConfirm")
    .getByRole("button", { name: "Confirm" })
    .click();
  await page.getByTitle("New request", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Organize New group" }).waitFor();
  assert.equal(await page.getByLabel("Unsaved request").count(), 1);
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await page.getByRole("button", { name: "Organize New group" }).waitFor();
  await request("Route 2").click();
  assert.equal(await url.inputValue(), base + "/api/demo");
  const confirm = (name = "Confirm") =>
    page
      .locator("dialog.relayConfirm")
      .getByRole("button", { name, exact: true })
      .click();
  await request("Route 2").click({ button: "right" });
  await pick("Move into new folder");
  await page.getByLabel("New folder name").fill("Nested API");
  await click("Move into new folder");
  await click("Organize Nested API");
  await page.getByLabel("New folder name").fill("Child");
  await click("Create folder");
  await click("Organize Child");
  await click("Delete folder");
  await confirm();
  await page.getByLabel("Organize Child").waitFor({ state: "detached" });
  await page.reload();
  await request("Route 2").waitFor();
  assert.equal(
    await request("Route 2").locator("..").getAttribute("data-level"),
    "3",
  );
  assert.equal(await page.getByLabel("Organize Child").count(), 0);
  await request("Route 10").click({ button: "right" });
  await pick("Delete request");
  await confirm("Cancel");
  await click("Organize Route 10");
  await click("Delete request");
  await confirm();
  await request("Route 10").waitFor({ state: "detached" });
  await page
    .locator(".tree .containerName")
    .filter({ hasText: "Nested API" })
    .click({ button: "right" });
  await pick("Delete folder");
  assert.match(
    await page.locator("dialog.relayConfirm p").innerText(),
    /Nested API.*1 request/,
  );
  await confirm();
  await request("Route 2").waitFor({ state: "detached" });
  await page.reload();
  await request("Revised copy").waitFor();
  assert.deepEqual((await order()).slice(0, 2), ["Revised", "Revised copy"]);
  assert.equal(await page.getByLabel("Organize Nested API").count(), 0);
  await click("Organize Test folder");
  await click("Delete folder");
  assert.match(
    await page.locator("dialog.relayConfirm p").innerText(),
    /2 requests/,
  );
  await confirm();
  await request("Revised copy").waitFor({ state: "detached" });
  assert.equal(await page.locator(".tree .entry").count(), 1);
  await page.locator(".requestRow .nodeActions").click();
  await click("Delete request");
  await confirm();
  await page.getByText("Start your workspace").waitFor();
  await page.reload();
  await click("Add request to Tree fixture");
  await page.getByLabel("Request name").waitFor();
  assert.equal(await page.locator(".tree .entry").count(), 1);
  console.log(
    "Tree actions, natural ordering, keyboard navigation, rename, duplicate and reload passed",
  );
}
