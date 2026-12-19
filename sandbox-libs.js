import * as chai from "chai";
import { Validator } from "@cfworker/json-schema";

function dict(input) {
  return Object.assign(Object.create(null), input);
}
function scope(initial, changes, readonly = false) {
  const bag = dict(initial);
  function set(key, value) {
    if (readonly) throw Error("Iteration data is read-only");
    if (typeof key !== "string" || !/^[-a-zA-Z0-9_.]{1,100}$/.test(key))
      throw Error("Invalid variable name");
    if (value === undefined) {
      delete bag[key];
      changes[key] = null;
      return;
    }
    const v = typeof value === "string" ? value : JSON.stringify(value);
    if (typeof v !== "string" || v.length > 8192)
      throw Error("Variable exceeds 8192 characters");
    bag[key] = changes[key] = v;
  }
  const api = {
    get: (k) => bag[k],
    has: (k) => Object.hasOwn(bag, k),
    toObject: () => ({ ...bag }),
    set,
    unset: (k) => set(k, undefined),
    clear: () => Object.keys(bag).forEach((k) => set(k, undefined)),
  };
  api.replaceIn = (value) =>
    String(value).replace(
      /\{\{\s*([-$a-zA-Z0-9_.]+)\s*\}\}/g,
      (all, k) => api.get(k) ?? all,
    );
  return api;
}
function headerList(input, mutable) {
  const list = [];
  function add(entry) {
    const { key, value } = entry;
    if (!/^[\w-]+$/.test(key) || /[\r\n]/.test(value))
      throw Error("Invalid header");
    list.push({ key: String(key), value: String(value) });
  }
  for (const [key, value] of Object.entries(input || {})) add({ key, value });
  const same = (k, name) => k.toLowerCase() === String(name).toLowerCase();
  const api = {
    all: () => list.map((x) => ({ ...x })),
    get: (k) => list.find((x) => same(x.key, k))?.value,
    has: (k) => list.some((x) => same(x.key, k)),
    each: (fn) => api.all().forEach(fn),
    toObject: () => Object.fromEntries(list.map((x) => [x.key, x.value])),
    count: () => list.length,
  };
  if (mutable) {
    api.remove = (k) => {
      for (let i = list.length - 1; i >= 0; i--)
        if (same(list[i].key, k)) list.splice(i, 1);
    };
    api.add = add;
    api.upsert = (x) => {
      api.remove(x.key);
      add(x);
    };
  }
  return api;
}
function response(r) {
  if (!r) return undefined;
  const headers = headerList(r.headers, false);
  const data = {
    code: r.status,
    status: r.statusText,
    responseTime: r.time,
    headers,
    text: () => r.raw,
    json: () => JSON.parse(r.raw),
    size: () => ({ body: new TextEncoder().encode(r.raw).length }),
  };
  function assertions(negative) {
    function expect(v) {
      return negative ? chai.expect(v).not : chai.expect(v);
    }
    const be = {};
    for (const [label, code] of Object.entries({
      info: 1,
      success: 2,
      redirection: 3,
      clientError: 4,
      serverError: 5,
    })) {
      Object.defineProperty(be, label, {
        get: () => expect(Math.floor(r.status / 100)).equal(code),
      });
    }
    for (const [label, code] of Object.entries({
      ok: 200,
      created: 201,
      accepted: 202,
      noContent: 204,
      badRequest: 400,
      unauthorized: 401,
      forbidden: 403,
      notFound: 404,
      conflict: 409,
      internalServerError: 500,
    })) {
      Object.defineProperty(be, label, {
        get: () => expect(r.status).equal(code),
      });
    }
    Object.defineProperty(be, "json", {
      get: () => expect(data.json).not.throw(),
    });
    const have = {
      status: (code) =>
        expect(typeof code === "number" ? r.status : r.statusText).equal(code),
      header: (k, ...args) =>
        args.length
          ? expect(headers.get(k)).equal(args[0])
          : expect(headers.has(k)).true,
      body: (...args) =>
        args.length
          ? expect(r.raw).equal(args[0])
          : expect(Boolean(r.raw)).true,
      jsonBody: (...args) =>
        args.length
          ? expect(data.json()).deep.nested.property(...args)
          : expect(data.json).not.throw(),
      jsonSchema: (schema, options = {}) => {
        const version = String(schema?.$schema || "");
        const draft = version.includes("2020-12")
          ? "2020-12"
          : version.includes("2019-09")
            ? "2019-09"
            : version.includes("draft-04")
              ? "4"
              : "7";
        const result = new Validator(
          schema,
          draft,
          !options.allErrors,
        ).validate(data.json());
        return expect(result.valid).equal(
          true,
          result.errors?.[0]?.error || "JSON schema mismatch",
        );
      },
    };
    return { be, have };
  }
  data.to = assertions(false);
  data.to.not = assertions(true);
  data.not = { to: data.to.not };
  return data;
}

export function create(data) {
  const changes = { Global: dict(), Collection: dict(), Environment: dict() },
    variables = dict(),
    tests = [],
    logs = [],
    pending = [];
  const globals = scope(data.scopes?.Global, changes.Global);
  const collectionVariables = scope(
    data.scopes?.Collection,
    changes.Collection,
  );
  const environment = scope(data.scopes?.Environment, changes.Environment);
  const row = scope(data.iterationData, dict(), true);
  const vars = scope(
    data.local ?? (!data.scopes ? data.variables : {}),
    variables,
  );
  const local = vars.toObject;
  vars.toObject = () => ({
    ...globals.toObject(),
    ...collectionVariables.toObject(),
    ...environment.toObject(),
    ...data.extra,
    ...row.toObject(),
    ...local(),
  });
  vars.get = (k) => {
    const obj = vars.toObject();
    return Object.hasOwn(obj, k) ? obj[k] : undefined;
  };
  vars.has = (k) => Object.hasOwn(vars.toObject(), k);
  const pre = data.eventName === "prerequest";
  const headers = headerList(data.request?.headers, pre);
  let activeIndex;
  const pm = {
    variables: vars,
    environment,
    globals,
    collectionVariables,
    iterationData: row,
    info: Object.freeze({
      eventName: data.eventName,
      requestName: data.request?.name,
      requestId: data.request?.id,
      iteration: data.iteration ?? 0,
      iterationCount: data.iterationCount ?? 1,
    }),
    request: Object.freeze({ ...data.request, headers }),
    response: response(data.response),
    expect: chai.expect,
    require: (name) => {
      if (name === "chai") return chai;
      throw Error("Only bundled Chai is available offline.");
    },
    test(name, fn) {
      if (tests.length >= 50) throw Error("Maximum 50 tests");
      const t = { name: String(name), pass: true };
      activeIndex = tests.length;
      tests.push(t);
      function fail(e) {
        t.pass = false;
        t.error = String(e?.message || e || "Failed");
      }
      try {
        const result = fn.length
          ? new Promise((resolve, reject) => {
              const result = fn((err) => (err ? reject(err) : resolve()));
              result?.catch?.(reject);
            })
          : fn();
        if (result === false) fail();
        if (result?.then) pending.push(Promise.resolve(result).catch(fail));
      } catch (e) {
        fail(e);
      } finally {
        activeIndex = undefined;
      }
    },
  };
  pm.test.index = () => activeIndex ?? tests.length;
  pm.test.skip = (name) => {
    if (tests.length >= 50) throw Error("Maximum 50 tests");
    tests.push({ name: String(name), pass: true, skipped: true });
  };
  const stop = Symbol();
  let skip = false,
    next;
  pm.execution = {
    location: { current: pm.info.requestName },
    setNextRequest(target) {
      if (
        target !== null &&
        (typeof target !== "string" || !target.trim() || target.length > 300)
      )
        throw Error("Supply a request ID, name or null.");
      next = target;
    },
    skipRequest() {
      if (!pre) throw Error("skipRequest is available only before sending.");
      skip = true;
      throw stop;
    },
  };
  const log = (...args) => {
    if (logs.length < 50)
      logs.push(
        args
          .map((v) => String(v))
          .join(" ")
          .slice(0, 512),
      );
  };
  return {
    pm,
    stop,
    console: { log, info: log, warn: log, error: log, debug: log },
    async finish() {
      for (const job of pending) await job;
      return {
        tests,
        logs,
        variables,
        changes,
        next,
        skip,
        headers: pre ? headers.all() : undefined,
      };
    },
  };
}
