# postman-clo

Relay | API workspace

## Architecture

Browser (React + Vite) → target HTTP API, directly, with cookies omitted. No public forwarding endpoint. Browser CORS, mixed content and private-network restrictions apply. A same-origin sample API supports testing without third-party traffic.

Browser → Vercel Function → private Vercel Blob. Passwords use salted scrypt. The server stores hashes of opaque, revocable, seven-day session tokens. Personal requests stay in browser storage per email. Sign out on shared computers and avoid persisting sensitive values. Existing legacy bearer URLs retain their previous permissions. Create an account workspace for membership controls.

Register, then select Share → Create team workspace. Owners invite viewers or editors by email. The recipient opens the single-use link within 48 hours, signs in with the invited address and accepts. Membership appears in the account menu. Addresses on self-registration are unverified. The invite token proves access to the invitation. Never forward invitation links.

Save publishes an invalidation over server-sent events. Optional Upstash REST pub/sub relays events across instances using KV_REST_API_URL and KV_REST_API_TOKEN. The fallback checks Blob metadata approximately every two seconds per stream. Concurrent edits keep the unsaved draft and reject stale writes. Streams reconnect automatically.

## Operations

Configure private BLOB_READ_WRITE_TOKEN and server-only BREVO_SMTP_LOGIN, BREVO_SMTP_KEY and BREVO_FROM. Use a Brevo verified sender. Update the public invitation origin in lib/invite.js if changing domains. Keep production credentials out of pull requests. For local development use vercel dev with private development storage. Never use production credentials in CI.

GitHub Actions runs npm ci, npm run verify and the two-browser test on main pushes and pull requests. Vercel Git integration builds main for production, independently repeating the unit and integration tests before the Vite build. A failed Vercel build leaves the prior production deployment live. Run node --experimental-test-module-mocks browser.test.mjs after building with Chrome installed. The tests use in-memory storage and a mock mail transport.

## Research and scope

- [Workspace model](https://learning.postman.com/docs/collaborating-in-postman/using-workspaces/overview) inspired shared collections and discussions.
- [Agent choices](https://learning.postman.com/docs/getting-started/basics/about-postman-agent/) explain why a signed local agent is a future step for APIs without CORS.
- [Request data](https://learning.postman.com/docs/sending-requests/create-requests/parameters/) informs query, headers and body editors.
- [Export](https://learning.postman.com/docs/getting-started/importing-and-exporting/exporting-data) uses Collection v2.1. Relay supports a subset with raw URLs, headers and raw bodies. Nested folders flatten on import. Scripts, inherited auth and file references are excluded.
- [Runner](https://learning.postman.com/docs/tests-and-scripts/run-tests/run-tests-manually/) and [mocks](https://learning.postman.com/docs/design-apis/mock-apis/mocks/run-a-mock) are future work alongside monitoring, OAuth flows, OpenAPI and generated documentation. Never execute imported scripts.
- [Storage](https://vercel.com/docs/vercel-blob/using-blob-sdk) requires a connected private store with BLOB_READ_WRITE_TOKEN.

Run npm ci, npm test and npm run build. Use vercel dev for functions. Production uses Vite static output plus Node functions.



