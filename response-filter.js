// Read-only JSONPath selectors. Never evaluate the expression as JavaScript.
export function selectJson(raw, expression) {
  const path = expression.trim();
  if (!path.startsWith("$") || path.length > 512)
    throw Error("Start with $ and enter up to 512 characters.");
  const selector =
    /\.([a-zA-Z_][\w-]*|\*)|\[(-?\d+|\*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\]/y;
  let matches = [JSON.parse(raw)];
  for (let i = 1; i < path.length;) {
    selector.lastIndex = i;
    const token = selector.exec(path);
    if (!token)
      throw Error(
        "Use fields, indexes or wildcards, for example $.data[*].name",
      );
    i = selector.lastIndex;
    const name = token[1] ?? token[2];
    const next = [];
    for (const item of matches) {
      if (!item || typeof item !== "object") continue;
      if (name === "*") {
        for (const key in item) {
          if (Object.hasOwn(item, key)) next.push(item[key]);
          if (next.length > 10000)
            throw Error("Narrow the filter to 10,000 results.");
        }
      } else if (Array.isArray(item)) {
        if (!/^-?\d+$/.test(name)) continue;
        const index = Number(name);
        if (index >= -item.length && index < item.length)
          next.push(item.at(index));
      } else {
        if (!token[1] && /^-?\d+$/.test(name)) continue;
        const key =
          token[1] ??
          (name.startsWith('"')
            ? JSON.parse(name)
            : name.slice(1, -1).replace(/\\(['\\])/g, "$1"));
        if (Object.hasOwn(item, key)) next.push(item[key]);
      }
    }
    matches = next;
  }
  return matches;
}

export function selectXml(raw, expression) {
  if (/<!doctype/i.test(raw) || raw.length > 300000)
    throw Error("Use XML without a DOCTYPE under 300 KB.");
  if (expression.length > 256)
    throw Error("Keep the XPath under 256 characters.");
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  if (doc.querySelector("parsererror"))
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
