# Contributing to Orvia

For a bug report, include the command or steps you tried, the expected result, and what happened. Remove credentials and private repository details from logs and screenshots.

## Develop locally

Use Node.js 24.12 or newer and pnpm 12.21.0.

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
```

Use `pnpm orvia demo` to try the CLI offline or `pnpm dev` for the browser UI. For UI changes, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:ui`.

## Submit a pull request

Open your pull request against `main`. The repository owner reviews and approves outside contributions before they can merge. If you push changes after approval, GitHub requires a fresh review.

Keep the PR focused and describe what changed and how you tested it. Sign off each commit using `git commit -s` to certify that you have the right to submit your contribution under the [Developer Certificate of Origin](https://developercertificate.org/).
