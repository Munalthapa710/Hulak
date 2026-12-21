import test from "node:test";
import assert from "node:assert/strict";
import { runAssertions, captureValue, jsonValue } from "../src/lib/assertions.js";

const response = {
  status: 201,
  time: 55,
  raw: '{"data":[{"id":23,"enabled":false,"name":"demo","empty":null}]}',
  headers: new Headers({ "Content-Type": "application/json; charset=utf-8" }),
};
test("default 2xx and legacy status expectations", () => {
  assert.equal(runAssertions({}, response).pass, true);
  assert.equal(runAssertions({ expected: "200" }, response).pass, false);
  assert.equal(
    runAssertions({ expected: "404" }, { ...response, status: 404 }).pass,
    true,
  );
  assert.equal(runAssertions({ expected: "2oo" }, response).pass, false);
});
test("JSON, time, header and body checks run together with actionable results", () => {
  const assertions = [
    { kind: "json", path: "$.data[0].id", value: "23" },
    { kind: "exists", path: "data[0].empty" },
    { kind: "header", path: "content-type", value: "application/json" },
    { kind: "time", value: "55" },
    { kind: "contains", value: "demo" },
    { kind: "present", path: "Content-Type" },
    { kind: "equals", value: response.raw },
    {
      kind: "headerEquals",
      path: "Content-Type",
      value: response.headers.get("content-type"),
    },
  ];
  const results = runAssertions({ assertions }, response);
  assert.equal(results.pass, true);
  assert.equal(results.summary.split("\n").length, 9);
  assert.doesNotMatch(results.summary, /demo/);
  const failing = runAssertions(
    {
      assertions: [
        { kind: "time", value: "54" },
        { kind: "json", path: "data[0].id", value: "30" },
        { kind: "present", path: "X-Missing" },
      ],
    },
    response,
  );
  assert.equal(failing.pass, false);
  assert.equal(failing.summary.match(/FAIL/g).length, 3);
});
test("capture supports arrays, falsy values, raw text and invalid paths", () => {
  assert.equal(captureValue(response.raw, "data[0].enabled"), "false");
  assert.equal(captureValue(response.raw, "data[0].empty"), "null");
  assert.equal(captureValue(response.raw, "data[0].name"), "demo");
  assert.equal(captureValue("plain", ""), "plain");
  assert.equal(jsonValue("[3]", "$[0]"), 3);
  assert.throws(() => captureValue("not JSON", "data"));
  assert.throws(() => captureValue("x".repeat(8193), ""));
  for (const path of [
    "data[0].unknown",
    "constructor",
    "__proto__",
    "data[0].id()",
    "data[0].id.x",
  ])
    assert.throws(() => jsonValue(response.raw, path));
});
test("malformed shared checks fail closed", () => {
  for (const rule of [
    null,
    {},
    { kind: "constructor" },
    { kind: "header", path: "bad name", value: "a" },
    { kind: "json", path: "$[eval()]", value: "1" },
  ])
    assert.equal(runAssertions({ assertions: [rule] }, response).pass, false);
});
