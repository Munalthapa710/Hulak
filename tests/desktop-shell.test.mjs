import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { APP_URL, allowedNavigation, allowedPopup } = require("../desktop/policy.cjs");

test("desktop navigation permits HTTPS sign-in and blocks local and executable schemes", () => {
  assert.equal(allowedNavigation(APP_URL), true);
  assert.equal(allowedNavigation("https://accounts.example.com/login"), true);
  for (const url of ["http://example.com", "file:///etc/passwd", "javascript:alert(1)", "hulak://open", "not a URL"])
    assert.equal(allowedNavigation(url), false, url);
  assert.equal(allowedPopup("about:blank"), true);
  assert.equal(allowedPopup("file:///tmp/test"), false);
});
