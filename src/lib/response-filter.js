// Read-only JSONPath. Expressions are parsed into selectors and comparisons,
// never evaluated as script. Traversal and result limits apply to every stage.
const quoted = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/;
function unquote(text) {
  if (text.startsWith('"')) return JSON.parse(text);
  return JSON.parse(
    '"' +
      text
        .slice(1, -1)
        .replace(/\\.|"/g, (c) => (c === "\\'" ? "'" : c === '"' ? '\\"' : c)) +
      '"',
  );
}
function read(item, key) {
  if (Array.isArray(item))
    return typeof key === "number" ? item.at(key) : undefined;
  if (
    item &&
    typeof item === "object" &&
    typeof key === "string" &&
    Object.hasOwn(item, key)
  )
    return item[key];
}
function parse(path) {
  if (!path.startsWith("$") || path.length > 512)
    throw Error("Start with $ and enter up to 512 characters.");
  let rest = path.slice(1);
  function take(pattern) {
    const token = pattern.exec(rest.trimStart())?.[0];
    if (token) rest = rest.trimStart().slice(token.length);
    return token;
  }
  function required(pattern, expected) {
    const value = take(pattern);
    if (!value)
      throw Error(
        "Expected " +
          expected +
          " near " +
          (rest.slice(0, 24) || "the end of the filter") +
          ".",
      );
    return value;
  }
  function bracketKey() {
    const key = take(quoted);
    return key
      ? unquote(key)
      : Number(required(/^-?\d+/, "an index or quoted field"));
  }
  function field() {
    return required(/^[a-zA-Z_][\w-]*/, "a field name");
  }
  function operand() {
    const start = take(/^[@$]/);
    if (!start) {
      const text = take(quoted);
      const literal = text
        ? unquote(text)
        : JSON.parse(
            required(
              /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/,
              "a value or field",
            ),
          );
      return () => literal;
    }
    const keys = [];
    while (true) {
      if (take(/^\./)) keys.push(field());
      else if (take(/^\[/)) {
        keys.push(bracketKey());
        required(/^\]/, "]");
      } else break;
    }
    return (item, root) => keys.reduce(read, start === "@" ? item : root);
  }
  function atom() {
    if (take(/^!/)) {
      const test = atom();
      return (item, root) => !test(item, root);
    }
    if (take(/^\(/)) {
      const test = predicate();
      required(/^\)/, ")");
      return test;
    }
    const left = operand();
    const op = take(/^(?:==|!=|<=|>=|<|>)/);
    if (!op) return (item, root) => left(item, root) !== undefined;
    const right = operand();
    return (item, root) => {
      const a = left(item, root),
        b = right(item, root);
      if (a === undefined || b === undefined) return false;
      if (op === "==") return a === b;
      if (op === "!=") return a !== b;
      if (typeof a !== typeof b || !["string", "number"].includes(typeof a))
        return false;
      if (op === "<") return a < b;
      if (op === "<=") return a <= b;
      if (op === ">") return a > b;
      return a >= b;
    };
  }
  function predicate() {
    const alternatives = [];
    do {
      const tests = [atom()];
      while (take(/^&&/)) tests.push(atom());
      alternatives.push(tests);
    } while (take(/^\|\|/));
    return (item, root) =>
      alternatives.some((group) => group.every((fn) => fn(item, root)));
  }
  const steps = [];
  while (rest.trim()) {
    const recursive = !!take(/^\.\./);
    const step = { recursive };
    if (take(/^\[/)) {
      if (take(/^\?/)) step.test = predicate();
      else if (!take(/^\*/)) {
        step.keys = [bracketKey()];
        while (take(/^,/)) step.keys.push(bracketKey());
      }
      required(/^\]/, "]");
    } else {
      if (!recursive) required(/^\./, ". or [");
      if (!take(/^\*/)) step.keys = [field()];
    }
    steps.push(step);
  }
  return steps;
}
export function selectJson(raw, expression) {
  const steps = parse(expression.trim());
  const root = JSON.parse(raw);
  let matches = [root],
    remaining = 150000;
  function visit() {
    if (--remaining < 0) throw Error("Too many nodes. Narrow the filter.");
  }
  for (const { recursive, keys, test } of steps) {
    const next = [];
    function add(value) {
      if (value === undefined) return;
      if (next.length >= 10000)
        throw Error("Narrow the filter to 10,000 results.");
      next.push(value);
    }
    for (const match of matches) {
      const stack = [match];
      while (stack.length) {
        visit();
        const node = stack.pop();
        if (!node || typeof node !== "object") continue;
        if (keys) for (const key of keys) add(read(node, key));
        if (!recursive && keys) continue;
        const start = stack.length;
        for (const key in node) {
          if (!Object.hasOwn(node, key)) continue;
          visit();
          const value = node[key];
          if (!keys && (!test || test(value, root))) add(value);
          if (recursive && value && typeof value === "object")
            stack.push(value);
        }
        // Process descendants in document order without recursive JS calls.
        for (let i = start, j = stack.length - 1; i < j; i++, j--)
          [stack[i], stack[j]] = [stack[j], stack[i]];
      }
    }
    matches = next;
  }
  return matches;
}

export function suggestPaths(raw, path) {
  const token = path.match(/^(.*)\.([a-zA-Z_][\w-]*|)$/);
  if (!token || token[1].endsWith(".")) return [];
  try {
    const names = new Set();
    const items = selectJson(raw, token[1]).slice(0, 50);
    for (const row of items) {
      if (!row || typeof row !== "object") continue;
      const array = Array.isArray(row);
      const item = array ? row[0] : row;
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      for (const key of Object.keys(item)) {
        if (!key.toLowerCase().startsWith(token[2].toLowerCase())) continue;
        const suffix = /^[a-zA-Z_][\w-]*$/.test(key)
          ? "." + key
          : "[" + JSON.stringify(key) + "]";
        const candidate = token[1] + (array ? "[*]" : "") + suffix;
        if (candidate !== path && candidate.length <= 512) names.add(candidate);
        if (names.size === 8) return [...names];
      }
    }
    return [...names];
  } catch {
    return [];
  }
}

// Parse in an inert template and copy only data to plain XML nodes. Never
// create a browsing context or mount response elements into the page.
function inertHtml(raw) {
  const template = document.createElement("template");
  template.innerHTML = raw;
  const doc = document.implementation.createDocument(null, "html");
  const body = doc.createElement("body");
  doc.documentElement.append(body);
  let count = 0;
  function visit(node, parent, depth) {
    if (depth > 64 || ++count > 10000)
      throw Error("HTML is too complex to filter.");
    if (node.nodeType === 3) {
      parent.append(doc.createTextNode(node.data));
      return;
    }
    if (
      node.nodeType !== 1 ||
      !/^[a-zA-Z][\w.-]*$/.test(node.localName) ||
      /^(script|style|iframe|object|embed|template|svg|math)$/.test(
        node.localName,
      )
    )
      return;
    const element = doc.createElement(node.localName);
    for (const { name, value } of node.attributes) {
      if (
        /^[a-zA-Z_][\w.-]*$/.test(name) &&
        !/^(on|style$|srcdoc$)/i.test(name)
      )
        element.setAttribute(name, value);
    }
    parent.append(element);
    for (const child of node.childNodes) visit(child, element, depth + 1);
  }
  for (const node of template.content.childNodes) visit(node, body, 0);
  return doc;
}
export function selectXml(raw, expression, html = false) {
  if (html && raw.length > 300000) throw Error("Use HTML under 300 KB.");
  if ((!html && /<!doctype/i.test(raw)) || raw.length > 300000)
    throw Error("Use XML without a DOCTYPE under 300 KB.");
  if (expression.length > 256)
    throw Error("Keep the XPath under 256 characters.");
  const doc = html
    ? inertHtml(raw)
    : new DOMParser().parseFromString(raw, "application/xml");
  if (!html && doc.querySelector("parsererror"))
    throw Error("Response is not valid XML.");
  const found = doc.evaluate(expression, doc, null, XPathResult.ANY_TYPE, null);
  switch (found.resultType) {
    case XPathResult.NUMBER_TYPE:
      return [found.numberValue];
    case XPathResult.STRING_TYPE:
      return [found.stringValue];
    case XPathResult.BOOLEAN_TYPE:
      return [found.booleanValue];
  }
  const values = [];
  const serializer = new XMLSerializer();
  let size = 0;
  for (let node = found.iterateNext(); node; node = found.iterateNext()) {
    const text = node.nodeValue ?? serializer.serializeToString(node);
    size += text.length;
    if (size > 1000000 || values.length >= 1000)
      throw Error("Narrow the XPath filter.");
    values.push(text);
  }
  return values;
}
