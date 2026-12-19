export const MAX_CALLS = 100,
  MAX_VISITS = 10,
  MAX_FILE = 1024 * 1024,
  MAX_DELAY = 30000;
const methods = new Set([
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PATCH",
  "PUT",
  "DELETE",
]);
export const readOnly = (method) => ["GET", "HEAD", "OPTIONS"].includes(method);

// A grant is local to one runner invocation. Keep the reviewed source and
// request identity together so a workspace edit cannot inherit it.
export function reviewScripts(requests) {
  return requests.flatMap((request) =>
    ["pre", "post"].flatMap((phase) => {
      const source = request[phase + "Script"];
      return typeof source === "string" && source.trim()
        ? [{ request, phase, source }]
        : [];
    }),
  );
}
export function approvedSender(send, grants, arm) {
  const approved = grants.map((g) => ({ ...g }));
  return (request, ...args) => {
    const phases = approved.filter((g) => g.request === request);
    if (!phases.length) return send(request, ...args);
    const copy = { ...request };
    for (const { phase, source } of phases) {
      if (copy[phase + "Script"] !== source)
        throw Error("A reviewed script changed. Review it again.");
      arm(copy, phase, true);
    }
    return send(copy, ...args);
  };
}

function validateKeys(keys) {
  if (!keys.length || keys.length > 100) throw Error("Use 1 to 100 columns.");
  if (new Set(keys).size !== keys.length)
    throw Error("Use distinct column names.");
  if (
    keys.some(
      (key) =>
        !/^[-A-Za-z0-9_.]{1,100}$/.test(key) ||
        ["__proto__", "prototype", "constructor"].includes(key),
    )
  )
    throw Error("Use valid variable names in each column.");
}
function parseCSV(text) {
  const rows = [];
  let record = [],
    value = "",
    quoted = false,
    closed = false,
    started = false;
  function column() {
    if (record.length >= 100) throw Error("Use up to 100 CSV columns.");
    record.push(value);
    value = "";
    closed = false;
  }
  function complete() {
    if (started || value.length || record.length) {
      column();
      rows.push(record);
    }
    record = [];
    started = false;
    if (rows.length > MAX_CALLS + 1)
      throw Error("Use up to " + MAX_CALLS + " data rows.");
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else value += ch;
    } else if (ch === ",") {
      column();
      started = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      complete();
    } else if (closed)
      throw Error("Unexpected character after a closing CSV quote.");
    else if (ch === '"') {
      if (value.length) throw Error("Unexpected quote in CSV field.");
      quoted = true;
      started = true;
    } else value += ch;
  }
  if (quoted) throw Error("Unclosed quoted CSV field.");
  complete();
  const keys = (rows.shift() || []).map((v) => v.trim());
  validateKeys(keys);
  return rows.map((row, index) => {
    if (row.length !== keys.length)
      throw Error(
        "Data row " + (index + 1) + " must have " + keys.length + " columns.",
      );
    return Object.fromEntries(keys.map((key, i) => [key, row[i]]));
  });
}
export function parseDataset(text, name) {
  if (
    typeof text !== "string" ||
    new TextEncoder().encode(text).length > MAX_FILE
  )
    throw Error("Choose a file up to 1 MB.");
  text = text.replace(/^\uFEFF/, "");
  let rows;
  if (/\.csv$/i.test(name)) rows = parseCSV(text);
  else if (/\.json$/i.test(name)) {
    try {
      rows = JSON.parse(text);
    } catch {
      throw Error("Invalid JSON. Expected an array of objects.");
    }
  } else throw Error("Choose a CSV or JSON file.");
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_CALLS)
    throw Error("Provide 1 to " + MAX_CALLS + " data rows.");
  const columns = new Set();
  return rows.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw Error("Data row " + (index + 1) + " must be an object.");
    const keys = Object.keys(row);
    validateKeys(keys);
    return Object.fromEntries(
      keys.map((key) => {
        columns.add(key);
        if (columns.size > 100)
          throw Error("Use up to 100 distinct variable names.");
        const value = row[key];
        if (value !== null && typeof value === "object")
          throw Error(
            "Use plain values, not nested objects or arrays, in data row " +
              (index + 1) +
              ".",
          );
        if (typeof value === "number" && !Number.isFinite(value))
          throw Error("Invalid number in row " + (index + 1) + ".");
        return [key, String(value)];
      }),
    );
  });
}

function pause(ms, signal) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}
const count = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
const statusCode = (x) =>
  Number.isInteger(x) && x >= 100 && x <= 599 ? x : null;
export function reportRows(results) {
  return results.map((r) => ({
    iteration: count(r.iteration),
    request: count(r.request),
    method: methods.has(r.method) ? r.method : "OTHER",
    status: statusCode(r.status),
    outcome: ["PASS", "FAIL", "SKIPPED", "CANCELLED", "ERROR"].includes(
      r.outcome,
    )
      ? r.outcome
      : "ERROR",
    durationMs: count(r.durationMs),
    failedTests: count(r.failedTests),
  }));
}
export function aggregate(results) {
  const rows = reportRows(results);
  const times = rows.filter((r) => r.status !== null).map((r) => r.durationMs);
  return {
    completed: rows.length,
    passed: rows.filter((r) => r.outcome === "PASS").length,
    failed: rows.filter((r) => r.outcome === "FAIL" || r.outcome === "ERROR")
      .length,
    failedTests: rows.reduce((sum, r) => sum + r.failedTests, 0),
    cancelled: rows.filter((r) => r.outcome === "CANCELLED").length,
    averageMs: times.length
      ? Math.round(times.reduce((sum, t) => sum + t, 0) / times.length)
      : null,
    maximumMs: times.length ? Math.max(...times) : null,
  };
}
export function serializeReport(results, format) {
  const rows = reportRows(results);
  if (format === "json")
    return JSON.stringify({ summary: aggregate(rows), results: rows }, null, 2);
  if (format !== "csv" || !rows.length)
    throw Error("Choose a report format and run requests first.");
  return (
    [
      Object.keys(rows[0]).join(","),
      ...rows.map((row) => Object.values(row).join(",")),
    ].join("\r\n") + "\r\n"
  );
}
export async function executeRun({
  requests,
  rows,
  delay = 0,
  signal,
  send,
  onResult,
  onProgress,
  allowRepeats = false,
  stopOnFailure = false,
}) {
  if (
    !requests.length ||
    !rows.length ||
    requests.length * rows.length > MAX_CALLS
  )
    throw Error("Use 1 to " + MAX_CALLS + " requests per run.");
  if (!Number.isInteger(delay) || delay < 0 || delay > MAX_DELAY)
    throw Error("Delay must be 0 to 30000 ms.");
  const runState = { changes: [], local: {} };
  let calls = 0;
  for (let j = 0; j < rows.length; j++) {
    const visits = new Map();
    for (let k = 0; k < requests.length; k++) {
      if (signal.aborted) return "Stopped";
      if (calls >= MAX_CALLS)
        throw Error("Stopped at the " + MAX_CALLS + "-step run limit.");
      const visit = (visits.get(k) || 0) + 1;
      if (visit > MAX_VISITS)
        throw Error(
          "Stopped after " +
            MAX_VISITS +
            " visits to one request in this iteration.",
        );
      visits.set(k, visit);
      if (delay && calls) await pause(delay, signal);
      if (signal.aborted) return "Stopped";
      calls++;
      const req = requests[k];
      const start = performance.now();
      let result;
      try {
        result = await send(
          req,
          { ...rows[j] },
          {
            iteration: j,
            iterationCount: rows.length,
            iterationData: { ...rows[j] },
            runState,
          },
        );
      } catch {
        result = { pass: false };
      }
      const cancelled = signal.aborted || !result || result.cancelled;
      const outcome = cancelled
        ? "CANCELLED"
        : result.skipped
          ? "SKIPPED"
          : result.pass
            ? "PASS"
            : statusCode(result.status)
              ? "FAIL"
              : "ERROR";
      onResult({
        id: req.id,
        name: req.name,
        iteration: j + 1,
        request: k + 1,
        visit,
        method: req.method,
        status: statusCode(result?.status),
        durationMs: Math.max(
          0,
          Math.round(
            Number.isFinite(result?.time)
              ? result.time
              : performance.now() - start,
          ),
        ),
        outcome,
        failedTests: outcome === "FAIL" ? count(result.failedTests) || 1 : 0,
      });
      if (cancelled || (stopOnFailure && !result.pass)) return "Stopped";
      if (result.next === null) k = requests.length - 1;
      else if (result.next !== undefined) {
        const byId = requests.findIndex((item) => item.id === result.next);
        const names = requests.filter((item) => item.name === result.next);
        const destination =
          byId >= 0
            ? byId
            : names.length === 1
              ? requests.indexOf(names[0])
              : -1;
        if (destination < 0)
          throw Error(
            "Use a selected request ID or a unique selected request name.",
          );
        if (destination <= k && !allowRepeats)
          throw Error(
            "Choose a later request or allow repeat visits for this run.",
          );
        k = destination - 1;
      }
      // Keep skipped steps out of the denominator and count repeated steps.
      const remaining = requests.length * (rows.length - j) - k - 1;
      onProgress?.(Math.min(MAX_CALLS, calls + remaining));
    }
  }
  return "Complete";
}
