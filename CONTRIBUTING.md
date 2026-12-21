# Contributing to Hulak

You can start with a documentation correction, a small accessibility improvement, or a failing test that demonstrates a bug. For a new protocol, dependency, or storage format, open an issue first so maintainers can discuss compatibility and scope.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). For sensitive reports, use the [security policy](SECURITY.md).

## Fork and run

1. [Fork Hulak](https://github.com/Munalthapa710/Hulak/fork) into your GitHub account.
2. Install Node.js 24 and Git. Replace `YOUR-USERNAME` below with your GitHub username.

```sh
git clone https://github.com/YOUR-USERNAME/Hulak.git
cd Hulak
git remote add upstream https://github.com/Munalthapa710/Hulak.git
git switch -c fix/response-filter
npm ci
npm run dev
```

Open the Vite URL. Use the [demo request](README.md#try-it-locally) or the synthetic collection in [`fixtures/`](fixtures/). No production credentials are needed.

## Make a focused change

- Follow nearby React and ES module conventions. Keep formatting changes limited to the code you touch.
- For a bug fix, add a regression test in the relevant `*.test.mjs` or `*.browser.mjs` file. Use loopback services and synthetic data.
- For UI work, check keyboard navigation, visible focus, and narrow screens. Include a sanitized screenshot when it helps explain the change.
- Keep saved collections compatible. Document changes to imports, exports, storage, permissions, or external requests.
- Never commit credentials, live collections, personal history, generated bundles, or installers. Review `git diff --cached` before committing.

## Checks

```sh
npm run verify
npm run desktop:test
```

`verify` runs Node tests, OpenAPI linting, and the production web build. For browser and protocol changes, install Google Chrome and run these commands **after** the build:

```sh
node --experimental-test-module-mocks tests/browser.test.mjs
node native-browser.mjs
```

The browser suite uses Playwright Core and local test services. The desktop test checks shell policy without launching the hosted app. For documentation-only changes, check links and examples. Tell reviewers which checks you ran and which you skipped.

CI also checks Git history with [Gitleaks](https://github.com/gitleaks/gitleaks). To run the same check locally, install Gitleaks 8.30.1 and run `gitleaks git --log-opts="--all" --redact --no-banner .`. Review staged changes with `gitleaks git --staged --redact .` before committing. If a real credential appears, follow [SECURITY.md](SECURITY.md).

## Open a pull request

Stage the files you changed with `git add`, review `git diff --cached`, then commit and push the branch to your fork:

```sh
git commit -m "Preserve response filters when switching tabs"
git push -u origin HEAD
```

Open a pull request from your branch to `Munalthapa710/Hulak:main`. Describe the problem, link related issues, and include reproduction or verification steps. Keep follow-up commits on the same branch.

By submitting a contribution, you confirm you have the right to share it under the project's [MIT License](LICENSE). Preserve third-party attribution and disclose any new licensing requirements.
