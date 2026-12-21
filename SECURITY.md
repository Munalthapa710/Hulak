# Security policy

Security fixes target the latest `main` branch. Older installers and downloaded agents may need to be replaced manually.

## Report a vulnerability

Use GitHub's [private vulnerability reporting form](https://github.com/Munalthapa710/postman-clo/security/advisories/new) if available. If the form is unavailable, open an issue titled **Private security contact requested** with only a safe way to contact you. Wait for a private channel before sharing details.

Do not post vulnerability details, tokens, customer data, or proof-of-concept files in public issues, discussions, or pull requests.

In the private report, include:

- The affected commit or release, platform, and component.
- Steps to reproduce using local services and synthetic data.
- Expected behavior, observed impact, and any suggested fix.

Test only systems and accounts you own or have explicit permission to test. Coordinate disclosure with the maintainers while they investigate and prepare a fix.

## Protect your workspace

- Review imported scripts, destinations, and inherited authorization before sending. Approve secondary requests individually.
- Browser history and ordinary workspace values can contain plaintext. Use session values or Vault for secrets. Review exported files manually.
- Limit the Desktop Agent to trusted origins. Keep its pairing credentials private and stop the process when finished.
- If a credential leaks, revoke or rotate it immediately. Removing it from a later commit does not remove earlier copies.
