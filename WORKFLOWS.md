# Relay workflow audit

This review covers the local React client, request builder, collection converters and browser tests. It uses the Postman workflow references already linked in the README. The comparison is functional. Relay retains its own branding. Verification uses local fixtures and isolated browser sessions.

| Workflow | Available in Relay | Remaining differences |
| --- | --- | --- |
| Workspace navigation | Nested collections, drag ordering, keyboard and menu moves, History sidebar, favorites, quick search, open tabs, unsaved indicators, collection picker for moving and copying requests | Up to 32 folder levels. Folder policies are browser-local. Folder variables are a Relay extension. No independent save per tab. |
| Request composer | Seven HTTP methods, path and query tables, query bulk editing, switchable header rows with descriptions, JSON, text, form, file and GraphQL bodies | No custom verb editor. Browser restrictions on headers and CORS still apply. Duplicate headers with identical keys collapse at send time. |
| Authorization and environments | Inherited collection and folder authorization, explicit No Auth, Basic, bearer, API keys, OAuth PKCE, Vault, scope indicators and immediate environment selection | No automatic refresh token management, cookie jar or client certificate UI. Literal session credentials and local files do not transfer to copies. |
| Sending | Cancellation, session defaults and optional saved timeout and redirect overrides per request. The shared builder supports direct sends, collections and flows. | Agent and Vault redirect restrictions remain. No configurable retry policy or transport timing breakdown. |
| Response inspection | Formatted text, raw text, JSON tree, header filter and copy, assertions, binary hex preview, download, clear, expand and keyboard or pointer resize | The 2 MB cap also applies to downloads. No streaming download or rendered HTML preview. Vault responses only offer redacted text. |
| History and examples | Last 50 completed request templates in memory, restore as a copy, local example replay and response capture into variables | No cross-session history. Restoring uses the original template with current variables, without replaying a prior expanded request. Examples are session-only. |
| Postman collections | v2.1 subset with nested folder policies, supported auth references, request IDs, scripts, ordinary path variables, structured query toggles and descriptions, and ordinary header toggles and descriptions | Raw URL strings and objects with a raw field retain literal interpolation. Editing the URL directly rebuilds query rows and discards table-only metadata. Sensitive fields are filtered selectively. Review literal values before sharing. Relay-specific settings and assertions stay in Relay. |
| Tests and automation | Assertions, approved scripts, local runner, datasets, flows, monitoring and protocol tools | Partial sandbox API and package compatibility. Hosted jobs, live providers and production collaboration were not exercised. |

## Local checks

The dark workspace includes a sidebar toggle, split response view, recent request console and mobile toolbar. Chrome verifies draft preservation across layout changes.

Run `npm run verify` and then `node --experimental-test-module-mocks browser.test.mjs` with the existing project dependencies and Chrome. The Node tests exercise loopback requests, collection serialization, file bytes, size bounds and Vault redaction. Chrome checks the demo JSON handler, folder nesting, drag and keyboard moves, mobile ordering and Postman file reimport. It also exercises request editing, save and reload, overrides, environment switching, moving and copying, historical copies, response resizing, header inspection and a byte-for-byte download. The existing team, protocol and script checks use local services and test doubles.
