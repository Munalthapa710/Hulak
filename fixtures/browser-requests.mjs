import { make, toPostman } from "../src/lib/core.js";

// Test data is imported through the same file input as a user's collection.
export async function importBrowserRequests(page, base) {
  const endpoint = base + "/api/demo";
  const requests = [
    make("List users", "Users", "GET", endpoint + "?limit=3&page=1"),
    make("Get user by ID", "Users", "GET", endpoint + "?id=1"),
    make("Create user", "Users", "POST", endpoint, '{\n  "name": "Maya"\n}'),
    make("Update user", "Users", "PUT", endpoint + "?id=1", "{}"),
    make("Delete user", "Users", "DELETE", endpoint + "?id=1"),
    make("List projects", "Projects", "GET", endpoint + "?resource=projects"),
    make("Create project", "Projects", "POST", endpoint + "?resource=projects", "{}"),
  ];
  requests.forEach((request, index) => { request.id = "fixture-demo-" + index; });
  await page.locator('input[type="file"][accept=".json"]').first().setInputFiles({
    name: "browser-fixture.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(toPostman(requests))),
  });
  await page.locator(".tree .entry").filter({ hasText: "List users" }).waitFor();
  await page.locator(".tree .entry").filter({ hasText: "List users" }).click();
  const projects = page.locator(".tree .containerName").filter({ hasText: /^Projects/ });
  if ((await projects.getAttribute("aria-expanded")) === "true") await projects.click();
}
