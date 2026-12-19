# postman-clo

Relay | API workspace

## Architecture

Browser (React + Vite) → target HTTP API, directly, with cookies omitted. No public forwarding endpoint. Browser CORS, mixed content and private-network restrictions apply. A same-origin sample API supports testing without third-party traffic.

Browser → Vercel Function → private Vercel Blob. Personal work stays in localStorage. Sharing creates a snapshot with a random edit capability and a derived read capability. The URL fragment stays out of HTTP referrers. Bearer links grant access to anyone holding them. Share only with trusted teammates. No individual accounts, link revocation or per-user audit yet. Use synthetic data. Never put secrets in saved URL, body, comments or headers. Dedicated authentication values and environment values stay in browser memory. Inspect a shared request before sending it, including variable destinations.

Clients poll when visible, compare versions and keep unsaved edits on conflict. Whole-workspace conditional writes suit small teams. Polling consumes function and storage quotas. For larger teams use authenticated membership, per-request revisions and database change subscriptions.

## Research and scope

- [Workspace model](https://learning.postman.com/docs/collaborating-in-postman/using-workspaces/overview) inspired shared collections and discussions.
- [Agent choices](https://learning.postman.com/docs/getting-started/basics/about-postman-agent/) explain why a signed local agent is a future step for APIs without CORS.
- [Request data](https://learning.postman.com/docs/sending-requests/create-requests/parameters/) informs query, headers and body editors.
- [Export](https://learning.postman.com/docs/getting-started/importing-and-exporting/exporting-data) uses Collection v2.1. Relay supports a subset with raw URLs, headers and raw bodies. Nested folders flatten on import. Scripts, inherited auth and file references are excluded.
- [Runner](https://learning.postman.com/docs/tests-and-scripts/run-tests/run-tests-manually/) and [mocks](https://learning.postman.com/docs/design-apis/mock-apis/mocks/run-a-mock) are future work alongside monitoring, OAuth flows, OpenAPI and generated documentation. Never execute imported scripts.
- [Storage](https://vercel.com/docs/vercel-blob/using-blob-sdk) requires a connected private store with BLOB_READ_WRITE_TOKEN.

Run npm ci, npm test and npm run build. Use vercel dev for functions. Production uses Vite static output plus Node functions.


