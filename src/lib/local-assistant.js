// A small on-device nearest-example intent classifier. It selects a response
// analysis routine and never executes generated code or sends the payload.
const examples = {
  checks: [
    "suggest tests for API response",
    "generate test checks assertions",
    "json schema field paths",
    "validate body and status",
    "परीक्षण जाँच टेस्ट बनाऊ",
  ],
  auth: [
    "401 unauthorized 403 forbidden login authorization",
    "token credentials bearer refresh authentication",
    "oauth basic auth api key",
    "लगइन टोकन",
  ],
  network: [
    "cors browser fetch blocked failed",
    "network dns connection localhost",
    "agent proxy server reachability",
    "नेटवर्क चलेन",
  ],
  latency: [
    "slow performance latency response time",
    "timeout delay monitor speed SLA",
    "ढिलो समय",
  ],
  status: [
    "explain HTTP status response code",
    "troubleshoot error failed",
    "diagnose issue retry",
    "त्रुटि समस्या किन",
  ],
};
const terms = (s) =>
  new Set(s.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) || []);
export function intent(text) {
  const query = terms(text);
  let best = "checks",
    score = 0;
  for (const [topic, phrases] of Object.entries(examples))
    for (const phrase of phrases) {
      const set = terms(phrase);
      let overlap = 0;
      for (const word of set) if (query.has(word)) overlap++;
      const value = overlap / Math.sqrt(set.size * Math.max(1, query.size));
      if (value > score) {
        score = value;
        best = topic;
      }
    }
  return best;
}
export function suggestions(result) {
  if (!result?.status || result.error) return [];
  const rules = [
    {
      kind: "time",
      path: "",
      value: String(Math.max(500, Math.ceil((result.time * 2) / 100) * 100)),
    },
  ];
  try {
    const json = JSON.parse(result.raw);
    if (/content-type:\s*[^\n]*json/i.test(result.headers))
      rules.push({ kind: "header", path: "content-type", value: "json" });
    function visit(v, path, depth) {
      if (!v || typeof v !== "object" || depth > 3 || rules.length >= 6) return;
      for (const key of Object.keys(v).slice(0, 5)) {
        if (rules.length >= 6) break;
        if (!/^[a-zA-Z_][a-zA-Z0-9_-]{0,55}$/.test(key) && !Array.isArray(v))
          continue;
        const next = Array.isArray(v)
          ? path + "[" + key + "]"
          : (path ? path + "." : "") + key;
        rules.push({ kind: "exists", path: next, value: "" });
        visit(v[key], next, depth + 1);
        if (Array.isArray(v)) break;
      }
    }
    visit(json, "", 0);
  } catch {}
  return rules;
}
export function explain(prompt, meta, rules) {
  const topic = intent(prompt);
  if (topic === "auth" || [401, 403].includes(meta.status))
    return "Check Auth and its collection inheritance. For 401, confirm token expiry and audience. For 403, verify the account has the required scope. Keep credentials in session storage.";
  if (topic === "network" || meta.format === "error")
    return "Inspect the URL and missing variables first. Check TLS, DNS and the server CORS policy. For local APIs, use the Desktop Agent with just the approved origin.";
  if (topic === "latency")
    return (
      "One timing is not a baseline. Use API monitor on a safe GET health endpoint and compare p95 across at least twenty checks. Current sample: " +
      meta.time +
      " ms."
    );
  if (!meta.status)
    return "Send a request first to get checks tailored to its response.";
  if (meta.status === 429)
    return "Check Retry-After and slow the request rate. Avoid automatically retrying writes.";
  if (meta.status >= 500)
    return (
      "The server returned " +
      meta.status +
      ". Correlate the request time with server logs. Check dependencies and retry only safe operations."
    );
  if (meta.status >= 400)
    return (
      "HTTP " +
      meta.status +
      ". Check the route, method, query encoding and request Content-Type against the API contract."
    );
  return (
    "The " +
    meta.method +
    " returned HTTP " +
    meta.status +
    " in " +
    meta.time +
    " ms. Review the " +
    rules.length +
    " suggested checks below. Keep only fields guaranteed by the API contract and adjust the latency threshold to your service target."
  );
}
