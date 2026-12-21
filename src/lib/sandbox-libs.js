import * as chai from "chai";
import { dynamic as generators } from "./dynamic-values.js";
import { renderTemplate } from "./visualizer.js";
import { Validator } from "@cfworker/json-schema";
import _ from "lodash";
import moment from "moment";
import * as uuid from "uuid";
import Papa from "papaparse";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import * as buffer from "buffer";
import events from "events";
import path from "path-browserify";
import querystring from "querystring-es3";
import semver from "semver";
import * as yaml from "yaml";
import * as fastXml from "fast-xml-parser";

function csv(text, opts = {}) {
  const header = opts.columns === true;
  const result = Papa.parse(String(text), {
    header,
    delimiter: opts.delimiter || ",",
    quoteChar: opts.quote || '"',
    skipEmptyLines: !!opts.skip_empty_lines,
    transform: (v) => (opts.trim ? v.trim() : v),
  });
  if (result.errors.length) throw Error(result.errors[0].message);
  if (Array.isArray(opts.columns))
    return result.data.map((row) =>
      Object.fromEntries(opts.columns.map((k, i) => [k, row[i]])),
    );
  return result.data;
}
function xml(text, opts = {}) {
  const input = String(text);
  if (
    /<!DOCTYPE|<!ENTITY/i.test(input) ||
    input.length > 262144 ||
    XMLValidator.validate(input) !== true
  )
    throw Error("Use a valid XML document under 256 KB without DTDs.");
  const doc = new XMLParser({
    ignoreAttributes: !!opts.ignoreAttrs,
    attributesGroupName: opts.attrkey || "$",
    attributeNamePrefix: "",
    textNodeName: opts.charkey || "_",
    parseTagValue: false,
    parseAttributeValue: false,
    ignoreDeclaration: true,
    trimValues: !!opts.trim,
    isArray: (name, path, leaf, attribute) =>
      !attribute && opts.explicitArray !== false && path.includes("."),
  }).parse(input);
  return opts.explicitRoot === false ? Object.values(doc)[0] : doc;
}
const xml2js = {
  parseStringPromise: async (text, opts) => xml(text, opts),
  parseString(text, opts, callback) {
    if (typeof opts === "function") {
      callback = opts;
      opts = {};
    }
    let data;
    try {
      data = xml(text, opts);
    } catch (e) {
      return callback(e);
    }
    return callback(null, data);
  },
};

// Explicit imports only. Never resolve a module URL supplied by a script.
const packages = new Map([
  ["chai", chai],
  ["assert", chai.assert],
  ["lodash", _],
  ["moment", moment],
  ["uuid", uuid],
  ["papaparse", Papa],
  ["csv-parse/sync", { parse: csv }],
  ["csv-parse/lib/sync", csv],
  ["xml2js", xml2js],
  ["yaml", yaml],
  ["semver", semver],
  ["fast-xml-parser", fastXml],
  ["buffer", buffer],
  ["events", events],
  ["path", path],
  ["path-browserify", path],
  ["querystring", querystring],
  ["querystring-es3", querystring],
  ["url", { URL, URLSearchParams }],
  ["timers", { setTimeout, clearTimeout, setInterval, clearInterval }],
  ["atob", (value) => buffer.Buffer.from(value, "base64").toString("latin1")],
  ["btoa", (value) => buffer.Buffer.from(value, "latin1").toString("base64")],
]);
function bundled(name) {
  const specifier = String(name).replace(/^(?:npm|node):/, "");
  const at = specifier.lastIndexOf("@");
  const key = at > 0 ? specifier.slice(0, at) : specifier;
  const version =
    typeof RELAY_PACKAGE_VERSIONS === "object" &&
    Object.hasOwn(RELAY_PACKAGE_VERSIONS, key)
      ? RELAY_PACKAGE_VERSIONS[key]
      : undefined;
  if (at > 0 && packages.has(key)) {
    const range = specifier.slice(at + 1);
    if (
      !version ||
      !range ||
      range.length > 64 ||
      !semver.satisfies(version, range)
    )
      throw Error(
        "Package version unavailable. Bundled " +
          key +
          (version ? "@" + version : " compatibility API"),
      );
  }
  if (packages.has(key)) return packages.get(key);
  throw Error(
    "Package unavailable in the offline sandbox: " + String(name).slice(0, 80),
  );
}
function dynamic(name) {
  if (name === "$guid" || name === "$randomUUID") return uuid.v4();
  return Object.hasOwn(generators, name) ? generators[name]() : undefined;
}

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
  api.replaceIn = (value) => {
    let remaining = 2048;
    function expand(input, stack) {
      return String(input).replace(
        /\{\{\s*([-$a-zA-Z0-9_.]+)\s*\}\}/g,
        (all, k) => {
          if (--remaining < 0) throw Error("Too many substitutions");
          if (stack.includes(k) || stack.length >= 12) return all;
          const resolved = api.get(k);
          return resolved == null
            ? (dynamic(k) ?? all)
            : expand(resolved, [...stack, k]);
        },
      );
    }
    return expand(value, []);
  };
  return api;
}
function rowView(list, same) {
  const api = {
    all: () => list.map((x) => ({ ...x })),
    get: (k) => list.find((x) => same(x.key, k))?.value,
    has: (k) => list.some((x) => same(x.key, k)),
    each: (fn) => api.all().forEach(fn),
    map: (fn) => api.all().map(fn),
    filter: (fn) => api.all().filter(fn),
    find: (fn) => api.all().find(fn),
    reduce: (fn, ...args) => api.all().reduce(fn, ...args),
    idx: (i) => api.all()[i],
    one: (k) => api.all().find((x) => same(x.key, k)),
    toJSON: () => api.all(),
    toObject: (options = {}) => {
      const out = dict();
      for (const { key, value, disabled } of list) {
        if (disabled && options.excludeDisabled) continue;
        const name = options.ignoreCase ? key.toLowerCase() : key;
        if (options.multiValue) (out[name] ??= []).push(value);
        else out[name] = value;
      }
      return { ...out };
    },
    count: () => list.length,
  };
  return api;
}
function headerList(input, mutable) {
  const list = [];
  function add(entry) {
    if (typeof entry === "string") {
      const idx = entry.indexOf(":");
      if (idx < 1) throw Error("Invalid header");
      entry = {
        key: entry.slice(0, idx).trim(),
        value: entry.slice(idx + 1).trim(),
      };
    }
    const { key, value } = entry;
    if (
      typeof key !== "string" ||
      !/^[\w-]+$/.test(key) ||
      /[\r\n]/.test(value)
    )
      throw Error("Invalid header");
    list.push({ key: String(key), value: String(value) });
  }
  if (Array.isArray(input)) {
    for (const row of input) if (!row.disabled) add(row);
  } else
    for (const [key, value] of Object.entries(input || {})) add({ key, value });
  const same = (k, name) => k.toLowerCase() === String(name).toLowerCase();
  const api = {
    ...rowView(list, same),
    toString: () => list.map((x) => x.key + ": " + x.value).join("\r\n"),
  };
  if (mutable) {
    api.remove = (k) => {
      for (let i = list.length - 1; i >= 0; i--)
        if (same(list[i].key, k)) list.splice(i, 1);
    };
    api.add = add;
    api.clear = () => {
      list.length = 0;
    };
    api.append = (rows) => rows.forEach(add);
    api.upsert = (x) => {
      api.remove(typeof x === "string" ? x.split(":")[0].trim() : x.key);
      add(x);
    };
  }
  return api;
}
function urlView(input) {
  const raw = String(input || "");
  const match = raw.match(
    /^(?:([A-Za-z][\w+.-]*):\/\/)?([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/,
  );
  const [, protocol, authority = "", path = "", search = "", hash] =
    match || [];
  const host = authority.replace(/^.*@/, "").replace(/:\d+$/, "");
  const port = authority.match(/:(\d+)$/)?.[1];
  const entries = Array.from(new URLSearchParams(search), ([key, value]) => ({
    key,
    value,
  }));
  const query = {
    ...rowView(entries, (key, other) => key === other),
    toString: () => search,
  };
  return Object.freeze({
    raw,
    protocol,
    host: host.split("."),
    port,
    path: path.replace(/^\//, "").split("/").filter(Boolean),
    hash,
    query,
    getHost: () => host,
    getProtocol: () => protocol,
    getPort: () => port,
    getRemote: () => authority,
    getPath: () => path || "/",
    getQueryString: () => search,
    getPathWithQuery: () => (path || "/") + (search ? "?" + search : ""),
    toString: () => raw,
    toJSON: () => raw,
    valueOf: () => raw,
  });
}
function bodyView(body) {
  if (!body) return undefined;
  const { mode } = body;
  const value = body[mode];
  const fields = Array.isArray(value)
    ? rowView(value, (a, b) => a === b)
    : null;
  const object = {
    ...body,
    ...(fields ? { [mode]: fields } : {}),
    toJSON: () => structuredClone(body),
    toString: () =>
      fields
        ? new URLSearchParams(
            value.filter((x) => !x.disabled).map((x) => [x.key, x.value]),
          ).toString()
        : mode === "raw"
          ? body.raw
          : JSON.stringify(value),
  };
  return Object.freeze(object);
}
function response(r) {
  if (!r) return undefined;
  const headers = headerList(r.headers, false);
  const encoded = new TextEncoder();
  const data = {
    code: r.status,
    status: r.statusText,
    responseTime: r.time,
    responseSize: encoded.encode(r.raw).length,
    stream: buffer.Buffer.from(r.raw || ""),
    headers,
    text: () => r.raw,
    json: () => JSON.parse(r.raw),
    size: () => {
      const body = encoded.encode(r.raw).length,
        header = encoded.encode(headers.toString()).length;
      return { body, header, total: body + header };
    },
    getResponseSize: () => data.size().body,
    getResponseHeader: (key) => headers.get(key),
    toJSON: () => ({
      code: r.status,
      status: r.statusText,
      responseTime: r.time,
      header: headers.all(),
      body: r.raw,
    }),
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
      continue: 100,
      switchingProtocols: 101,
      ok: 200,
      created: 201,
      accepted: 202,
      noContent: 204,
      partialContent: 206,
      movedPermanently: 301,
      found: 302,
      seeOther: 303,
      temporaryRedirect: 307,
      permanentRedirect: 308,
      badRequest: 400,
      unauthorized: 401,
      forbidden: 403,
      notFound: 404,
      methodNotAllowed: 405,
      notAcceptable: 406,
      requestTimeout: 408,
      conflict: 409,
      gone: 410,
      preconditionFailed: 412,
      payloadTooLarge: 413,
      unsupportedMediaType: 415,
      notModified: 304,
      unprocessableEntity: 422,
      tooManyRequests: 429,
      badGateway: 502,
      serviceUnavailable: 503,
      notImplemented: 501,
      gatewayTimeout: 504,
      internalServerError: 500,
    })) {
      Object.defineProperty(be, label, {
        get: () => expect(r.status).equal(code),
      });
    }
    const checkJson = () =>
      negative
        ? chai.expect(data.json).to.throw()
        : chai.expect(data.json).not.to.throw();
    Object.defineProperty(be, "json", { get: checkJson });
    const have = {
      status: (code) =>
        code instanceof RegExp
          ? expect(r.statusText).match(code)
          : expect(typeof code === "number" ? r.status : r.statusText).equal(
              code,
            ),
      header: (k, ...args) =>
        args.length
          ? args[0] instanceof RegExp
            ? expect(headers.get(k)).match(args[0])
            : expect(headers.get(k)).equal(args[0])
          : expect(headers.has(k)).true,
      body: (...args) =>
        args.length
          ? args[0] instanceof RegExp
            ? expect(r.raw).match(args[0])
            : expect(r.raw).equal(args[0])
          : expect(Boolean(r.raw)).true,
      jsonBody: (...args) =>
        args.length
          ? expect(data.json()).deep.nested.property(...args)
          : checkJson(),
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

export function create(data, network) {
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
    ...data.scopes?.Folder,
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
  // A callback can register additional tests after the main script returns.
  // The worker deadline still governs the whole script, including timers.
  const scheduled = new Map();
  const timers = {
    setTimeout(fn, delay, ...args) {
      if (scheduled.size >= 50) throw Error("Maximum 50 pending timers");
      let handle;
      const job = new Promise((resolve, reject) => {
        handle = setTimeout(() => {
          scheduled.delete(handle);
          Promise.resolve()
            .then(() => fn(...args))
            .then(resolve, reject);
        }, delay);
        scheduled.set(handle, resolve);
      });
      pending.push(job);
      return handle;
    },
    clearTimeout(handle) {
      if (!scheduled.has(handle)) return;
      clearTimeout(handle);
      scheduled.get(handle)();
      scheduled.delete(handle);
    },
    setInterval,
    clearInterval,
  };
  let activeIndex;
  function dispatch(kind, input, variables, callback) {
    const job = Promise.resolve().then(async () => {
      if (typeof network !== "function")
        throw Error("Request broker unavailable.");
      if (
        kind === "sendRequest" &&
        input !== null &&
        typeof input === "object"
      ) {
        if (typeof input.getPath === "function") input = input.toString();
        else if (input === request)
          input = {
            url: input.url.toString(),
            method: input.method,
            header: headers.all(),
            body: data.request?.body,
          };
        else if (typeof input.url?.getPath === "function")
          input = { ...input, url: input.url.toString() };
      }
      const result = await network(kind, input, {
        ...vars.toObject(),
        ...variables,
      });
      return result === null ? null : response(result);
    });
    if (typeof callback !== "function") {
      // Allow a caller's .then() to register assertions before finish resolves.
      pending.push(job.catch(() => {}));
      return job;
    }
    pending.push(
      job.then(
        (value) => callback(null, value),
        (error) => callback(error, undefined),
      ),
    );
  }
  const request = Object.freeze({
    ...data.request,
    url: urlView(data.request?.url),
    body: bodyView(data.request?.body),
    headers,
    getHeaders: headers.toObject,
    getHeader: (k) => headers.get(k),
    ...(pre
      ? {
          addHeader: headers.add,
          removeHeader: headers.remove,
          upsertHeader: headers.upsert,
        }
      : {}),
    toJSON: () => ({ ...data.request, header: headers.all() }),
  });
  let visualization;
  const pm = {
    visualizer: {
      set(template, model) {
        visualization = renderTemplate(template, model);
      },
      clear() {
        visualization = null;
      },
    },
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
    request,
    response: response(data.response),
    expect: chai.expect,
    require: (name) =>
      /^(?:node:)?timers$/.test(name) ? timers : bundled(name),
    sendRequest: (input, callback) =>
      dispatch("sendRequest", input, {}, callback),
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
      return pm;
    },
  };
  pm.test.index = () => activeIndex ?? tests.length;
  pm.test.skip = (name) => {
    if (tests.length >= 50) throw Error("Maximum 50 tests");
    tests.push({ name: String(name), pass: true, skipped: true });
    return pm;
  };
  const stop = Symbol();
  let skip = false,
    next;
  pm.execution = {
    runRequest(id, options = {}, callback) {
      if (typeof options === "function") {
        callback = options;
        options = {};
      }
      return dispatch("runRequest", id, options?.variables || {}, callback);
    },
    location: Object.freeze(
      Object.assign(
        [...(data.location || [pm.info.requestName].filter(Boolean))],
        { current: pm.info.requestName },
      ),
    ),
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
  const legacyTests = dict();
  const postman = Object.freeze({
    setNextRequest: pm.execution.setNextRequest,
    getEnvironmentVariable: environment.get,
    setEnvironmentVariable: environment.set,
    clearEnvironmentVariable: environment.unset,
    clearEnvironmentVariables: environment.clear,
    getGlobalVariable: globals.get,
    setGlobalVariable: globals.set,
    clearGlobalVariable: globals.unset,
    clearGlobalVariables: globals.clear,
    getResponseHeader: (key) => pm.response?.headers.get(key),
    replaceIn: vars.replaceIn,
  });
  const legacy = {
    _: _,
    responseBody: data.response?.raw,
    responseTime: data.response?.time,
    responseHeaders: pm.response?.headers.toObject(),
    responseCode: pm.response
      ? {
          code: pm.response.code,
          name: pm.response.status,
          detail: pm.response.status,
        }
      : undefined,
    environment: environment.toObject(),
    globals: globals.toObject(),
    request: {
      ...data.request,
      url: String(request.url),
      headers: headers.toObject(),
      data: request.body?.raw,
    },
    data: row.toObject(),
    iteration: pm.info.iteration,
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
    timers,
    legacy,
    postman,
    tests: legacyTests,
    stop,
    console: { log, info: log, warn: log, error: log, debug: log },
    async finish() {
      for (const job of pending) await job;
      for (const [name, result] of Object.entries(legacyTests)) {
        if (tests.length >= 50) throw Error("Maximum 50 tests");
        tests.push({ name, pass: !!result });
      }
      return {
        tests,
        logs,
        visualization,
        variables,
        changes,
        next,
        skip,
        headers: pre ? headers.all() : undefined,
      };
    },
  };
}
