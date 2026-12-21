import { test } from "node:test";
import assert from "node:assert/strict";
import { auth, team, outbox } from "./fake.test.mjs";
import { make } from "../src/lib/core.js";

function client() {
  let cookie = "";
  return async (fn, method, body = {}, query = {}, expected = 200) => {
    const res = {
      code: 200,
      setHeader(k, v) {
        if (k === "Set-Cookie") cookie = v.split(";")[0];
      },
      status(code) {
        this.code = code;
        return this;
      },
      json(data) {
        this.data = data;
      },
    };
    await fn(
      {
        headers: { cookie, "content-type": "application/json" },
        method,
        body,
        query,
      },
      res,
    );
    assert.equal(res.code, expected, JSON.stringify(res.data).slice(0, 300));
    return res.data;
  };
}
test("team collection reviews", async (t) => {
  const owner = client(),
    member = client(),
    guest = client();
  const addr = "member-review@example.org";
  for (const [who, email] of [
    [owner, "owner-review@example.org"],
    [member, addr],
  ]) {
    await who(auth, "POST", {
      action: "register",
      email,
      password: "review-password-test",
    });
  }
  const a = { ...make("First", "Group"), params: [] },
    b = make("Second", "Group"),
    c = make("Separate", "Other");
  const doc = { items: [a, b, c], variables: [] };
  const { id, version } = await owner(team, "POST", { doc });
  const query = { id, action: "reviews" };
  const post = (who, body, expected = 200) =>
    who(team, "POST", body, query, expected);
  const get = () => owner(team, "GET", {}, { id });
  const pull = {
    op: "open",
    title: "Change route",
    version,
    changes: [{ id: a.id, values: { url: "https://example.org/list" } }],
  };
  await owner(
    team,
    "POST",
    { role: "viewer", email: addr },
    { id, action: "invite" },
  );
  await member(
    team,
    "POST",
    { secret: outbox.at(-1).text.match(/invite\/[a-f0-9]+\/([a-f0-9]+)/)[1] },
    { id, action: "accept" },
  );
  const account = (await get()).social.people.find(
    (p) => p.email === addr,
  ).account;
  const changeRole = (access) =>
    owner(team, "POST", { account, access }, { id, action: "access" });
  await t.test("blocks unauthorized and invalid patches", async () => {
    await guest(team, "GET", {}, query, 401);
    await post(member, pull, 403);
    for (const values of [
      { id: "replacement" },
      { script: "unexpected" },
      { name: "First" },
      { url: 123 },
      { method: "CONNECT" },
    ])
      await post(owner, { ...pull, changes: [{ id: a.id, values }] }, 400);
    await post(
      owner,
      { ...pull, changes: [...pull.changes, ...pull.changes] },
      400,
    );
    await post(
      owner,
      {
        ...pull,
        changes: [...pull.changes, { id: c.id, values: { body: "x" } }],
      },
      400,
    );
    await post(
      owner,
      {
        ...pull,
        changes: [{ id: a.id, values: { body: "x".repeat(100001) } }],
      },
      413,
    );
    await post(owner, { ...pull, version: "stale" }, 409);
  });
  await t.test(
    "review comments, role checks, unrelated edits, history and replay",
    async () => {
      await changeRole("editor");
      const reviewId = (await post(member, pull)).reviews[0].id;
      const merge = { reviewId, op: "merge", version };
      await post(member, merge, 403);
      await changeRole("viewer");
      await post(member, { op: "close", reviewId }, 403);
      const discussion = await post(member, {
        op: "comment",
        reviewId,
        message: "Review this route",
      });
      assert.equal(discussion.reviews[0].notes[0].author, addr);
      const changed = await owner(
        team,
        "PUT",
        { version, doc: { ...doc, items: [a, { ...b, name: "Keep me" }, c] } },
        { id },
      );
      await post(owner, merge, 409);
      const merged = await post(owner, { ...merge, version: changed.version });
      assert.equal(merged.reviews[0].status, "Merged");
      const state = await get();
      assert.equal(state.doc.items[0].url, pull.changes[0].values.url);
      assert.equal(state.doc.items[0].params, undefined);
      assert.equal(state.doc.items[1].name, "Keep me");
      assert.equal(state.social.history.length, 2);
      await post(owner, merge, 409);
    },
  );
  await t.test(
    "conflicting requests cannot overwrite another save",
    async () => {
      const current = await get();
      const reviewId = (
        await post(owner, {
          ...pull,
          version: current.version,
          changes: [{ id: b.id, values: { name: "Proposal" } }],
        })
      ).reviews[0].id;
      const changed = await owner(
        team,
        "PUT",
        { version: current.version, doc },
        { id },
      );
      const list = await member(team, "GET", {}, query);
      assert.deepEqual(list.reviews[0].conflicts, ["Keep me"]);
      await post(
        owner,
        { op: "merge", reviewId, version: changed.version },
        409,
      );
      const closed = await post(owner, { op: "close", reviewId });
      assert.equal(closed.reviews[0].status, "Closed");
      assert.deepEqual((await get()).doc, doc);
      await changeRole("remove");
      await member(team, "GET", {}, query, 403);
    },
  );
});
