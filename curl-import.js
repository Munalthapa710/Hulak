import { make } from "./core.js";
import { composerMethod } from "./http-method.js";
import { protectedKey } from "./variables.js";

// Parse quoted literals only. This module never evaluates shell syntax or reads files.
function tokenize(source) {
  if (source.length > 200000)
    throw Error("Paste a command smaller than 200 KB.");
  const input = source.trim().replace(/\\\r?\n/g, "");
  const args = [];
  let token = "",
    quote = "",
    started = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (!quote && /\s/.test(c)) {
      if (started) args.push(token);
      token = "";
      started = false;
      continue;
    }
    started = true;
    if (quote === c) {
      quote = "";
      continue;
    }
    if (!quote && (c === "'" || c === '"')) {
      quote = c;
      continue;
    }
    if (quote !== "'" && c === "\\") {
      if (++i >= input.length)
        throw Error("Incomplete escape at the end of the command.");
      if (quote === '"' && !/["\\$\x60]/.test(input[i])) token += "\\";
      token += input[i];
      continue;
    }
    if (
      (!quote && /[|;&<>]/.test(c)) ||
      (quote !== "'" && (c === "\x60" || (c === "$" && input[i + 1] === "(")))
    )
      throw Error(
        "Paste a single literal cURL command. Quote URLs with & characters.",
      );
    token += c;
  }
  if (quote) throw Error("Close the quoted value.");
  if (started) args.push(token);
  if (!/^curl(?:\.exe)?$/i.test(args.shift() || ""))
    throw Error("Start with curl followed by an HTTP URL.");
  return args;
}

export function parseCurl(source, group) {
  const args = tokenize(source),
    warnings = new Set(),
    headers = new Map(),
    fields = [],
    data = [];
  let url = "",
    method = "",
    json = false,
    get = false;
  const omit = () =>
    warnings.add(
      "Credentials were removed. Re-enter them in Auth or use private variables.",
    );
  const secret = (key) =>
    protectedKey(key) ||
    /^(?:key|signature|sig|code|pwd|bearer|session(?:id)?|access[_-]?key|x-amz-signature)$/i.test(
      key,
    );
  const setURL = (s) => {
    if (url) throw Error("Import one URL at a time.");
    url = s;
  };
  const pairs = (params) =>
    Array.from(params).filter(([k]) => {
      if (!secret(k)) return true;
      omit();
      return false;
    });
  const field = (key, value, type = "text") => ({
    key,
    value,
    type,
    enabled: true,
  });
  for (let i = 0; i < args.length; i++) {
    const raw = args[i];
    if (!raw.startsWith("-")) {
      setURL(raw);
      continue;
    }
    const parts =
      raw.match(/^(--[\w-]+)=(.*)$/s) || raw.match(/^(-[XHdFub])(.*)$/s);
    const flag = parts?.[1] || raw;
    if (
      [
        "--globoff",
        "-g",
        "-s",
        "--silent",
        "--show-error",
        "-sS",
        "-S",
      ].includes(flag)
    )
      continue;
    if (
      [
        "-L",
        "--location",
        "--compressed",
        "-k",
        "--insecure",
        "--http1.1",
        "--http2",
        "-i",
        "--include",
      ].includes(flag)
    ) {
      warnings.add(
        "Transport and output flags were skipped. Browser network rules apply.",
      );
      continue;
    }
    if (flag === "-G" || flag === "--get") {
      get = true;
      continue;
    }
    if (flag === "-I" || flag === "--head") {
      method = "HEAD";
      continue;
    }
    const value =
      parts?.[2] !== undefined && raw !== flag ? parts[2] : args[++i];
    if (value === undefined) throw Error("An option is missing its value.");
    if (
      [
        "-u",
        "--user",
        "--oauth2-bearer",
        "-b",
        "--cookie",
        "--proxy-user",
      ].includes(flag)
    ) {
      omit();
      continue;
    }
    if (flag === "--url") {
      setURL(value);
      continue;
    }
    if (flag === "-X" || flag === "--request") {
      method = value.toUpperCase();
      continue;
    }
    if (flag === "-H" || flag === "--header") {
      const index = value.indexOf(":"),
        name = value.slice(0, index).trim(),
        key = name.toLowerCase();
      if (index < 1 || /[\r\n]/.test(value) || !/^[\w-]+$/.test(name))
        throw Error("Use one literal name and value per header.");
      if (secret(key)) {
        omit();
        continue;
      }
      if (
        /^(host|content-length|origin|referer|user-agent|connection|accept-encoding|sec-.*|proxy-.*)$/i.test(
          name,
        )
      ) {
        warnings.add("Browser-managed headers were skipped.");
        continue;
      }
      if (headers.has(key))
        warnings.add("Only the last value of repeated headers was kept.");
      headers.set(key, name + ": " + value.slice(index + 1).trim());
      continue;
    }
    if (flag === "-F" || flag === "--form" || flag === "--form-string") {
      const eq = value.indexOf("=");
      if (eq < 1) throw Error("Use name=value for each form field.");
      const name = value.slice(0, eq),
        v = value.slice(eq + 1);
      if (secret(name)) {
        omit();
        continue;
      }
      if (flag !== "--form-string" && /^[@<]/.test(v)) {
        warnings.add(
          "File paths were dropped. Select files in Body before sending.",
        );
        fields.push(field(name, "", "file"));
      } else fields.push(field(name, v));
      continue;
    }
    if (
      [
        "--json",
        "--data",
        "-d",
        "--data-raw",
        "--data-binary",
        "--data-urlencode",
        "--data-ascii",
      ].includes(flag)
    ) {
      if (flag !== "--data-raw" && value.startsWith("@"))
        throw Error("File input is unsupported. Paste the body directly.");
      json ||= flag === "--json";
      if (flag === "--data-urlencode") {
        const eq = value.indexOf("=");
        if (eq < 1) throw Error("Use name=value with --data-urlencode.");
        data.push(
          new URLSearchParams([
            [value.slice(0, eq), value.slice(eq + 1)],
          ]).toString(),
        );
      } else data.push(value);
      continue;
    }
    throw Error(
      "Unsupported cURL option. Keep the URL, method, headers and request body.",
    );
  }
  if (!/^(https?:\/\/|\{\{[-\w.]+\}\})/i.test(url) || /[\s\\]/.test(url))
    throw Error("Use an HTTP(S) URL or a {{baseurl}} variable.");
  if (url.includes("#")) {
    url = url.split("#")[0];
    warnings.add("Removed the URL fragment.");
  }
  url = url.replace(
    /^(https?:\/\/|\{\{[-\w.]+\}\}\/?)[^/?]*@/i,
    (_, prefix) => {
      omit();
      return prefix;
    },
  );
  if (fields.length && (data.length || get))
    throw Error("Choose one body format.");
  const split = url.indexOf("?");
  const params = new URLSearchParams(split < 0 ? "" : url.slice(split + 1));
  if (get)
    for (const [k, v] of new URLSearchParams(data.join("&")))
      params.append(k, v);
  const query = new URLSearchParams(pairs(params))
    .toString()
    .replaceAll("%7B", "{")
    .replaceAll("%7D", "}");
  url = (split < 0 ? url : url.slice(0, split)) + (query ? "?" + query : "");
  method ||= get ? "GET" : fields.length || data.length ? "POST" : "GET";
  if (!composerMethod(method))
    throw Error("Choose an HTTP method supported by Relay.");
  const request = make("Imported request", group, method, url);
  request.bodyMode = "none";
  if (
    ["GET", "HEAD"].includes(method) &&
    (fields.length || (data.length && !get))
  )
    warnings.add("The browser omits bodies for GET and HEAD.");
  else if (fields.length) {
    request.bodyMode = "formdata";
    request.body = JSON.stringify(fields);
    headers.delete("content-type");
  } else if (data.length && !get) {
    const body = data.join("&"),
      content = headers.get("content-type") || "";
    if (json || /[/+]json\b/i.test(content) || /^\s*[[{]/.test(body)) {
      let parsed;
      try {
        parsed = JSON.parse(body, (key, v) => {
          if (secret(key)) {
            omit();
            return undefined;
          }
          return v;
        });
      } catch {
        throw Error("Invalid JSON. Check the body before importing.");
      }
      request.bodyMode = "json";
      request.body = JSON.stringify(parsed, null, 2);
      if (json && !headers.has("accept"))
        headers.set("accept", "Accept: application/json");
    } else if (
      /urlencoded/i.test(content) ||
      (!content && body.includes("="))
    ) {
      request.bodyMode = "urlencoded";
      request.body = JSON.stringify(
        pairs(new URLSearchParams(body)).map(([k, v]) => field(k, v)),
      );
    } else {
      request.bodyMode = "text";
      request.body = body;
      warnings.add("Review the raw body for private values.");
    }
  }
  request.headers = [...headers.values()].join("\n");
  return { request, warnings: [...warnings] };
}
