// Use bounded line comparisons for raw responses. Large results stay available
// in the normal response viewer without allocating a quadratic diff matrix.
export function responseDiff(before, after) {
  if (before === after) return { rows: [], added: 0, removed: 0 };
  if (before.length + after.length > 300000)
    throw Error("Compare up to 300,000 characters. Try comparing headers.");
  const a = before ? before.split("\n") : [],
    b = after ? after.split("\n") : [];
  let prefix = 0,
    tail = 0;
  while (prefix < Math.min(a.length, b.length) && a[prefix] === b[prefix])
    prefix++;
  while (
    tail < Math.min(a.length, b.length) - prefix &&
    a.at(-1 - tail) === b.at(-1 - tail)
  )
    tail++;
  const m = a.length - prefix - tail,
    n = b.length - prefix - tail;
  if (m + n > 5000 || m * n > 1000000)
    throw Error("Too many changes to compare inline. Try comparing headers.");
  const table = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--) {
      table[i][j] =
        a[prefix + i] === b[prefix + j]
          ? 1 + table[i + 1][j + 1]
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  let i = 0,
    j = 0,
    added = 0,
    removed = 0;
  const rows = [];
  const same = (x, y) =>
    rows.push({ kind: "same", old: x + 1, current: y + 1, value: a[x] });
  for (let p = Math.max(0, prefix - 3); p < prefix; p++) same(p, p);
  while (i < m || j < n) {
    const x = i + prefix,
      y = j + prefix;
    if (i < m && j < n && a[x] === b[y]) {
      same(x, y);
      i++;
      j++;
    } else if (i < m && (j === n || table[i + 1][j] >= table[i][j + 1])) {
      rows.push({ kind: "removed", old: x + 1, value: a[x] });
      removed++;
      i++;
    } else {
      rows.push({ kind: "added", current: y + 1, value: b[y] });
      added++;
      j++;
    }
  }
  for (let t = 0; t < Math.min(3, tail); t++)
    same(a.length - tail + t, b.length - tail + t);
  return { rows, added, removed };
}

// Evaluate a sample line locally. This function has no cookie store, browser
// cookie access or networking.
export function inspectSample(line, address, now = Date.now()) {
  if (line.length > 4096 || /[\r\n]/.test(line))
    throw Error("Use one sample line up to 4 KB.");
  let url;
  try {
    url = new URL(address);
  } catch {
    throw Error("Enter a complete sample URL.");
  }
  if (!["https:", "http:"].includes(url.protocol))
    throw Error("Use HTTP or HTTPS.");
  const [pair, ...attrs] = line.replace(/^set-cookie:\s*/i, "").split(";");
  const ix = pair.indexOf("=");
  if (ix <= 0 || !/^[!#$%&'*+.^_\x60|~\w-]+$/.test(pair.slice(0, ix).trim()))
    throw Error("Enter a sample name=value pair.");
  const name = pair.slice(0, ix).trim();
  const fields = new Map(
    attrs.map((v) => {
      const [key, ...parts] = v.split("=");
      return [key.trim().toLowerCase(), parts.join("=").trim()];
    }),
  );
  const domain =
    fields.get("domain")?.toLowerCase().replace(/^\./, "") || url.hostname;
  const lastSlash = url.pathname.lastIndexOf("/");
  const defaultPath = lastSlash <= 0 ? "/" : url.pathname.slice(0, lastSlash);
  const suppliedPath = fields.get("path");
  const path = suppliedPath?.startsWith("/") ? suppliedPath : defaultPath;
  const secure = fields.has("secure");
  const flags = [];
  if (domain !== url.hostname && !url.hostname.endsWith("." + domain))
    flags.push("The sample domain does not match this host.");
  if (
    !path.startsWith("/") ||
    (path !== url.pathname &&
      !url.pathname.startsWith(path.endsWith("/") ? path : path + "/"))
  )
    flags.push("The path does not match.");
  if (secure && url.protocol !== "https:") flags.push("Secure requires HTTPS.");
  if (fields.get("samesite")?.toLowerCase() === "none" && !secure)
    flags.push("SameSite=None requires Secure.");
  if (
    name.startsWith("__Host-") &&
    (fields.has("domain") || fields.get("path") !== "/")
  )
    flags.push("__Host- requires Path=/ and no Domain.");
  if (/^__(Host|Secure)-/.test(name) && !secure)
    flags.push("This prefix requires Secure.");
  const age = fields.get("max-age");
  let expires = fields.has("expires")
    ? Date.parse(fields.get("expires"))
    : null;
  if (age !== undefined && /^-?\d+$/.test(age))
    expires = now + Number(age) * 1000;
  if (expires !== null && !Number.isFinite(new Date(expires).getTime()))
    throw Error("Check the expiration date.");
  if (expires !== null && expires <= now) flags.push("The sample has expired.");
  return {
    name,
    domain,
    path,
    secure,
    httpOnly: fields.has("httponly"),
    sameSite: fields.get("samesite") || "Unspecified",
    expires,
    flags,
  };
}
