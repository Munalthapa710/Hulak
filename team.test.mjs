import test from "node:test";
import assert from "node:assert/strict";
import { auth, team, outbox } from "./fake.test.mjs";
import { make } from "./core.js";
function client() {
  let cookie = "";
  return async (fn, method, body = {}, query = {}, expected = 200) => {
    const req = {
      headers: { cookie, "content-type": "application/json" },
      method,
      body,
      query,
    };
    const res = {
      code: 200,
      setHeader(k, v) {
        if (k === "Set-Cookie") {
          assert.match(v, /HttpOnly; Secure/);
          cookie = v.split(";")[0];
        }
      },
      json(d) {
        this.data = d;
      },
      status(c) {
        this.code = c;
        return this;
      },
    };
    await fn(req, res);
    assert.equal(res.code, expected, JSON.stringify(res.data));
    return res.data;
  };
}
test("authentication, roles, email binding, invitation replay, conflicts and logout", async () => {
  const owner = client(),
    member = client(),
    guest = client();
  const login = {
    email: "owner@example.org",
    password: "test-password",
    action: "register",
  };
  await owner(auth, "POST", login);
  await guest(auth, "POST", login, {}, 409);
  await guest(
    auth,
    "POST",
    { ...login, action: "login", password: "different-password" },
    {},
    401,
  );
  await member(auth, "POST", { ...login, email: "member@example.org" });
  const doc = { items: [make()] };
  const { id, version } = await owner(team, "POST", { doc });
  await guest(team, "GET", {}, { id }, 401);
  await member(team, "GET", {}, { id }, 403);
  await owner(
    team,
    "POST",
    { email: "member@example.org", role: "viewer" },
    { id, action: "invite" },
  );
  assert.equal(outbox[0].to, "member@example.org");
  const secret = outbox[0].text.match(/invite\/[a-f0-9]+\/([a-f0-9]+)/)[1];
  await owner(team, "POST", { secret }, { id, action: "accept" }, 403);
  await member(team, "POST", { secret }, { id, action: "accept" });
  await member(team, "POST", { secret }, { id, action: "accept" }, 410);
  assert.equal((await member(team, "GET", {}, { id })).role, "viewer");
  await member(team, "PUT", { doc, version }, { id }, 403);
  await member(
    team,
    "POST",
    { email: "other@example.org", role: "editor" },
    { id, action: "invite" },
    403,
  );
  await owner(
    team,
    "PUT",
    { doc: { items: [make("Changed")] }, version },
    { id },
  );
  await owner(team, "PUT", { doc, version }, { id }, 409);
  await owner(auth, "POST", { action: "logout" });
  assert.equal((await owner(auth, "GET")).user, null);
  await owner(auth, "POST", { ...login, action: "login" });
  assert.equal((await owner(team, "GET", {}, { id })).role, "owner");
});
