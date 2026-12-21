import test from "node:test";
import assert from "node:assert/strict";
import { auth, team, outbox } from "./fake.test.mjs";
import { make } from "../src/lib/core.js";
import { organize, addFolder, moveNode } from "../src/lib/collections.js";
test("optional account handles are unique, case insensitive and require a valid password", async () => {
  const a = client(),
    b = client();
  const registration = {
    action: "register",
    email: "handle@example.org",
    username: "Sample.user",
    password: "example-only-test",
  };
  assert.equal(
    (await a(auth, "POST", registration)).user.username,
    "sample.user",
  );
  const login = {
    action: "login",
    email: "SAMPLE.User",
    password: registration.password,
  };
  assert.equal((await b(auth, "POST", login)).user.email, registration.email);
  await b(auth, "POST", { ...login, password: "example-other" }, {}, 401);
  await b(auth, "POST", { ...login, email: "unknown" }, {}, 401);
  await b(
    auth,
    "POST",
    { ...registration, email: "other-handle@example.org" },
    {},
    409,
  );
  await b(
    auth,
    "POST",
    { ...registration, email: "other-handle@example.org", username: "../bad" },
    {},
    400,
  );
});
test("Password recovery keeps the public result uniform, enforces the cooldown, and revokes earlier sessions", async () => {
  const a = client(),
    b = client();
  const email = "fixture-recovery@example.org",
    password = "mock-password-42";
  await a(auth, "POST", {
    action: "register",
    email,
    password,
    name: "Maya Test",
  });
  const count = outbox.length;
  const forgot = (address) =>
    b(auth, "POST", { action: "forgot", email: address });
  const unknown = await forgot("unknown-fixture@example.org");
  assert.equal(outbox.length, count);
  assert.deepEqual(await forgot(email), unknown);
  assert.equal(outbox.length, count + 1);
  await forgot(email);
  assert.equal(outbox.length, count + 1);
  const mail = outbox.at(-1);
  assert.equal(mail.to, email);
  const [, account, secret] = mail.text.match(
    /#reset\/([a-f0-9]{64})\/([a-f0-9]{64})/,
  );
  const reset = {
    action: "reset",
    account,
    secret,
    password: "new-example-password",
  };
  await b(auth, "POST", { ...reset, secret: "x".repeat(64) }, {}, 400);
  await b(auth, "POST", { ...reset, password: "short" }, {}, 400);
  await b(auth, "POST", reset);
  await b(auth, "POST", reset, {}, 400);
  assert.equal((await a(auth, "GET")).user, null);
  await b(auth, "POST", { email, password, action: "login" }, {}, 401);
  assert.equal(
    (
      await b(auth, "POST", {
        email,
        password: reset.password,
        action: "login",
      })
    ).user.name,
    "Maya Test",
  );
});
test("Stay signed in controls whether the Relay login cookie persists", async () => {
  const body = {
    email: "fixture-temporary@example.org",
    action: "register",
    password: "temporary-example",
    remember: false,
  };
  let value;
  const res = {
    setHeader(k, v) {
      if (k === "Set-Cookie") value = v;
    },
    json() {},
    status(n) {
      throw Error("Unexpected auth status " + n);
    },
  };
  const post = () =>
    auth(
      { headers: { "content-type": "application/json" }, method: "POST", body },
      res,
    );
  await post();
  assert.doesNotMatch(value, /Max-Age|Expires/);
  body.remember = true;
  body.action = "login";
  await post();
  assert.match(value, /Max-Age=604800/);
});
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
  assert.equal(outbox.at(-1).to, "member@example.org");
  const secret = outbox.at(-1).text.match(/invite\/[a-f0-9]+\/([a-f0-9]+)/)[1];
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

test("workspace collaboration and version history", async (t) => {
  const owner = client(),
    member = client();
  const ownerEmail = "workspace-owner@example.org",
    memberEmail = "collaborator@example.org";
  for (const [account, email] of [
    [owner, ownerEmail],
    [member, memberEmail],
  ]) {
    await account(auth, "POST", {
      action: "register",
      email,
      password: "temporary-test-password",
    });
  }
  const first = make("List users"),
    second = make("Get user");
  const doc = {
    items: [first, second],
    variables: [
      {
        scope: "Global",
        target: "",
        key: "baseurl",
        value: "https://example.org",
        enabled: true,
      },
    ],
  };
  async function setup(role = "viewer", join = true) {
    const { id, version } = await owner(team, "POST", {
      doc,
      name: "QA workspace",
    });
    const get = (who, expected = 200) => who(team, "GET", {}, { id }, expected);
    const action = (who, name, body, expected = 200) =>
      who(team, "POST", body, { id, action: name }, expected);
    await action(owner, "invite", { role, email: memberEmail });
    const secret = outbox
      .at(-1)
      .text.match(/invite\/[a-f0-9]+\/([a-f0-9]+)/)[1];
    if (join) await action(member, "accept", { secret });
    return { id, version, get, action, secret };
  }

  await t.test(
    "shared nested moves persist, reject viewer changes and survive a legacy field-only save",
    async () => {
      const { id, version, get } = await setup();
      const initial = organize(doc.items);
      const folders = addFolder(initial, initial.layout[0].id, "Inspector");
      const nested = moveNode(
        folders,
        first.id,
        folders.layout[0].children.at(-1).id,
      );
      const saved = await owner(team, "PUT", { doc: nested, version }, { id });
      const snapshot = await get(member);
      assert.deepEqual(snapshot.doc.layout, nested.layout);
      assert.deepEqual(
        snapshot.doc.items.map((i) => i.id),
        [second.id, first.id],
      );
      await member(
        team,
        "PUT",
        { doc: initial, version: saved.version },
        { id },
        403,
      );
      await owner(
        team,
        "PUT",
        {
          doc: { ...nested, layout: [...nested.layout, ...nested.layout] },
          version: saved.version,
        },
        { id },
        400,
      );
      await owner(
        team,
        "PUT",
        {
          doc: { items: doc.items.map((i) => ({ ...i, note: "legacy" })) },
          version: saved.version,
        },
        { id },
      );
      const after = await get(owner);
      assert.deepEqual(after.doc.layout, nested.layout);
      assert.equal(after.doc.items[1].note, "legacy");
    },
  );

  await t.test(
    "owner can cancel an invitation and the email link immediately stops working",
    async () => {
      const { get, action, secret } = await setup("editor", false);
      const { social } = await get(owner);
      assert.equal(social.pending.length, 1);
      const invite = social.pending[0];
      assert.equal(invite.email, memberEmail);
      assert.equal(invite.role, "editor");
      assert.notEqual(invite.id, secret);
      await action(owner, "cancel-invite", { inviteId: invite.id });
      await action(owner, "cancel-invite", { inviteId: invite.id }, 404);
      await action(member, "accept", { secret }, 410);
      await get(member, 403);
      assert.deepEqual((await get(owner)).social.pending, []);
    },
  );

  await t.test(
    "only the owner can change access, and removal revokes an existing session",
    async () => {
      const { id, get, action, version } = await setup();
      const { people } = await owner(
        team,
        "GET",
        {},
        { id, action: "members" },
      );
      const account = people.find(
        (person) => person.email === memberEmail,
      ).account;
      const creator = people.find(
        (person) => person.email === ownerEmail,
      ).account;
      assert.equal(people.length, 2);
      assert.deepEqual((await get(member)).social.people, []);
      assert.deepEqual((await get(member)).social.pending, []);
      await member(team, "GET", {}, { id, action: "members" }, 403);
      await action(member, "access", { account, access: "editor" }, 403);
      await action(
        owner,
        "access",
        { account: creator, access: "remove" },
        400,
      );
      await action(owner, "access", { account, access: "owner" }, 400);
      await action(owner, "access", { account, access: "editor" });
      assert.equal((await get(member)).role, "editor");
      await action(
        member,
        "access",
        { account: creator, access: "remove" },
        403,
      );
      await member(team, "PUT", { version, doc }, { id });
      await action(owner, "access", { account, access: "viewer" });
      await member(team, "PUT", { version, doc }, { id }, 403);
      assert.equal((await member(auth, "GET")).user.teams[id], "QA workspace");
      const removed = await action(owner, "access", {
        account,
        access: "remove",
      });
      assert.equal(removed.social.people.length, 1);
      assert.equal(removed.social.log[0].action, "Removed a member");
      assert.equal((await member(auth, "GET")).user.teams[id], undefined);
      await get(member, 403);
      await member(team, "PUT", { version, doc }, { id }, 403);
      await action(
        member,
        "comment",
        { text: "Removed", requestId: first.id },
        403,
      );
      await member(team, "GET", {}, { id, action: "stream" }, 403);
    },
  );

  await t.test(
    "thread permissions, reply scope, resolve, reopen and cascade deletion",
    async () => {
      const { action, get, version } = await setup();
      const comment = (
        who,
        text,
        replyTo,
        expected = 200,
        requestId = first.id,
      ) => action(who, "comment", { requestId, text, replyTo }, expected);
      await comment(member, "  ", null, 400);
      await comment(member, "x".repeat(1501), null, 400);
      await comment(member, "Unknown", null, 400, "unsaved");
      const root = (await comment(owner, "  Can you check this?  ")).social
        .comments[0];
      assert.equal(root.by, ownerEmail);
      assert.equal(root.text, "Can you check this?");
      const thread = { commentId: root.id };
      await action(member, "resolve", thread, 403);
      await action(member, "delete-comment", thread, 403);
      await comment(member, "Wrong request", root.id, 409, second.id);
      const reply = (await comment(member, "Yes", root.id)).social.comments[1];
      assert.equal(reply.by, memberEmail);
      assert.equal(reply.replyTo, root.id);
      await comment(owner, "Nested reply", reply.id, 409);
      assert.equal(
        (await action(owner, "resolve", thread)).social.comments[0].resolved,
        true,
      );
      await comment(member, "Closed", root.id, 409);
      assert.equal(
        (await action(owner, "resolve", thread)).social.comments[0].resolved,
        false,
      );
      await comment(member, "Reopened", root.id);
      const other = (
        await comment(member, "Other discussion", null, 200, second.id)
      ).social.comments.at(-1);
      const result = await action(owner, "delete-comment", thread);
      assert.deepEqual(result.social.comments, [other]);
      await action(owner, "delete-comment", thread, 404);
      await action(member, "delete-comment", { commentId: other.id });
      const state = await get(owner);
      assert.equal(state.version, version);
      assert.deepEqual(state.social.comments, []);
      assert.deepEqual(state.social.history, []);
    },
  );

  await t.test(
    "revision previews, stale writes, restore and undo preserve roles and discussions",
    async () => {
      const { id, get, action, version } = await setup("editor");
      const account = (await get(owner)).social.people.find(
        (p) => p.email === memberEmail,
      ).account;
      const changed = { items: [{ ...first, name: "Changed" }], variables: [] };
      const next = await member(team, "PUT", { doc: changed, version }, { id });
      assert.notEqual(next.version, version);
      await member(
        team,
        "PUT",
        { doc: changed, version: next.version },
        { id },
      );
      const before = await get(owner);
      assert.equal(before.social.history.length, 1);
      assert.equal(before.social.author, memberEmail);
      const snapshot = before.social.history[0];
      assert.equal(snapshot.actor, ownerEmail);
      assert.equal(snapshot.count, 2);
      assert.equal(snapshot.doc, undefined);
      const preview = await member(
        team,
        "GET",
        {},
        { id, action: "revision", revision: snapshot.id },
      );
      assert.deepEqual(preview.entry.doc, doc);
      await member(
        team,
        "GET",
        {},
        { id, action: "revision", revision: "missing" },
        404,
      );
      await action(owner, "restore", { version, revision: snapshot.id }, 409);
      await action(
        owner,
        "restore",
        { version: next.version, revision: "missing" },
        404,
      );
      await owner(team, "PUT", { doc, version }, { id }, 409);
      const discussion = await action(owner, "comment", {
        requestId: first.id,
        text: "Keep this discussion",
      });
      const commentId = discussion.social.comments[0].id;
      await action(member, "resolve", { commentId });
      await action(member, "delete-comment", { commentId }, 403);
      await action(owner, "access", { account, access: "viewer" });
      const restore = { version: next.version, revision: snapshot.id };
      await action(member, "restore", restore, 403);
      const restored = await action(owner, "restore", restore);
      assert.deepEqual((await get(owner)).doc, doc);
      assert.equal((await get(member)).role, "viewer");
      assert.equal(restored.social.comments[0].resolved, true);
      assert.equal(
        restored.social.log[0].action,
        "Restored a workspace version",
      );
      await action(owner, "restore", restore, 409);
      await action(owner, "access", { account, access: "editor" });
      await action(member, "restore", {
        revision: restored.social.history[0].id,
        version: restored.version,
      });
      assert.deepEqual((await get(owner)).doc, changed);
    },
  );

  await t.test(
    "only the most recent 15 workspace snapshots are retained",
    async () => {
      const { id, get, version } = await setup();
      let current = version;
      for (let n = 0; n < 17; n++) {
        const edited = { items: [{ ...first, name: "Edit " + n }] };
        current = (
          await owner(team, "PUT", { version: current, doc: edited }, { id })
        ).version;
      }
      const state = await get(member);
      assert.equal(state.social.history.length, 15);
      const preview = await member(
        team,
        "GET",
        {},
        { id, action: "revision", revision: state.social.history[0].id },
      );
      assert.equal(preview.entry.doc.items[0].name, "Edit 15");
      assert.deepEqual(preview.entry.doc.variables, doc.variables);
    },
  );
});
