export const kinds = {
  time: "Time ≤ ms",
  contains: "Body contains",
  equals: "Body equals",
  json: "JSON equals",
  exists: "JSON exists",
  header: "Header contains",
  headerEquals: "Header equals",
  present: "Header exists",
};

// A deliberately small, non-executable subset of JSONPath.
export function jsonValue(raw, path) {
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw Error("Response is not valid JSON");
  }
  const field = path.trim();
  if (field === "$") return obj;
  const key = field.replace(/^\$(?=\.|\[)/, "").replace(/^\./, "");
  if (!/^(?:[\w-]+|\[\d+\])(?:\.[\w-]+|\[\d+\])*$/.test(key))
    throw Error("Use a path like data[0].id");
  for (const part of key.match(/[\w-]+/g)) {
    if (obj === null || typeof obj !== "object" || !Object.hasOwn(obj, part))
      throw Error("JSON path not found");
    obj = obj[part];
  }
  return obj;
}

export function captureValue(raw, path) {
  const value = path.trim() ? jsonValue(raw, path) : raw;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text.length > 8192) throw Error("Choose a value under 8,193 characters");
  return text;
}

function evaluate(rule, { raw, headers, time }) {
  const { kind, path = "", value = "" } = rule;
  if (
    typeof path !== "string" ||
    typeof value !== "string" ||
    !Object.hasOwn(kinds, kind)
  )
    throw Error("Invalid rule");
  if (!["present", "exists"].includes(kind) && !value.length)
    throw Error("Enter a comparison value");
  switch (kind) {
    case "time":
      if (!/^\d+$/.test(value)) throw Error("Enter a millisecond limit");
      return time <= Number(value);
    case "contains":
      return raw.includes(value);
    case "equals":
      return raw === value;
    case "exists":
      jsonValue(raw, path);
      return true;
    case "json": {
      const actual = jsonValue(raw, path);
      return (
        (typeof actual === "string" ? actual : JSON.stringify(actual)) === value
      );
    }
    case "header":
    case "headerEquals":
    case "present": {
      if (!/^[\w-]+$/.test(path)) throw Error("Enter a header name");
      const actual = headers.get(path);
      if (actual === null) throw Error("Header missing");
      return (
        kind === "present" ||
        (kind === "header" ? actual.includes(value) : actual === value)
      );
    }
  }
}

export function runAssertions(r, response) {
  const expected = String(r.expected || "").trim();
  const status = response.status;
  const ok = expected
    ? /^[1-5]\d\d$/.test(expected) && Number(expected) === status
    : status >= 200 && status < 300;
  const results = [
    {
      pass: ok,
      label: "HTTP " + status + " · expected " + (expected || "2xx"),
    },
  ];
  const rules = r.assertions ?? [];
  if (!Array.isArray(rules) || rules.length > 32)
    return {
      pass: false,
      summary: "FAIL · Invalid rules or more than 32 checks",
    };
  for (const rule of rules) {
    const label =
      rule && typeof rule.kind === "string" && Object.hasOwn(kinds, rule.kind)
        ? kinds[rule.kind]
        : "Invalid rule";
    try {
      results.push({ pass: evaluate(rule, response), label });
    } catch (error) {
      results.push({
        pass: false,
        label: label + " · " + (rule ? error.message : "Missing rule"),
      });
    }
  }
  return {
    pass: results.every((item) => item.pass),
    summary: results
      .map(
        (item, index) =>
          (item.pass ? "PASS" : "FAIL") +
          "  " +
          (index + 1) +
          ". " +
          item.label,
      )
      .join("\n"),
  };
}
