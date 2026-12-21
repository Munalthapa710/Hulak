import test from "node:test";
import assert from "node:assert/strict";
import { make } from "../src/lib/core.js";
import {
  buildVaultRequest,
  lockAfter,
  lockVault,
  metadata,
  normalizeOrigin,
  removeSecret,
  saveSecret,
  unlockVault,
  vaultKey,
} from "../src/lib/vault.js";

function store() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, v) => data.set(key, v),
  };
}
const account = "example",
  password = "example test passphrase",
  value = "example-test-literal",
  origin = "https://api.example.com";
const entry = { name: "session", origin, value };
const request = () => ({
  ...make("Test", "API", "GET", "{{baseurl}}/users"),
  headers: "X-Key: {{vault:session}}",
});
const vars = { baseurl: origin };
test("Local storage contains ciphertext and recovers only with the original passphrase and account", async () => {
  const local = store(),
    key = vaultKey(account);
  const vault = await unlockVault(account, password, local);
  await saveSecret(vault, entry);
  const record = local.getItem(key);
  for (const s of [value, password, entry.name, origin])
    assert.ok(!record.includes(s));
  assert.deepEqual(JSON.stringify(vault), "{}");
  lockVault(vault);
  assert.throws(() => metadata(vault), /Unlock/);
  await assert.rejects(
    unlockVault(account, "incorrect passphrase", local),
    /Could not unlock/,
  );
  local.setItem(vaultKey("other"), record);
  await assert.rejects(
    unlockVault("other", password, local),
    /Could not unlock/,
  );
  const reopened = await unlockVault(account, password, local);
  assert.deepEqual(metadata(reopened), [{ name: "session", origin }]);
  const saved = JSON.parse(record);
  saved.payload =
    (saved.payload[0] === "a" ? "b" : "a") + saved.payload.slice(1);
  local.setItem(key, JSON.stringify(saved));
  await assert.rejects(
    unlockVault(account, password, local),
    /Could not unlock/,
  );
  await assert.rejects(saveSecret(reopened, entry), /another tab/);
});
test("Exact destination match, redaction and forced redirect rejection", async () => {
  const vault = await unlockVault(account, password, store());
  await saveSecret(vault, entry);
  const [url, opts, uses, redact] = buildVaultRequest(vault, request(), vars);
  assert.equal(url, origin + "/users");
  assert.equal(opts.headers.get("x-key"), value);
  assert.equal(uses, true);
  assert.equal(opts.redirect, "error");
  assert.equal(redact(value + " " + value), "[REDACTED] [REDACTED]");
  for (const baseurl of [
    origin + ".example.org",
    origin + ":8443",
    "http://api.example.com",
    "https://sub.api.example.com",
  ])
    assert.throws(
      () => buildVaultRequest(vault, request(), { baseurl }),
      /origin/,
    );
  assert.throws(() => buildVaultRequest(null, request(), vars), /Unlock/);
  await removeSecret(vault, entry.name);
  assert.throws(() => buildVaultRequest(vault, request(), vars), /not found/);
});
test("Vault values cannot be routed to URLs, indirect URLs or query API keys", async () => {
  const vault = await unlockVault(account, password, store());
  await saveSecret(vault, entry);
  const r = request();
  const data = { ...vars, indirect: "{{vault:session}}" };
  for (const value of ["{{vault:session}}", "{{indirect}}"]) {
    const path = {
      ...r,
      url: origin + "/:id",
      pathParams: [{ key: "id", value }],
    };
    assert.throws(() => buildVaultRequest(vault, path, data), /URLs/);
  }
  for (const url of [
    origin + "/{{vault:session}}",
    origin + "?key={{indirect}}",
  ])
    assert.throws(() => buildVaultRequest(vault, { ...r, url }, data), /URLs/);
  const query = {
    type: "apiKey",
    name: "access",
    value: "{{indirect}}",
    location: "query",
  };
  assert.throws(
    () => buildVaultRequest(vault, r, data, undefined, query),
    /URLs/,
  );
  const safe = buildVaultRequest(vault, r, data, {
    type: "bearer",
    token: "{{indirect}}",
  });
  assert.equal(safe[1].headers.get("authorization"), "Bearer " + value);
});
test("Insecure or ambiguous destinations are rejected and idle sessions expire", async (t) => {
  for (const input of [
    "http://example.org",
    "https://*.example.org",
    "https://example.org/path",
    "https://user@host",
    "https://host?a=1",
  ])
    assert.throws(() => normalizeOrigin(input));
  assert.equal(normalizeOrigin("https://API.example.com:443/"), origin);
  const vault = await unlockVault(account, password, store());
  await saveSecret(vault, entry);
  const future = Date.now() + lockAfter + 1;
  t.mock.method(Date, "now", () => future);
  assert.throws(() => buildVaultRequest(vault, request(), vars), /Unlock/);
  assert.throws(() => metadata(vault), /Unlock/);
});
