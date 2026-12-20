export async function isolatedApi(req, res) {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/api/isolated") {
    res.writeHead(404).end();
    return;
  }
  let text = "";
  for await (const chunk of req) text += chunk;
  const json = req.headers["content-type"]?.startsWith("application/json");
  try {
    const body = !text
      ? null
      : json
        ? JSON.parse(text)
        : Object.fromEntries(new URLSearchParams(text));
    const payload = {
      header: req.headers["x-relay-check"],
      color: url.searchParams.get("color"),
      tags: url.searchParams.getAll("tag"),
      body,
    };
    res.writeHead(req.method === "POST" ? 201 : 200, {
      "Content-Type": "application/json",
    });
    res.end(JSON.stringify(payload));
  } catch {
    res.writeHead(400).end();
  }
}
