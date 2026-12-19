export default function demo(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const users = [
    {
      id: 1,
      name: "Maya Sharma",
      email: "maya@example.com",
      role: "admin",
      active: true,
    },
    {
      id: 2,
      name: "Alex Morgan",
      email: "alex@example.com",
      role: "editor",
      active: true,
    },
    {
      id: 3,
      name: "Sam Lee",
      email: "sam@example.com",
      role: "viewer",
      active: false,
    },
  ];
  const { resource, id, limit } = req.query;
  res
    .status(req.method === "POST" ? 201 : 200)
    .json(
      req.method !== "GET"
        ? { method: req.method, received: req.body ?? null }
        : resource === "projects"
          ? { projects: ["Atlas", "Horizon"] }
          : id
            ? (users.find((u) => u.id === Number(id)) ?? {})
            : { data: users.slice(0, Number(limit) || 3), total: 3 },
    );
}
