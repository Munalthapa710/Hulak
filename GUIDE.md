# Hulak user guide

[Back to the overview](README.md) · [Authentication](AUTHORIZATION.md) · [Contributing](CONTRIBUTING.md)

Some tools, file formats and configuration keys use Hulak's earlier name, Relay.

## Desktop application

**If Windows SmartScreen or macOS blocks the installer**, leave the protection enabled. Open [Hulak](https://hulak.munalthapa710.com.np/) in Chrome or Edge and choose **Install web app** in the header. If the browser prompt is unavailable, follow the instructions shown. In Safari on macOS Sonoma or later, choose **File → Add to Dock**. This opens the website in its own window and requires internet access. It does not install the Electron package.

Click the download icon in the website header. Windows gets an `.exe`, macOS gets a universal `.dmg` for Intel and Apple silicon, and x86-64 Linux gets an `.AppImage`. On mobile or unrecognized platforms, choose a file from the [desktop release](https://github.com/Munalthapa710/hulak-downloads/releases/tag/v1.0.0). Debian and Ubuntu users can also choose the `.deb` there.

On Linux x86-64, download one package and open a terminal in the download folder. For the [AppImage](https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/Hulak-1.0.0.AppImage), run `chmod +x Hulak-1.0.0.AppImage` and then `./Hulak-1.0.0.AppImage`. For the [Debian/Ubuntu package](https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/relay-api-workspace_1.0.0_amd64.deb), run `sudo apt install ./relay-api-workspace_1.0.0_amd64.deb`. On ARM Linux, use the web app.

On macOS, open the disk image and drag Hulak to Applications. The current release is unsigned and has not been notarized by Apple. Your operating system may warn you or block installation. Use the [web app](https://hulak.munalthapa710.com.np/) if installation is blocked.

Hulak has a desktop shell for Windows, macOS and Linux. It opens the hosted Hulak workspace in its own window, so it needs an internet connection and has a separate local workspace and login from your browser. Team workspaces remain available after signing in. Browser CORS restrictions still apply; use the existing Desktop Agent for its supported local-network and native transport features.

With Node.js 24 and dependencies installed, run `npm run desktop` to launch it. Run `npm run desktop:dist` on the target operating system to create installers in `release/`: Windows NSIS, macOS DMG and ZIP, or Linux AppImage and DEB. The **Desktop builds** GitHub Actions workflow can also build all three platforms and retain them as workflow artifacts. These builds are unsigned unless signing credentials are configured; macOS distribution additionally requires Apple notarization. No automatic update or offline workspace is included.

See the [workflow audit](WORKFLOWS.md) for the local parity review, regression coverage and remaining gaps.

## Everyday shortcuts

Open **Customize sidebar** from the three-dot menu in the desktop sidebar. **Local files** lists the attachments you selected for requests in this session. Right-click a request tab to pin it, close other tabs, or reopen a closed one. The HTTP method menu accepts custom verbs such as PROPFIND.

Choose **Export collection** from a collection's menu to run it independently in Newman. Review variables, scripts and request bodies before exporting. Use **Save as example** in the response bar to capture a result, then **Request actions → Request settings → Replay** to run the current checks without sending another request.

In the response pane, hover over timing or size for details. Use **Filter** for paths such as `$.data[*].name` or `//item/text()` on XML. **Preview** displays static formatting or images. For JSON, choose **Scripts → After response → More script actions → Insert visualizer**, review the script and send the request. Open **Visualize** for the rendered table.

Press Ctrl+K or Cmd+K to find a request or tool. Use the arrow keys and Enter to open a result, or Escape to close. On a phone, open the collections drawer and select Quick search. Search accepts several terms in any order, such as `GET users`. Opening a result never sends the request.

Star a request to put it first in quick search. Select the star beside Collections to show only favorites. Favorites are browser-local and scoped to your account and workspace. History filters the last 50 completed requests by method, name, URL, collection or status. Opening a history entry selects the current request. When a draft has changed or been deleted, use the copy icon beside the entry to restore the earlier template as a new unsent request. By default, history stays in this tab. Turn on **Keep history and examples on this device** in History to store eligible request templates, snapshots and examples in this browser. This storage is unencrypted. Avoid it on shared computers or for sensitive data. Clear history removes the list and snapshots. Turn the option off to remove stored examples as well.

Use the collection name above the URL to move, rename or copy a request. Collection and folder changes take effect immediately. An orange dot marks a request draft. **Save** (Ctrl+S or Cmd+S) writes only the current request. Close the last tab to clear the editor; open a request from Collections to resume editing. Unsaved edits remain in memory until reload. Choose an environment beside the request tabs. Check inherited authorization and variables when switching collections or environments.

Use the checkboxes in Headers to temporarily exclude rows. Bulk edit changes enabled headers. Open Request settings and check **Use request-specific settings** to save a timeout and redirect choice for one request. The Desktop Agent and Vault still block redirects.

Drag the divider between the editor and response, or focus it and use the arrow keys. Double-click or press Enter to reset. Expand the response for more room. Use Headers to filter and copy response header values. Binary responses show up to 512 bytes in hex. Send and Download saves up to 25 MB. Over 2 MB, the file bypasses preview, scripts and assertions. Vault downloads contain only the redacted text. Clear response leaves the saved request and its history intact.

After sending a JSON request, select Tree in the response panel. Open objects or arrays, filter keys at the current level and copy a value or its JSON Pointer, such as `/data/0/name`. The pointer uses RFC 6901 escaping. It differs from the dot-and-bracket syntax in assertions.

## Architecture

Browser (React + Vite) → target HTTP API, directly, with cookies omitted. No public forwarding endpoint. Browser CORS, mixed content and private-network restrictions apply. A same-origin sample API supports testing without third-party traffic.

Browser → Vercel Function → private Vercel Blob. Passwords use salted scrypt. The server stores hashes of opaque, revocable, seven-day session tokens. Personal requests stay in browser storage per email. Sign out on shared computers and avoid persisting sensitive values. Existing legacy bearer URLs retain their previous permissions. Create an account workspace for membership controls.

Register, then select Share → Create team workspace. Owners invite viewers or editors by email. The recipient opens the single-use link within 48 hours, signs in with the invited address and accepts. Membership appears in the account menu. Addresses on self-registration are unverified. The invite token proves access to the invitation. Never forward invitation links.

Save publishes an invalidation over server-sent events. Optional Upstash REST pub/sub relays events across instances using KV_REST_API_URL and KV_REST_API_TOKEN. The fallback checks Blob metadata approximately every two seconds per stream. Concurrent edits keep the unsaved draft and reject stale writes. Streams reconnect automatically.

## Operations

For a separate deployment, follow the [hosting checklist](HOSTING.md). Keep production credentials out of pull requests and CI. For local function development use `vercel dev` with isolated development storage.

GitHub Actions runs npm ci, npm run verify and the two-browser test on main pushes and pull requests. Vercel Git integration builds main for production, independently repeating the unit and integration tests before the Vite build. A failed Vercel build leaves the prior production deployment live. Run node --experimental-test-module-mocks tests/browser.test.mjs after building with Chrome installed. The tests use in-memory storage and a mock mail transport.

## Using Relay

With existing dependencies, run `npm run dev -- --host localhost --port 43828 --strictPort` and open `http://localhost:43828/`. New personal workspaces start empty. Choose **New request** or import a JSON file. Review files for sensitive data before importing. Vite runs the same-origin demo handler. Other hosted API routes are unavailable locally. Browser saves belong to the exact hostname and port.

### Organize collections

Use the three-dot menu beside a collection or folder to create a subfolder. On a request, enter a folder name and choose **Move into new folder** to put that request in a new folder at its current position. Right-click a row or open its three-dot menu to **Delete request** or **Delete folder**. Confirming folder deletion removes all nested folders and requests. A team workspace must keep at least one saved request.

Drag a row onto a folder or collection to move it inside, or drop near a row’s top or bottom edge to reorder. Clear search before dragging. Moving a folder carries its contents. Moving between collections changes which collection variables and inherited authorization apply.

Focus a row and use Alt + Up or Down to reorder siblings, Alt + Right to nest under the preceding folder and Alt + Left to move out one level. The menu also offers move controls for keyboard and touch. The runner follows tree order. Folders can nest up to 100 levels.

The first change writes the new browser workspace separately and retains the legacy data. Existing collection names containing slashes stay intact to preserve their scopes. Relay does not infer a folder hierarchy from an old flattened name.

### Folder authorization and variables

Open **Folder settings** from the three-dot menu or use **Parent settings** beside a request’s breadcrumb. Select **Apply settings**. The Auth tab also links to each folder. Workspaces store these policies locally by ID. They do not sync with team members. The closest explicit auth setting wins, starting at the request and walking out to the collection. **No Auth** stops automatic credentials. Headers you set by hand still apply.

Save keeps references such as `{{dummyToken}}`, API key names, placement and No Auth. For a token reference, open **Set** or **Replace** and paste a token to save it immediately. For typed values, press Enter or click the checkmark. The token stays masked and survives refresh in the same tab using browser session storage. Signing out clears saved tokens in that tab. Literal credentials and other secret folder values expire on reload. Review resolved destinations after moves.

The [Postman v2.1 schema](https://schema.postman.com/collection/json/v2.1.0/draft-07/collection.json) supports folder variable lists. [Postman’s scope guide](https://learning.postman.com/docs/use/send-requests/variables/variables/) does not define a separate folder tier. Relay resolves global, collection, outer through inner folder, environment, dataset and script-local values in that order. Disabled rows fall through. Scripts see folder values through `pm.variables`. Explicit `pm.collectionVariables` continues to address the collection.

The dark workbench provides workspace search, a collapsible sidebar, tab-level environment selection and request shortcuts. On wide screens use **Split panes** to show the response alongside the editor. **Console** opens recent completed requests without showing expanded URLs or headers. The on-device history still contains request templates.

### Requests and variables

Hover over a highlighted URL variable or tap it to inspect the resolved value and scope. With the cursor in the URL, press Alt + Down to inspect a variable and Escape to dismiss the card. Select **Variables in request** to open the relevant editor. Secret references stay masked. Inspecting a value leaves the URL template unchanged.

1. Enter {{baseurl}}/api/demo in the request URL. Hover over {{baseurl}}, click the value field, choose Global for a new variable and enter https://hulak.munalthapa710.com.np. The value saves when you leave the field; Enter also saves and Escape cancels the edit. Send a GET request.
2. Choose Collection to override baseurl for just that collection. Environment has highest priority. A local entry overrides the team entry in the same scope. Disabled values fall through. Reference nested variables in URLs, query values, header values, authorization and body fields.
3. Choose Browser for device-only storage, Session for temporary secrets and Team for deliberate sharing in a team workspace. A session ends on reload. Never paste secrets in saved literal request fields. Only trusted members should edit shared requests. Review the destination before sending. Never share a secret through Team.
4. After a request use Save response as variable. Enter firstId and data[0].id, then try {{baseurl}}/api/demo?id={{firstId}}. This value stays in the active environment for the session.
5. Use Run collection to select requests and iterations. Read-only methods are selected by default. Tests support HTTP status, latency, JSON paths, headers and body matching. Request settings can replay saved examples locally. This does not start a network mock server.

Use Ctrl/Cmd + Enter to send, Ctrl/Cmd + S to save and Ctrl/Cmd + D to duplicate a request. The cURL button generates a Bash template. Review literal URLs and bodies before sharing. Imported cURL is parsed as text. Imported scripts remain disabled until explicitly approved.

### Path parameters

Enter `{{baseurl}}/users/:id?view=full` in the URL. Under **Params → Path parameters**, set `:id` to a value such as `42` or a variable such as `{{userId}}`. Relay fills every occurrence of the same key when you send. Enter unencoded text. For example, `a/b` becomes `a%2Fb` so it stays in one path segment. Empty values and the directory segments `.` and `..` stop the request.

Only complete `:name` segments in the template are recognized. Use `%3A` for a literal leading colon. Removing the last occurrence of a key clears its value and description. These fields are saved with the request and visible in shared workspaces. Postman v2.1 imports and exports carry ordinary path values in `url.variable`. Keep secrets out of URLs. Vault references are blocked.

## Research and scope

- [Variable scopes](https://learning.postman.com/docs/use/send-requests/variables/variables/) and [dynamic variables](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/write-scripts/variables-list). Relay supports {{$guid}}, {{$randomUUID}}, {{$isoTimestamp}}, {{$timestamp}} and {{$randomInt}}.
- [Request data](https://learning.postman.com/docs/use/send-requests/create-requests/parameters/) and [authorization](https://learning.postman.com/docs/use/send-requests/authorization/authorization-types/). Files and literal authorization credentials remain in memory. Browser CORS restrictions apply.
- [Postman v2.1](https://learning.postman.com/docs/getting-started/importing-and-exporting/exporting-data) subset and [OpenAPI 3 JSON](https://spec.openapis.org/oas/v3.1.1.html) import. Remote references and YAML are unsupported. Postman folders preserve nesting, empty folders and mixed request order. Relay exports one wrapper collection with a folder per collection. The `_relayLayout` marker lets Relay unwrap its own export on reimport. Root collection variables import locally except recognized secrets. Export includes ordinary folder variables, eligible imported collection variables and supported auth references. Secret values, literal auth credentials, files and custom assertions are excluded. Review ordinary values before sharing. Basic, bearer, API key and No Auth are supported. Unsupported imported auth and custom authorization export are rejected.
- [Collection runs](https://learning.postman.com/docs/tests-and-scripts/run-tests/run-tests-manually/), [response checks](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-examples) and [examples](https://learning.postman.com/docs/use/send-requests/response-data/examples) informed the runner and response tools.

## Advanced tools

Select Tools in the header. Session-only features reset on reload. The app never starts a local process for you.

- **Desktop Agent** runs on Node.js 24+. Download relay-agent.mjs, run `node relay-agent.mjs http://localhost:5000` and paste its one-time-session pairing code into Tools → Desktop Agent. Supply additional exact API origins as further arguments. The listener binds to 127.0.0.1:47831, permits the Relay production site and the local test origin, blocks redirects and limits uploads and previews to 2 MB. In Cookies, opt in to capture and send cookies for an exact origin. Use Settings → Disable cookie jar to bypass it on one request. Client PEM keys and custom CA certificates go only to the paired agent for that HTTPS origin. These settings last for the pairing and expire after one idle hour. Only allow origins you trust. Stop the process with Ctrl+C.
- **WebSocket** connects directly from the browser. WSS and loopback WS are supported. Browsers may send existing target cookies. Custom handshake headers are unavailable.
- **OAuth 2.0** uses Authorization Code with S256 PKCE. Register a public client with https://hulak.munalthapa710.com.np/oauth-callback.html as the exact redirect URI for the request editor. The provider must allow token endpoint CORS. Tokens are applied in memory to the selected request. Enable automatic refresh for expiring grants with a refresh token. See [request authentication](AUTHORIZATION.md) for OAuth, Digest, AWS Signature and NTLMv2.
- **Scripts** accepts pre-request and post-response JavaScript with a small pm API. Scripts run when you send a request, so review saved, imported and shared scripts before sending. The collection runner only runs scripts selected in its review. An opaque iframe and worker block direct network access. Additional HTTP requests are reviewed in a separate dialog. Scripts see active variables and can change outgoing data. Only run trusted code. Save stores script source with the request, so never embed secrets.
- **Flows** chains up to 50 steps. Enter a JSON path such as data[0].id and a name such as userId. A later step can use {{userId}}. Failed checks stop the sequence. Steps persist locally, extracted values last one run.
- **Hosted mocks** require login for publication. A mock serves a specified method, HTTP status, artificial delay and JSON at a public, random URL. Use synthetic content only. Revoke the link or let access expire after seven days. Expiration disables access and does not guarantee deletion from storage.
- **API monitor** tracks browser GETs, pass rate and p95 time, without cookies or redirects. The last 120 samples stay in memory. The browser must remain open. For unattended monitoring run `node relay-monitor.mjs https://example.com/health 60 200 3000` on a machine that stays online. Append --once for CI. The script returns exit code 1 after a failed single probe. Use Cloud runs for hosted daily tests. No alert delivery.
- **AI Assistant** offers offline intent classification and response-based test suggestions, an optional installed browser LanguageModel and opt-in cloud inference. Cloud AI requires a signed-in user, Vercel AI Gateway verification and the zero-priced model. The server checks pricing before inference. It forwards the question plus method, status, timing and format, never the raw response. Limit 12 attempts per UTC day per account. Do not put secrets in prompts.

## Postman feature comparison

The links in the first column lead to Postman's product documentation. The other columns describe Relay. The comparison covers the workflows in this repository as of December 2026.

| Workflow | How to use it in Relay | Limits |
| --- | --- | --- |
| [Comments](https://learning.postman.com/docs/collaborating-in-postman/comments/) and [roles](https://learning.postman.com/docs/administration/managing-your-team/team-members/manage-roles) | In an account workspace, use the speech bubble beside a saved request. Viewers can participate. Reply, resolve, reopen and delete threads. Owners can change access, remove members or cancel pending invitations under Share → Manage members. | 300 comments per workspace. OIDC login is optional. No mentions, per-folder permissions or SCIM. Removing access cannot recall data already downloaded. |
| [Version control](https://learning.postman.com/docs/collaborating-in-postman/using-version-control/version-control-overview/) | Open the speech bubble → Versions → Compare. Editors and owners can restore a prior set of requests and shared variables. Activity lists the last 80 actions. | Up to 15 previous snapshots within a combined 1.25 MB. Comments and access settings stay current. All members can inspect prior shared values. Use Pull requests for a reviewed merge. No immutable audit trail. |
| [Vault](https://learning.postman.com/docs/use/postman-vault/use-vault-secrets/) | Tools → Vault. Set a passphrase, save an exact allowed origin and use `{{vault:api_token}}` in a header or body. Stored locally with AES-GCM. | Five-minute lock. No recovery, cross-device sync, URL substitution or redirects. Literal echo redaction cannot catch transformed values. Trust the destination and any paired desktop agent. |
| [Test datasets](https://learning.postman.com/docs/tests-and-scripts/running-collections/test-data/collection-run-datasets) and [performance](https://learning.postman.com/docs/tests-and-scripts/performance-testing/testing-api-performance) | In Collection runner select and reorder requests. Load CSV headers or a JSON array of objects. Row values override workspace variables. Set a delay, stop on failure and download results. | Dataset runs are sequential. Performance uses local users and Cloud runs uses Vercel workers. Scheduled checks export a workflow for a single health endpoint. |
| [API specifications](https://learning.postman.com/docs/design-apis/specifications/overview) | Tools → Spec Studio. Edit OpenAPI JSON or YAML, generate from a collection, create requests and validate a response against a selected schema. Save drafts explicitly in the browser. | Structural checks and a subset of JSON Schema. Local references only. No external references, YAML aliases, AsyncAPI, RAML, Smithy or organization governance rules. |
| [Protocols](https://learning.postman.com/docs/use/send-requests/protocols/protocols/) | Tools includes WebSocket, SSE, Socket.IO v4 events, MQTT 3.1.1 over WebSocket and unary and server-streaming gRPC-Web with JSON, encoded protobuf bytes or a self-contained proto3 file. HTTP and GraphQL remain in the request editor. | The browser enforces CORS where applicable. Closing the tool ends the session. Native gRPC supports reflection, maps and local imports. Raw MQTT TCP and gRPC compression are unavailable. |
| [Code generation](https://learning.postman.com/docs/use/send-requests/create-requests/generate-code-snippets/) | Open cURL to choose cURL, JavaScript Fetch, Node.js, Python Requests or C# HttpClient. Replace template and file placeholders before use. | Saved authorization is excluded. Review literal payloads and headers before sharing generated code. |

## Advanced workflows

- **[Collection review](https://learning.postman.com/docs/collaborating-in-postman/using-version-control/reviewing-pull-requests)** — Save the team workspace, then open Tools → Pull requests → Fork collection. Edit existing requests, inspect the field changes and submit. Drafts stay in memory until submitted. Members can discuss a proposal. An owner or another editor can merge it. Updates to touched requests block merging, while unrelated edits survive. A merge creates a snapshot. Request values and their previous contents are visible to members, so keep secrets in Vault. Each workspace retains at most 12 open proposals and 8 completed ones within a combined 600 KB. No persistent branches or additions and deletions in forks.
- **[Performance](https://learning.postman.com/docs/tests-and-scripts/performance-testing/performance-test-configuration/)** — Select a steady or ramped load for the demo or an authorized localhost health route. Each of up to four virtual users can make ten GET requests. The report includes throughput, failure rate, p50, p95, p99 and pass criteria. Export JSON for comparisons. Browser timing includes local overhead.
- **[Scheduled checks](https://learning.postman.com/docs/tests-and-scripts/running-collections/running-collections-overview)** — Generate hourly, daily or weekly GitHub Actions YAML and download the monitor script. The receiving repository needs the RELAY_HEALTH_URL secret. Review and install the files there to enable checks. No schedule is activated by exporting. GitHub runner usage may incur charges.
- **[GraphQL Studio](https://learning.postman.com/docs/use/send-requests/protocols/graphql/graphql-client-interface)** — Paste SDL, open an introspection JSON file or load the current schema response. Pick a query or mutation, select scalar fields, build and validate the operation, then create a POST request. Edit nested selections manually and replace required null values before sending. The server checks variable values. For a schema with a subscription root, choose Subscription, enter a WSS endpoint and optional connection parameters, then Subscribe. The graphql-transport-ws connection retains up to 30 recent messages. Unsubscribe or close the tool to disconnect.
- **[gRPC-Web](https://github.com/grpc/grpc/blob/master/doc/PROTOCOL-WEB.md)** — Choose a local proto3 file up to 64 KB. Select a unary or server-streaming method and supply JSON field names as declared. Use decimal strings for 64-bit integers and Base64 for bytes. Streams stop at 250 messages, 2 MB or 30 seconds.
- **[OpenAPI governance](https://learning.postman.com/latest-v-12/docs/api-governance/api-definition/api-definition-warnings)** — In Spec Studio expand API governance to configure six local checks and optionally open a baseline. Compare removed routes and success statuses, newly required parameters and request bodies. This is a focused compatibility check. It does not cover every schema change. Run `npm run lint:api -- current.yaml previous.yaml` for all checks, omitting the second file for lint alone. CI verifies the sample GET and POST contract in demo.openapi.yaml. Exit codes are 0 for clean, 1 for findings and 2 for invalid input.
- **Scripts** — The local sandbox supports dataset row access with pm.iterationData, iteration metadata with pm.info, variable interpolation and common assertions for headers, nested properties, deep equality, types and ranges. The runner supports explicit approval for one reviewed batch. See the script limits below.

## Native gRPC, cloud jobs and identity

### Native gRPC

Download the latest Desktop Agent and run `node relay-agent.mjs http://localhost:50051` with your service origin. Pair in Tools → Desktop Agent. In Tools → gRPC-Web select Native gRPC over HTTP/2. Load a self-contained proto3 file or enter a method path and encoded messages. Unary, server streaming, client streaming and bidirectional streaming are supported. For client and bidirectional streams send more messages then finish the stream. The local agent connects only to the allowed origin. TLS is required outside loopback. Use server reflection (v1 or v1alpha) or select up to 32 local proto files, each up to 64 KB and 512 KB combined. Map fields are supported. Compression is unavailable. Run `node native-browser.mjs` after verification to test a local HTTP/2 echo service in Chrome.

### Hosted runs

Sign in and open Tools → Cloud runs. A Vercel function sends GET requests to the Relay demo or your unexpired GET mocks. An operator can additionally configure RELAY_LOAD_OWNER with a trusted existing account email and RELAY_LOAD_URL with one authorized, public HTTPS endpoint without query, credentials or fragment. Use only a dedicated test endpoint. Self-registered email addresses are unverified, so establish account ownership before setting this option. No arbitrary client URL, cookie forwarding, redirects, saved authorization or scripts. Response bodies are discarded. Server-side reports retain the last 20 runs per account. Timeouts and responses over 256 KB count as failures.

By default a run permits 1–4 users and 1–4 samples each. The manual quota is ten runs per account per UTC day with a 30-second cooldown. The budget is 22 seconds per run. Use Cloud runs to pick a profile, select UTC days, and pause, resume or replace your schedule. The operator can configure RELAY_CLOUD_MAX_USERS, RELAY_CLOUD_MAX_ITERATIONS and RELAY_CLOUD_DAILY_RUNS within the server caps. There are six active slots per deployment. The Vercel Cron entry calls /api/cron at 03:00 UTC daily with a production CRON_SECRET. Execution can vary within the hour. Claims use conditional writes to prevent duplicate daily runs. Expired targets are removed on the next tick. A claimed run interrupted by the platform is not retried automatically. Serverless execution, storage and traffic use project quotas. The separate Scheduled checks tool exports GitHub Actions workflows.

### OpenID Connect

Register an HTTPS web client with callback `https://relay-api-lab-7c26.vercel.app/api/sso`. Set RELAY_OIDC_ISSUER, RELAY_OIDC_CLIENT_ID and sensitive RELAY_OIDC_CLIENT_SECRET in Vercel Production and redeploy. Set RELAY_OIDC_ORIGIN to the exact HTTPS origin for a different host and update the registered callback. RELAY_OIDC_DOMAIN optionally restricts verified SSO email addresses. The provider must support discovery, authorization code with PKCE and signed ID tokens with sub, email and email_verified=true. The Account menu offers Sign in with Google for https://accounts.google.com and Continue with SSO for other configured providers. Google requests only openid and email with an account selector. Existing accounts must sign in with their password and explicitly link the same verified email. Password sign-in remains available. No SAML, mandatory organization login or automated provisioning.

### Postman scripts

Postman v2.1 collection, folder and request events import into each request in order. Each phase is limited to 20,000 characters. Export retains collection and folder events when every descendant still shares that prefix. Edited descendants keep their own script instead. Always inspect source before sharing a file or running scripts outside Relay. The isolated browser worker includes Chai, JSON Schema checks, asynchronous tests, scope-specific variables, pre-request header edits, skipRequest and setNextRequest. Confirm imported scripts for each individual send. The collection runner lets you inspect each phase and authorize it for a single run. Repeat visits need a separate opt-in and are capped at ten visits per request per iteration and 100 steps overall.

For external compatibility, Tools → Newman exports the workspace and shows a local command for the [Postman collection runner](https://github.com/postmanlabs/newman). This is optional and runs outside the isolated browser. Review the file and use only trusted scripts. The JSON report viewer reads at most 10 MB locally and displays up to 200 rows. Postman desktop-only APIs and cloud features may differ. No claim of complete runtime parity.

### Secondary requests and packages

Use Copy request ID or Copy runRequest snippet under Scripts. Relay preserves supported request IDs on v2.1 round trips and refuses ID collisions during import. [pm.sendRequest](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-send-request) and [pm.execution.runRequest](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-execution) support promises and callbacks. Each secondary request displays its destination, headers and body for manual approval. Decline any request with unexpected private data. A script can request at most ten calls per phase. Secondary requests require HTTPS or loopback HTTP, a 32 KB outgoing preview and at most 256 KB of response data. They omit credentials, redirects, desktop transport, Vault expansion, child scripts, file uploads and multipart data.

The bundled runtime includes Chai, Lodash, Moment, UUID, Papa Parse, Buffer, events, path, querystring and semver plus selected CSV, XML and legacy globals. It supports common response, URL, variable and header methods. The browser does not load arbitrary npm packages or implement the complete Postman SDK. Review script inputs and outputs before sharing.

## Verification

Run npm run verify followed by node --experimental-test-module-mocks browser.test.mjs. Tests use local fake storage, SMTP and AI responses. OAuth and WebSocket require a compatible provider or endpoint for real use.

Protocol integration tests use loopback servers. The Vercel Git integration deploys main. Install the deployment CLI separately if you need to inspect deployments from a terminal.
