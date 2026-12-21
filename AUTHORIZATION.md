# Sending authenticated API requests

Open a request's **Authorization** tab. Choose **Request** or **Collection** to set the scope. A folder can have its own policy in folder settings. **Inherit from parent** follows the closest policy, while **No Auth** skips automatic credentials. Review manual headers separately.

Use HTTPS or a loopback URL for the following methods. Redirects stay disabled for these methods. Credentials entered as literals last until reload. Save and export keep variable references and mark missing credentials for re-entry. Review the resolved destination before sending.

## OAuth 2.0

Select **OAuth 2.0 · PKCE** to open a public client authorization flow. Register the displayed callback URL at the provider, enter the authorization and token URLs, client ID and scopes, and authorize in the popup. The provider must permit browser access to its token endpoint. Some providers require an offline access scope to issue a refresh token.

Check **Auto-refresh token before sending** to renew the access token shortly before expiry when you send a request. The provider needs to return both a refresh token and an expiry. The flow accepts rotated refresh tokens. **Refresh token** also works manually when the provider sends a refresh token without an expiry. Removing the local grant or reloading forgets both credentials. To revoke them at the provider, use its account settings.

An OAuth access token supplied by a variable or entered directly is sent as a Bearer token. Automatic refresh applies only to grants obtained using the PKCE flow. A failed API operation is never automatically replayed by the OAuth flow.

## Digest Auth

Enter a username and password. Relay sends an initial request and retries once if a 401 response offers a Digest challenge. Browser requests across origins require the API to expose the WWW-Authenticate header. The Desktop Agent can read it directly. Digest supports qop=auth or an omitted qop. Challenges requiring auth-int are unsupported.

## AWS Signature

Provide the access key, secret key, AWS region, service name and an optional session token. Relay signs request headers using AWS Signature Version 4 at send time. URL query signing is unsupported.

## NTLM Authentication

Use an explicit account with a trusted server that supports NTLMv2 over HTTP/1.1. Install the optional client in a dedicated folder containing the downloaded Relay Desktop Agent, then start the agent with the exact API origin.

```sh
npm install --ignore-scripts @ewsjs/ntlm-client@3.0.1
node relay-agent.mjs https://your-api.example
```

Pair that agent in Relay and select **NTLM Authentication**. Enter the username and password. Domain and workstation are optional. The agent sends a HEAD probe to the same endpoint to obtain a challenge before it sends the request on that connection. The endpoint must support HEAD and keep that connection alive. Custom certificate profiles, NTLMv1 and automatic use of operating system credentials are unsupported. Browser-only sends are blocked.
