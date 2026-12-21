// Keep the existing active-only text contract for scripts, snippets and auth.
export function headerText(rows) {
  return rows
    .filter((row) => row.enabled)
    .map(({ key, value }) => key + ": " + value)
    .join("\n");
}

export function headerRows(request) {
  const { headers, headerRows: saved } = request;
  const active = parseRows(headers);
  if (
    Array.isArray(saved) &&
    saved.every(
      (row) =>
        typeof row?.key === "string" &&
        typeof row.value === "string" &&
        typeof row.enabled === "boolean" &&
        typeof row.description === "string",
    ) &&
    headerText(saved) === headerText(active)
  )
    return saved;
  return active;
}

function parseRows(headers) {
  return headers
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const split = line.indexOf(":");
      return {
        key: split < 0 ? line : line.slice(0, split),
        value: split < 0 ? "" : line.slice(split + 1).replace(/^ /, ""),
        enabled: true,
        description: "",
      };
    });
}

export function editHeaders(rows) {
  return {
    headers: headerText(rows),
    headerRows: rows.some((row) => !row.enabled || row.description)
      ? rows
      : undefined,
  };
}

export function editHeaderText(request, headers) {
  const rows = headerRows(request);
  const active = rows.filter((row) => row.enabled);
  const disabled = rows.filter((row) => !row.enabled);
  const next = parseRows(headers).map((row, i) =>
    row.key === active[i]?.key
      ? { ...row, description: active[i].description }
      : row,
  );
  return { ...editHeaders([...next, ...disabled]), headers };
}

export function importHeaders(headers, sensitive) {
  const rows = [];
  for (const h of headers) {
    if (!h || typeof h.key !== "string" || sensitive(h.key)) continue;
    const value = String(h.value ?? "");
    if (/[:\r\n]/.test(h.key) || /[\r\n]/.test(value))
      throw Error("Invalid header in collection.");
    rows.push({
      key: h.key,
      value,
      enabled: !h.disabled,
      description: String(h.description?.content ?? h.description ?? ""),
    });
  }
  return editHeaders(rows);
}

export const timeouts = [5, 10, 30, 60, 120];
export function requestSettings(request, defaults) {
  const options = request.httpOptions;
  return {
    ...(options?.disableCookies === true && { disableCookies: true }),
    timeout: timeouts.includes(options?.timeout)
      ? options.timeout
      : defaults.timeout,
    redirect:
      typeof options?.redirect === "boolean"
        ? options.redirect
        : defaults.redirect,
  };
}
