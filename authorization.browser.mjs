import assert from "node:assert/strict";

// All OAuth and API responses are isolated Playwright fixtures. The callback
// is served by the actual app so we exercise its PKCE popup and BroadcastChannel.
export async function checkAuthorization(browser, base) {
  const page = await browser.newPage();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const calls = [],
    grants = [];
  page.setDefaultTimeout(12000);
  try {
    await page.context().route(base + "/auth-check/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname.endsWith("/authorize")) {
        const params = url.searchParams;
        const callback = new URL(params.get("redirect_uri"));
        assert.equal(callback.href, base + "/oauth-callback.html");
        assert.equal(params.get("code_challenge_method"), "S256");
        callback.searchParams.set("state", params.get("state"));
        callback.searchParams.set("code", "fake-code");
        return route.fulfill({
          status: 302,
          headers: { Location: callback.href },
        });
      }
      if (url.pathname.endsWith("/token")) {
        const params = new URLSearchParams(request.postData());
        const first = grants.length === 0;
        grants.push(params.get("grant_type"));
        return route.fulfill({
          json: {
            access_token: first
              ? "expired-auth-fixture"
              : "current-auth-fixture",
            refresh_token: "refresh-auth-fixture",
            expires_in: first ? 0 : 3600,
          },
        });
      }
      const value = await request.headerValue("authorization");
      calls.push(value);
      if (!value) {
        return route.fulfill({
          status: 401,
          headers: {
            "WWW-Authenticate":
              'Digest realm="Demo", nonce="demo-nonce", algorithm=SHA-256, qop="auth"',
          },
        });
      }
      return route.fulfill({
        json: { test: "checked request " + calls.length },
      });
    });
    await page.goto(base);
    await click("New request");
    await page.getByLabel("Request URL").fill(base + "/auth-check/api");
    await click("Authorization");
    const type = page.getByLabel("Auth type");
    await type.selectOption("digest");
    await page.getByLabel("Username", { exact: true }).fill("fixture");
    await page.getByLabel("Password", { exact: true }).fill("fake-password");
    const send = async (n) => {
      await click("Send");
      await page
        .locator(".code")
        .filter({ hasText: "checked request " + n })
        .first()
        .waitFor();
    };
    await send(2);
    assert.equal(calls[0], null);
    assert.match(calls[1], /^Digest /);
    await type.selectOption("awsv4");
    for (const [label, value] of [
      ["Access key", "DEMO"],
      ["Secret key", "dummy-key"],
      ["AWS region", "us-east-1"],
      ["Service name", "execute-api"],
    ])
      await page.getByLabel(label, { exact: true }).fill(value);
    await send(3);
    assert.match(calls[2], /^AWS4-HMAC-SHA256 /);
    await click("OAuth 2.0 · PKCE");
    await page
      .getByLabel("Authorization URL")
      .fill(base + "/auth-check/authorize");
    await page.getByLabel("Token URL").fill(base + "/auth-check/token");
    await page.getByLabel("Client ID").fill("fixture");
    await click("Authorize in new window");
    await page
      .getByRole("button", { name: "Refresh token", exact: true })
      .waitFor();
    await send(4);
    assert.deepEqual(grants, ["authorization_code", "refresh_token"]);
    assert.equal(calls[3], "Bearer current-auth-fixture");
    await click("Refresh token");
    await page.getByText("Token refreshed", { exact: true }).waitFor();
    assert.equal(grants.length, 3);
    await click("Remove token");
    assert.equal(
      await page.getByLabel("Token", { exact: true }).inputValue(),
      "",
    );
    console.log("Browser Digest, AWS Signature and PKCE rotation passed");
  } finally {
    await page.close();
  }
}
