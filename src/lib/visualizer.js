// Static Handlebars-style templates only. This code runs in the script worker.
// The client independently recreates only safe formatting nodes.
export function renderTemplate(template, data = {}) {
  if (typeof template !== "string" || template.length > 30000)
    throw Error("Use a visualization template under 30,000 characters.");
  const root = [];
  const stack = [];
  let target = root,
    offset = 0;
  for (const match of template.matchAll(/{{{?([^{}]+)}}}?/g)) {
    target.push(template.slice(offset, match.index));
    offset = match.index + match[0].length;
    const text = match[1].trim();
    if (text.startsWith("!")) continue;
    if (text.startsWith("#")) {
      const block = /^#(each|with|if|unless)\s+(\S+)$/.exec(text);
      if (!block || stack.length >= 20)
        throw Error("Unsupported or deeply nested visualization block.");
      const node = { type: block[1], path: block[2], body: [], fallback: [] };
      target.push(node);
      stack.push({ node, parent: target });
      target = node.body;
    } else if (text === "else") {
      if (!stack.length) throw Error("Unexpected else in visualization.");
      target = stack.at(-1).node.fallback;
    } else if (text.startsWith("/")) {
      const entry = stack.pop();
      if (!entry || entry.node.type !== text.slice(1))
        throw Error("Mismatched visualization block.");
      target = entry.parent;
    } else {
      if (/\s/.test(text))
        throw Error("Visualization helpers are not supported.");
      target.push({ path: text });
    }
  }
  if (stack.length) throw Error("Unclosed visualization block.");
  target.push(template.slice(offset));
  function lookup(path, scope) {
    while (path.startsWith("../")) {
      scope = scope.parent ?? scope;
      path = path.slice(3);
    }
    if (path === "." || path === "this") return scope.value;
    const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".");
    let value = scope.value;
    if (parts[0] === "@root") {
      value = data;
      parts.shift();
    } else if (parts[0] === "this") parts.shift();
    else if (parts[0].startsWith("@")) value = scope.meta?.[parts.shift()];
    for (const key of parts) {
      if (value == null || !Object.hasOwn(value, key)) return;
      value = value[key];
    }
    return value;
  }
  let html = "",
    budget = 50000;
  function render(nodes, scope) {
    for (const node of nodes) {
      if (--budget < 0) throw Error("Visualization is too complex.");
      if (typeof node === "string") html += node;
      else {
        const value = lookup(node.path, scope);
        const truthy = !!value && (!Array.isArray(value) || value.length > 0);
        if (node.type === "each") {
          const keys =
            value && typeof value === "object" ? Object.keys(value) : [];
          if (!keys.length) render(node.fallback, scope);
          for (const [index, key] of keys.entries()) {
            render(node.body, {
              value: value[key],
              parent: scope,
              meta: {
                "@key": key,
                "@index": index,
                "@first": index === 0,
                "@last": index === keys.length - 1,
              },
            });
          }
        } else if (node.type === "with") {
          if (truthy) render(node.body, { value, parent: scope });
          else render(node.fallback, scope);
        } else if (node.type)
          render(
            truthy === (node.type === "if") ? node.body : node.fallback,
            scope,
          );
        else
          html += String(value ?? "").replace(
            /[&<>"']/g,
            (c) =>
              ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
              })[c],
          );
      }
      if (html.length > 200000)
        throw Error("Visualization exceeds 200,000 characters.");
    }
  }
  render(root, { value: data });
  return html;
}
