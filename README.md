<p align="center">
  <img src="assets/hulak-logo.png" width="88" alt="Hulak">
</p>

<h1 align="center">Hulak</h1>

<p align="center">
  Build API requests, inspect responses, and turn your checks into repeatable tests.
</p>

<p align="center">
  <a href="https://hulak.munalthapa710.com.np/"><strong>Open Hulak</strong></a> ·
  <a href="https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/Hulak.Setup.1.0.0.exe">Download for Windows (.exe)</a> ·
  <a href="https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/Hulak-1.0.0-universal.dmg">macOS (.dmg)</a> ·
  <a href="https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/Hulak-1.0.0.AppImage">Linux (.AppImage)</a> ·
  <a href="https://github.com/Munalthapa710/hulak-downloads/releases/download/v1.0.0/relay-api-workspace_1.0.0_amd64.deb">Debian/Ubuntu (.deb)</a> ·
  <a href="GUIDE.md">User guide</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="https://github.com/Munalthapa710/Hulak/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Munalthapa710/Hulak/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-238636"></a>
  <a href="https://nodejs.org/"><img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-417e38"></a>
</p>

Hulak is a web and desktop API client. Start in a guest workspace, paste a cURL command or import a collection, then send a request. Save related requests in folders, switch environments, and run the same checks against different datasets.

![Hulak showing a collection of requests, query parameters, and the JSON response from the local demo API](assets/workspace.png)

## Try it locally

Install [Node.js 24](https://nodejs.org/) and Git. Guest mode includes a local demo API and requires no account, API key, or cloud storage.

```sh
git clone https://github.com/Munalthapa710/Hulak.git
cd Hulak
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`.

1. Create a **GET** request to `http://localhost:5173/api/demo?id=1`. If Vite picked a different port, use that port instead.
2. Click **Send**. You should see `200 OK` and a JSON object for Maya Sharma.
3. Change `id=1` to `id=2`, send again, and compare the two responses in history.

The local Vite server implements `/api/demo` only. For sign-in, team workspaces, mocks, and hosted runs, see [Hosting a fork](HOSTING.md).

## What you can do

| Task | Tools |
| --- | --- |
| Compose a request | HTTP, GraphQL, path and query parameters, headers, forms, JSON, XML, and file uploads |
| Manage credentials | Inherited authorization, OAuth 2.0 with PKCE, bearer tokens, API keys, and an encrypted local vault |
| Understand a response | JSON tree and table, JSONPath and XPath filters, timing, downloads, and response comparisons |
| Automate checks | Assertions, sandboxed scripts, CSV and JSON datasets, collection runs, and scheduled checks |
| Work across protocols | WebSocket, SSE, Socket.IO, MQTT over WebSocket, gRPC-Web, and native gRPC through the agent |
| Share work | Postman v2.1 collection import and export, OpenAPI tools, team roles, comments, and reviews |

See [supported workflows and limits](WORKFLOWS.md) for import compatibility, script support, and response size limits. Hulak is an independent project and is unaffiliated with Postman.

## Where your data goes

The browser sends HTTP requests directly to the selected API. Browser CORS rules apply. Personal workspaces stay in browser storage. Saving a team workspace uploads shared content to the configured server. Review literal URLs, headers, request bodies, and examples before sharing or exporting.

The **Electron desktop app** opens the hosted workspace in a separate window and requires internet access. The **Desktop Agent** is a separate local process for features such as client certificates and native gRPC. Pair it only with trusted origins. See [agent setup](GUIDE.md#advanced-tools), [authentication](AUTHORIZATION.md), and the [security policy](SECURITY.md).

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Build the script sandbox and start Vite |
| `npm test` | Run the Node.js test suite |
| `npm run verify` | Run tests, lint the sample OpenAPI document, and build the web app |
| `npm run desktop:test` | Check Electron navigation rules |
| `npm run desktop` | Launch the Electron shell against the hosted site |
| `npm run desktop:dist` | Build installers for the current platform in `release/` |

The web app starts in [`src/main.jsx`](src/main.jsx). Request construction and collection conversion live in [`core.js`](src/lib/core.js). See [`api/`](api/) and [`lib/`](lib/) for hosted services, [`desktop/`](desktop/) for Electron, and [`public/relay-agent.mjs`](public/relay-agent.mjs) for the local agent. Some internal names still use **Relay**.

React components are in [`src/components/`](src/components/), shared application modules are in [`src/lib/`](src/lib/), styles are in [`src/styles/`](src/styles/), and automated tests are in [`tests/`](tests/).

## Contributing

[Fork the repository](https://github.com/Munalthapa710/Hulak/fork), create a branch, and open a pull request against `main`. Documentation fixes, reproducible bug reports, tests, and accessibility improvements are welcome.

Read the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). Use [GitHub Issues](https://github.com/Munalthapa710/Hulak/issues/new/choose) for bugs and proposals. [Report security issues privately](SECURITY.md).

## License

Hulak is available under the [MIT License](LICENSE). You may use, modify, distribute, and sell copies while retaining the copyright and license notice. Third-party dependencies retain their own licenses.
