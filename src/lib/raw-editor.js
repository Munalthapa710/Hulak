// Return offsets in the textarea's original UTF-16 coordinates. A literal search
// avoids interpreting metacharacters or folding the whole string to lowercase.
export function bodyMatches(text, needle, matchCase) {
  if (!needle) return [];
  const literal = needle.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  const pattern = new RegExp(literal, matchCase ? "gu" : "giu");
  return Array.from(text.matchAll(pattern), (m) => m.index);
}

export function replaceBodyMatches(text, positions, width, replacement) {
  const growth = (replacement.length - width) * positions.length;
  if (growth > 0 && text.length + growth > 2_000_000)
    throw Error("Replacement exceeds 2 million characters.");
  let result = "",
    cursor = 0;
  for (const start of positions) {
    result += text.slice(cursor, start) + replacement;
    cursor = start + width;
  }
  return result + text.slice(cursor);
}

function lineStart(text, at) {
  return at ? text.lastIndexOf("\n", at - 1) + 1 : 0;
}

// Edits describe only the changed range, so the editor preserves the native
// selection and can treat a multi-line change as one undo step.
export function indentBody(text, start, end, indent, outdent = false) {
  if (start === end && !outdent)
    return {
      from: start,
      to: end,
      insert: indent,
      anchor: start + indent.length,
      focus: start + indent.length,
    };
  const from = lineStart(text, start);
  const remove =
    indent === "\t"
      ? /^\t|^ {1,2}/
      : new RegExp("^\\t|^ {1," + indent.length + "}");
  if (start === end) {
    // Outdent even when the caret is before the first non-space character.
    const count = text.slice(from, from + 4).match(remove)?.[0].length || 0;
    const caret = Math.max(from, start - count);
    return { from, to: from + count, insert: "", anchor: caret, focus: caret };
  }
  const to = text[end - 1] === "\n" ? end - 1 : end;
  const lines = text.slice(from, to).split("\n");
  let firstDelta = 0;
  const insert = lines
    .map((line, i) => {
      const next = outdent ? line.replace(remove, "") : indent + line;
      if (i === 0) firstDelta = next.length - line.length;
      return next;
    })
    .join("\n");
  return {
    from,
    to,
    insert,
    anchor: Math.max(from, start + firstDelta),
    focus: end + insert.length - (to - from),
  };
}

export function breakBodyLine(text, start, end, indent, structured) {
  const prefix = text.slice(lineStart(text, start), start);
  const base = prefix.match(/^[ \t]*/)[0];
  const open = structured && /[\[{]\s*$/.test(prefix);
  const line = "\n" + base + (open ? indent : "");
  const split = open && /[\]}]/.test(text[end] || "");
  const insert = line + (split ? "\n" + base : "");
  return {
    from: start,
    to: end,
    insert,
    anchor: start + line.length,
    focus: start + line.length,
  };
}
