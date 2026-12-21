# Hosting a fork

For local guest mode, follow the [quick start](README.md#try-it-locally). These steps apply to an independent deployment using Vercel Functions and private Vercel Blob storage.

## Set your own origins

The repository includes addresses for the upstream installation. Change these **before** connecting accounts, sending mail, or distributing builds.

1. In [`lib/site.js`](lib/site.js), set `siteOrigin` and `registeredOrigin` to your HTTPS origin without a trailing slash. Use the same origin for both unless you have configured a separate callback alias. This affects invitation links, recovery links, hosted checks, and sign-in.
2. In [`public/relay-agent.mjs`](public/relay-agent.mjs), replace the upstream sites in `trusted` with your exact workspace origin. Keep the loopback test origin for local tests. Avoid wildcard origins.
3. Set `APP_URL` in [`desktop/policy.cjs`](desktop/policy.cjs) before packaging. Change the download link in [`src/main.jsx`](src/main.jsx), the application ID in `package.json`, and the installer branding for your distribution.
4. Update the corresponding expectations in `cloud.test.mjs`, `sso.test.mjs`, and `desktop.test.mjs`. Run the [checks](CONTRIBUTING.md#checks).

## Signed desktop releases

Create a GitHub Actions environment named `desktop-signing`, restrict deployments to `main` and require reviewer approval. Configure only the platform you plan to build. Keep private keys and passwords in environment secrets.

- **macOS:** Export the Apple Developer ID Application certificate and private key as a password-protected P12. Set `MAC_CERT_P12_BASE64` (base64 of that file), `MAC_CERT_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` as secrets. The Apple account must have notarization access.
- **Windows:** Configure a Microsoft Artifact Signing public trust certificate profile. Give the service principal the certificate profile signer role scoped to that profile. Set secrets `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` and environment variables `SIGN_ENDPOINT`, `SIGN_ACCOUNT`, `SIGN_PROFILE`, `SIGN_PUBLISHER` matching the regional endpoint, account name, profile name and certificate publisher. SmartScreen may still warn while reputation develops.

Run **Actions → Signed desktop installer** from `main` for each configured platform. Test the resulting artifacts on clean machines before publishing a new version and updating download links. The **Desktop builds** workflow remains unsigned for development.

## Configure services

Import the fork into a separate Vercel project using Node.js 24. Keep the repository's `vercel.json` headers and build command. Connect a **private** Blob store. Configure environment variables in the appropriate deployment scope. Use separate development storage and mail accounts for testing.

| Feature | Server settings |
| --- | --- |
| Accounts, workspaces, mocks, and reports | `BLOB_READ_WRITE_TOKEN` from the private store |
| Invitations and password recovery | `BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`, and a verified `BREVO_FROM` address |
| OpenID Connect | `RELAY_OIDC_ISSUER`, `RELAY_OIDC_CLIENT_ID`, `RELAY_OIDC_CLIENT_SECRET`, `RELAY_OIDC_ORIGIN`; optionally `RELAY_OIDC_DOMAIN` |
| Cross-instance team events | `KV_REST_API_URL` and `KV_REST_API_TOKEN`; without these, streams check Blob metadata |
| AI assistant | Vercel AI Gateway through deployment OIDC or `AI_GATEWAY_API_KEY`. Prompts and request summaries go to the provider. |
| Scheduled cloud runs | `CRON_SECRET` for `/api/cron`; review plan limits and the daily schedule in `vercel.json` |

Use [`.env.example`](.env.example) as a reference. For local function work, use `vercel dev` with isolated development settings. Omit unused settings. Never expose secrets through `VITE_` variables, forked pull requests, or untrusted preview builds.

Account sign-in uses `https://YOUR-HOST/api/sso` as the registered callback. The request editor uses a separate OAuth callback, `https://YOUR-HOST/oauth-callback.html`. See the [user guide](GUIDE.md#openid-connect) for provider requirements.

## Before accepting users

Test sign-in, recovery, invitation links, and team access with disposable accounts. Confirm that outbound links point to your deployment. Review storage retention, service costs, access controls, and [cloud run limits](GUIDE.md#hosted-runs). Keep custom load targets disabled unless you control the service and have verified the operator's identity.
