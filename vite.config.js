import demo from "./api/demo.js";

// Keep the demo same-origin without starting any hosted integrations.
function localApi(server) {
  server.middlewares.use(async (req, res, next) => {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith("/api/")) return next();
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(data));
    };
    if (url.pathname !== "/api/demo")
      return res
        .status(404)
        .json({ error: "API unavailable in local preview." });
    req.query = Object.fromEntries(url.searchParams);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2 * 1024 * 1024)
          return res.status(413).json({ error: "Demo body exceeds 2 MB." });
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      const type = req.headers["content-type"]
        ?.split(";")[0]
        .trim()
        .toLowerCase();
      req.body = !body
        ? null
        : type === "application/json"
          ? JSON.parse(body)
          : type === "application/x-www-form-urlencoded"
            ? Object.fromEntries(new URLSearchParams(body))
            : body;
    } catch {
      return res.status(400).json({ error: "Invalid demo request body." });
    }
    demo(req, res);
  });
}

export default {
  plugins: [
    {
      name: "relay-local-api",
      enforce: "post",
      configureServer: localApi,
      configurePreviewServer: localApi,
    },
  ],
};
