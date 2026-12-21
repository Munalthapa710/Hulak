import assert from "node:assert/strict";
import { make } from "./core.js";
import { addFolder, organize, moveNode } from "./collections.js";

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
  await click("Save");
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
  console.log(
    "Tree actions, natural ordering, keyboard navigation, rename, duplicate and reload passed",
  );
}
