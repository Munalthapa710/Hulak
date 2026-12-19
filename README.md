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

## Using Relay

1. Open Variables → Global → Add variable. Enter baseurl and https://relay-api-lab-7c26.vercel.app, then save. Send a GET request to {{baseurl}}/api/demo.
2. Choose Collection to override baseurl for just that collection. Environment has highest priority. A local entry overrides the team entry in the same scope. Disabled values fall through. Reference nested variables in URLs, query values, header values, authorization and body fields.
3. Choose Browser for device-only storage, Session for temporary secrets and Team for deliberate sharing in a team workspace. A session ends on reload. Never paste secrets in saved literal request fields. Only trusted members should edit shared requests. Review the destination before sending. Never share a secret through Team.
4. After a request use Save response as variable. Enter firstId and data[0].id, then try {{baseurl}}/api/demo?id={{firstId}}. This value stays in the active environment for the session.
5. Use Run collection to select requests and iterations. Read-only methods are selected by default. Tests support HTTP status, latency, JSON paths, headers and body matching. Request settings can replay session-only examples locally. This does not start a network mock server.

Use Ctrl/Cmd + Enter to send, Ctrl/Cmd + S to save and Ctrl/Cmd + D to duplicate a request. The cURL button generates a Bash template. Review literal URLs and bodies before sharing. Imported cURL is parsed as text. Relay never invokes a shell or imported scripts.

## Research and scope

- [Variable scopes](https://learning.postman.com/docs/use/send-requests/variables/variables/) and [dynamic variables](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/write-scripts/variables-list). Relay supports {{$guid}}, {{$randomUUID}}, {{$isoTimestamp}}, {{$timestamp}} and {{$randomInt}}.
- [Request data](https://learning.postman.com/docs/use/send-requests/create-requests/parameters/) and [authorization](https://learning.postman.com/docs/use/send-requests/authorization/authorization-types/). Files and authorization settings remain in memory. Browser CORS restrictions apply.
- [Postman v2.1](https://learning.postman.com/docs/getting-started/importing-and-exporting/exporting-data) subset and [OpenAPI 3 JSON](https://spec.openapis.org/oas/v3.1.1.html) import. Remote references and YAML are unsupported. Postman nested folders flatten to groups. Root collection variables import locally except recognized secrets. Export excludes variable values, file contents, auth settings and custom assertions.
- [Collection runs](https://learning.postman.com/docs/tests-and-scripts/run-tests/run-tests-manually/), [response checks](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-examples) and [examples](https://learning.postman.com/docs/use/send-requests/response-data/examples) informed the runner and response tools.

## Advanced tools

Select Tools in the header. Session-only features reset on reload. The app never starts a local process for you.

- **Desktop Agent** runs on Node.js 24+. Download relay-agent.mjs, run `node relay-agent.mjs http://localhost:5000` and paste its one-time-session pairing code into Tools → Desktop Agent. Supply additional exact API origins as further arguments. The listener binds to 127.0.0.1:47831, permits the Relay production site and the local test origin, skips cookies and redirects and limits payloads to 2 MB. Only allow origins you trust. Stop the process with Ctrl+C.
- **WebSocket** connects directly from the browser. WSS and loopback WS are supported. Browsers may send existing target cookies. Custom handshake headers are unavailable.
- **OAuth 2.0** uses Authorization Code with S256 PKCE. Register a public client with https://relay-api-lab-7c26.vercel.app/oauth-callback.html as the exact redirect URI. The provider must allow token endpoint CORS. Tokens are applied in memory to the selected request. No client secret or refresh-token storage.
- **Scripts** accepts pre-request and post-response JavaScript with a small pm API. Click Enable once after reviewing the source. Approval expires after five minutes or the next execution. Unapproved scripts are skipped. An opaque iframe and worker restrict network access and terminate long runs after 1.5 seconds. Scripts see active variables and can change outgoing data. Only run trusted code. Save stores script source with the request, so never embed secrets.
- **Flows** chains up to 50 steps. Enter a JSON path such as data[0].id and a name such as userId. A later step can use {{userId}}. Failed checks stop the sequence. Steps persist locally, extracted values last one run.
- **Hosted mocks** require login for publication. A mock serves a specified method, HTTP status, artificial delay and JSON at a public, random URL. Use synthetic content only. Revoke the link or let access expire after seven days. Expiration disables access and does not guarantee deletion from storage.
- **API monitor** tracks browser GETs, pass rate and p95 time, without cookies or redirects. The last 120 samples stay in memory. The browser must remain open. For unattended monitoring run `node relay-monitor.mjs https://example.com/health 60 200 3000` on a machine that stays online. Append --once for CI. The script returns exit code 1 after a failed single probe. There is no hosted scheduler or alert delivery.
- **AI Assistant** offers offline intent classification and response-based test suggestions, an optional installed browser LanguageModel and opt-in cloud inference. Cloud AI requires a signed-in user, Vercel AI Gateway verification and the zero-priced model. The server checks pricing before inference. It forwards the question plus method, status, timing and format, never the raw response. Limit 12 attempts per UTC day per account. Do not put secrets in prompts.

## Verification

Run npm run verify followed by node --experimental-test-module-mocks browser.test.mjs. Tests use local fake storage, SMTP and AI responses. OAuth and WebSocket require a compatible provider or endpoint for real use.
