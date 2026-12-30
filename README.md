# Orvia

Orvia is an open-source desktop app and TypeScript CLI for running one coding agent per task. Start from a GitHub issue, review and verify the resulting patch locally, then approve a draft PR.

[Download Linux Preview 15](https://github.com/Asheesh7298/orvia/releases/tag/v0.1.0-preview15) · [Run the three-minute demo](docs/demo/README.md) · [Desktop UI preview](#desktop-ui-preview) · [Provider validation](docs/integrations.md) · [Architecture and plan](ORVIA_PLAN.md)

## Setup

Use Node.js 24.12+ and pnpm 12.21.0 on Linux. Run these commands from the Orvia directory.

```bash
pnpm install --frozen-lockfile
pnpm orvia demo
```

For an optional local setup check, run `pnpm orvia doctor`. It reports tool versions, Docker daemon access, Codex and Claude login status, and Gemini availability through Antigravity. It can contact providers to check account access without sending a coding task. Unrecognized versions appear as `unknown` to keep raw CLI output private. A login does not establish remaining quota.

## Linux desktop package

Download the [Preview 15 installer for x86-64 Ubuntu or Debian](https://github.com/Asheesh7298/orvia/releases/download/v0.1.0-preview15/orvia_0.1.0.preview15_amd64.deb). Run these commands from the folder containing the download.

```bash
sudo apt install ./orvia_0.1.0.preview15_amd64.deb
orvia
```

You can also launch **Orvia** from the applications menu. The package includes Electron and its Node runtime. Live tasks need Git and a signed-in coding CLI. Connect an authenticated GitHub CLI (`gh`) account to browse issues or open draft PRs. Docker is required for patch verification. If a CLI is available only in your shell, launch Orvia from that terminal.

Try a small issue on your own repository with the [desktop pilot guide](docs/desktop-pilot.md), or check the [release notes](https://github.com/Asheesh7298/orvia/releases/tag/v0.1.0-preview15).

### Build the Linux package from source

On x86-64 Ubuntu or Debian with `dpkg-deb` and the development dependencies installed, run `pnpm package:linux`. The build writes `dist/orvia_0.1.0~preview15_amd64.deb`. Use `sudo apt install ./dist/orvia_0.1.0~preview15_amd64.deb` from the project root, or run `pnpm test:package dist/orvia_0.1.0~preview15_amd64.deb` in a graphical session to test the extracted app with stand-in coding agents.

Use `sudo apt remove orvia` to uninstall. Local run history and patches stay under `~/.orvia`.

## Local account testing

Run `pnpm desktop:local` with Docker Compose and a graphical session. Use a test address like `river@example.test`. Open [the local inbox](http://127.0.0.1:57825) for the code. The development stack runs Supabase Auth on port 57821, Postgres and Mailpit. It captures all messages locally. Anyone on the machine can read this test inbox. Keep the sample credentials and configuration local.

Enter the code in Orvia to create an account or sign back in. Use **Settings → Sign out** to end the session and clear the demo workspace. `pnpm auth:stop` stops the development stack. Docker retains test accounts in the `orvia-auth_accounts` volume.

After sign-in, select **Continue to workspace** to skip connection checks. **Settings → Connections** lets you check agent access or connect GitHub later. The unconfigured desktop and browser preview open the demo directly.

### Hosted account setup

Set `ORVIA_AUTH_URL=https://<project-ref>.supabase.co/auth/v1` and `ORVIA_PUBLISHABLE_KEY=sb_publishable_...` in the environment that launches `pnpm desktop`. Keep provider secrets in Supabase. Enable Google and GitHub there, register the Supabase callback URL with each provider, and allow `http://127.0.0.1:57831/callback` as an Auth redirect. Use [the code template](apps/desktop/auth/code.html) for both confirmation and magic link emails.

Social sign-in opens the system browser. The app listens on the loopback address for up to three minutes and exchanges the returned code using PKCE. The Electron main process keeps the session in memory until sign-out or app exit. GitHub sign-in provides identity only. Repository selection and agent subscriptions are separate.

## GitHub repositories

Sign in to GitHub CLI with `gh auth login --hostname github.com`. Start `pnpm desktop` and choose **Settings → Connections → Connect GitHub**, or connect during onboarding. Orvia lists repositories accessible to the active CLI account, including private and organization repositories. Search loaded names or load the next 100. Select a repository by its full owner and name.

Open **GitHub** in the desktop sidebar to see the selected repository. Switch between **Pull requests** and **Issues**, filter for open work and load older results in pages of 30. Click a title or **View diff** to open GitHub in your browser. The separate project board still uses sample records.

If **Load more** fails, click **Retry** beside the error. Orvia keeps the visible rows and retries the same page with the current repository, tab and filter. **Refresh** starts again from the first page.

Choose **Start task** on an open issue to prefill a live task. Review or edit the title and description before submitting. Select a clean local checkout whose fetch remote `origin` points to that GitHub repository. The confirmation shows the local path, branch, GitHub repository and issue link. The CLI checks the origin during preview and again at launch. The local agent receives the edited task text and issue link on approval.

Orvia uses the permissions of the existing GitHub CLI login for read-only queries. Repository selection controls which work Orvia requests. Disconnect clears the in-memory selection and results. Reloading or signing out also clears the connection. Your CLI stays signed in.

## Desktop UI preview

Run `pnpm desktop` on Linux with a graphical session to build the workspace and open it in Electron. The first launch downloads the Electron runtime. Restart the command after editing the desktop app.

Run `pnpm dev` and open the local URL printed by Vite. This browser prototype in `apps/desktop` uses sample data. It has no access to your local repositories, credentials or CLI history. Use `pnpm build` and `pnpm preview` to try a production build.

In Electron, open **New project → Choose folder** to select a directory and suggest a project name. You can rename the project before creating it. Orvia shows the path on the project page and keeps it in session storage. It does not scan or edit the directory.

Open **Agents** in Electron to check local access for Codex, Claude Code and Gemini via Antigravity. These checks can contact the providers without submitting a coding prompt. After signing in through a provider’s CLI, click **Refresh access**. The status describes the CLI login. Routing preferences and local quota blocks still apply to live CLI runs.

Choose a project in the sidebar to see its tasks, issues and pull requests. Switch between list and board views. Use a card’s three-dot menu to change its local stage. Bookmarks appear under Saved in the list filters. The workspace survives a refresh and resets when you close the tab or window.

Use **New task** to queue a sample task. Open its workspace to start or stop a preview, ask about files or checks, and inspect the sample patch and terminal output. Check the project name and branch beside the review controls, especially when two projects use the same branch name. Accept and Reject record a reversible decision for the session. They never apply files or publish to GitHub.

In Electron, choose **New task → Task mode → Run on repository**. Enter the task, pick an agent or choose **Auto**, then select a trusted, clean Git repository. Review the native routing preview, then choose **Launch task** to use your local coding CLI allowance. Choose **View runs** to follow the task, or open **Runs** from the sidebar later. This flow uses the CLI’s isolated checkout and skips automatic verification and repair.

Use **Check setup** on the task form to check Git, Docker, and the selected coding CLI. With **Auto**, the check lists each CLI’s access status. The routing preview applies repository preferences and quota settings. Docker is required for verification. Setup checks can contact providers for account status and do not launch a coding task.

After a live run, that repository appears under **Recent repository**. Select it and choose **Review task plan** to open the usual confirmation. The list comes from this operating-system user’s local run history. Choose **Browse for a folder** if a repository moved or if you want to use a different checkout.

**Runs** shows the latest 20 live CLI and desktop runs for the local operating system user. The list refreshes automatically and shows the latest attempt, verification status, and saved patch path when available. History comes from local SQLite and is shared across Orvia profiles on that operating system account. **Cancel run** is available for an active process launched in the current desktop session. After restarting, you can still inspect history.

**Auto** uses your [local routing rules](#routing-rules) to select one eligible agent. The preview explains the choice. By default, history provides advice. Set `"routing": "history"` in `~/.orvia/config.json` to let a strong recommendation override the fallback order. Choosing a named agent still takes priority.

For both manual and automatic launches, Orvia checks the approved plan again before starting the agent. If the selection or checkout changes, click **Choose repository** again and review the fresh preview. If no agent is eligible, check **Agents** and your local configuration.

For a captured run, select **Runs → Review patch** to read the unified diff and the most recent verification report for that attempt. New live runs record the local repository path, branch and base commit in SQLite. Older patches still open with the available context. **Reload patch** rereads the saved file and stored results. Review leaves the checkout untouched. A partial diff notice appears when the preview exceeds 512 KiB or 4,000 lines.

**Earlier checks** expands the previous reports for this attempt. Orvia displays up to ten reports, newest first. New reports include the check target, UTC time and duration. When you open or reload a patch, Orvia compares the displayed diff against the saved verification input. For repository checks this includes the repository path and base commit. If they differ, the review marks the verdict as a previous result. Older reports and partial previews may have no known match. The Runs list shows the last recorded outcome. Reload the patch after editing it externally. Changes to installed dependencies or the Docker image require a fresh verification even when the diff matches.

For a complete, single-file diff based on the original sample `cart.ts`, choose **Verify cart patch**. Prepare the local Docker image with `pnpm prepare:cart` first. Orvia applies the saved change to a temporary cart, runs the existing checks, and saves the results with the attempt. You can retry after fixing Docker without spending another agent call.

### Apply or roll back a verified patch

In Electron, open **Runs → Review patch**. Read the complete diff and the project’s checks, including any changes to tests. **Apply verified patch** appears for a captured run with a recorded source and a matching, passing latest report. Use trusted repositories only. Confirm the repository, branch and base commit in the native dialog. Cancel is the default.

**Apply and stage** changes the working files and Git index in the original checkout. It requires the recorded branch and commit, a clean checkout and a successful Git preflight. Inspect the result with `git diff --cached`. Orvia leaves committing and pushing to you.

For an unchanged staged patch, choose **Roll back patch** in the same review and confirm. Orvia checks the recorded Git tree and reverses that patch only. After edits, unstaging, a commit, a branch change or a change to the saved patch, use Git to inspect the checkout. Avoid concurrent Git operations. Git and Orvia history are stored separately, so if interrupted, check `git status` and `git diff --cached` before retrying.

### Desktop usage analytics

Open **Analytics** in Electron to see all live CLI and desktop attempts recorded for the current operating-system user across repositories. The view uses the same local history as `pnpm orvia usage`. Orvia sign-in does not separate this history. Simulated runs are excluded. Select a task type to narrow the report or use **Refresh** after a run finishes.

Each run counts once toward the verified fraction. A repair adds another attempt and contributes its own time and reported tokens. The chart marks partial totals with an asterisk and missing reports with a dash. The table separates input and output counts, including reported zeros. These totals cannot tell you what you were billed or how much subscription quota remains.

### Publish a draft pull request

In **Runs → Review patch**, verify and apply the patch first. With the verified changes still staged, enter a commit and PR title and select **Review publication**. Confirm the destination, visibility, active GitHub CLI account, base, staged tree and DCO sign-off in the native dialog. Cancel leaves the patch staged. Only confirm if you can sign off on the contribution and intend to publish the changes and commit email.

Publishing requires a named branch, configured Git user name and email, and an authenticated GitHub CLI account with push access. The fetch and push URLs for `origin` must identify the same github.com repository. Orvia uses GitHub CLI credentials over HTTPS and requires the remote base to match the recorded commit. Repository browsing is independent of this action.

**Push and create draft PR** creates a signed-off commit in a temporary repository, pushes a new `orvia/<run-id>` branch and requests a draft PR. The original checkout stays staged. Local rollback leaves GitHub unchanged. Orvia records one publication per run. If the request is interrupted or the PR is unconfirmed, check the remote branch and existing PRs on GitHub before opening one manually. Orvia never merges these drafts.

### Export a reviewed patch

In Electron, open **Runs → Review patch → Export patch** and choose a new file ending in `.patch`. Save outside the original repository. Orvia checks this location when the run has source metadata. For older runs without that metadata, choose a separate folder yourself.

Export works with complete UTF-8 previews, including patches you have yet to verify. It saves only the diff, without check reports. Orvia checks the preview again after the Save dialog closes and refuses to overwrite existing files. If the patch changed, reload and review it again. Export never runs an agent or applies changes.

From the intended checkout, run `git apply --check /path/to/change.patch` to check whether the patch applies cleanly. Review the verification results separately before applying it.

### Desktop repository verification

For other complete diffs with recorded source details, choose **Verify repository**. Use this only with trusted Node projects and patches. Prepare Docker with `docker pull node:24-bookworm-slim` and install the project's dependencies locally first. The root `package.json` needs a `test` script. Orvia runs `typecheck` first when present and requires it for TypeScript projects.

Orvia applies the patch to a temporary copy of the recorded commit. Each script runs via `node --run` in a fresh network-disabled container. The current local `node_modules` is mounted read-only, so use dependencies matching the saved commit and compatible with Linux and Node 24. Orvia skips patches that change root package metadata, dependency locks or TypeScript configuration. A pass reflects the project's own scripts, which can include tests modified by the patch. Review those changes before relying on the result. The CLI's automatic verification remains specific to the sample cart.

#### Run your repository’s browser suite

For a trusted Node repository using the e2e web runner, add `"test:e2e": "e2e run --trace on --no-cache"` to the root `package.json` and commit it before capturing a patch. Use `e2e@0.26.1` and `@e2e-dev/web@0.17.2` with the Chromium version in the image built by `pnpm prepare:cart`. Install matching Linux dependencies locally. The app and tests must work over loopback without external services.

**Verify repository** runs the suite after the project checks if the recorded commit defines `test:e2e`. The browser stage requires a completed deterministic e2e report with zero model calls. Review the failure and up to two available PNG screenshots from the latest run beside the diff. Results from before this verification policy, or from a different patch, require a fresh check before application.

### Workspace shortcuts

Press **Ctrl K** (or **⌘ K**) to search across projects, tasks, branches, issues and PRs. Press **N** for a new task or **?** for shortcuts. Settings includes a light theme and a reset for the sample workspace. Inbox and browser-preview Analytics reflect the sample records. Agents lets you pick a default for new tasks.

To test the production UI, install Chromium once with `pnpm exec playwright install chromium` and run `pnpm test:ui`. This starts a local preview on port 4198 for the browser tests.

Run `pnpm test:desktop` in a graphical session to test the built Electron app. Playwright supplies folder dialog responses, uses an isolated CLI search path and simulates the browser and token response for OAuth. Run `pnpm test:auth` to exercise email signup, invalid code recovery, session reload, optional setup and sign-out against the local Docker stack. Stop the stack with `pnpm auth:stop`.

## Run the offline demo

The `demo` command replays a recorded cart fix. The router uses the recorded access results and prints the matching patch, screenshot paths and original usage. After installation this needs no network, credentials or Docker and writes no history.

Add `--verify` after [preparing the Docker image](#verify-the-sample-cart) to check the same patch again. This creates a separate simulated run, excluded from live usage.

To save a prewritten patch without replaying the routing decision, run the fixture directly.

```bash
pnpm orvia run --fixture reference "Keep removed cart items out after reload"
```

Choose exactly one `--fixture` value. It determines which prewritten patch you get, regardless of the description.

| Fixture | What happens after removing an item |
| --- | --- |
| `reference` | The cart saves the remaining items. The removed item stays gone after reload. |
| `incomplete` | The item disappears from the current view and returns after reload. |

## Routing rules

Preview the decision from a clean repository with a commit. Omit `--repo` on a dry run to inspect the current directory.

```bash
pnpm orvia run --dry-run --repo /path/to/sample "Fix cart removals after reload"
```

A dry run checks access, shows the choice and limits, and lists up to six tracked paths. It makes no model calls and writes no Orvia history. Account checks can contact the provider. Install ripgrep (`rg`) for content matching. Without it Orvia ranks filenames alone. The prompt includes the selected paths. The agent can still read other files.

A dry run prints a **Plan ID**. To require the same plan, replace `--dry-run` with `--expect-plan <id>` and keep the other arguments unchanged. This checks the task, repository path, branch, commit, provider decision, selected context paths and limits. The ID does not reserve quota or freeze files.

Remove `--dry-run` to launch the selected provider. A live run requires `--repo` and can consume your account allowance. Add `--provider codex`, `--provider claude` or `--provider gemini` to request a specific agent.

Orvia checks the source commit again before launching an agent. If HEAD changed while routing, the run stops. Each invocation makes a fresh decision, so a preview does not reserve a provider or quota.

The local router recognizes `ui`, `logic`, `docs` and `mixed` from task wording. An explicit provider takes priority. An unavailable explicit choice stops the run. Otherwise Orvia tries the category preference, then the project default. When neither applies, Orvia uses the first eligible provider in local order by default.

At that last step, `advisory` mode shows [recommendations from local history](docs/routing.md) while keeping your order. Use `--routing history` to let a recommendation change the choice, or `--routing rules` to skip the comparison. A recommendation requires at least ten comparable verified outcomes per eligible provider and a clear advantage. A flag overrides your local setting for one invocation.

```bash
pnpm orvia run --dry-run --routing history --repo /path/to/sample "Fix cart removals after reload"
```

Optional `~/.orvia/config.json` settings apply across repositories. The `order` list enables only the providers you name. Remove entries from `quotaBlocked` when their allowance resets.

```json
{
  "order": ["codex", "claude", "gemini"],
  "routing": "advisory",
  "preferences": { "ui": "claude", "logic": "codex", "docs": "gemini" },
  "quotaBlocked": []
}
```

A repository can set `{ "defaultProvider": "codex" }` in `.orvia.json` at its root. A project default cannot enable a locally disabled provider.

## Provider access

See the [provider validation report](docs/integrations.md) for observed versions, tasks, checks and known limitations.

| Provider | Eligibility check | Validation |
| --- | --- | --- |
| `codex` | `codex login status` reports a ChatGPT login. | Live-verified with routing and Docker checks. |
| `claude` | [Claude Code account status](https://code.claude.com/docs/en/cli-reference) reports a signed-in first-party Claude account. | Fixture-tested. Live check blocked by signed-out account. |
| `gemini` | [Antigravity usage](https://antigravity.google/docs/cli/commands/usage/) returns a successful account report. Orvia selects the first listed Gemini model excluding orchestrators and pins it for [headless execution](https://antigravity.google/docs/cli/headless/). | Live-verified on the cart sample with `agy` 1.6.4. |

The default order is Codex, Claude Code, then Gemini. All three adapters target file editing. The Gemini adapter uses `agy`, independently of the standalone Gemini CLI. The usage and model lookups each have a 15-second timeout. For focused edits, name the target file and ask Gemini to use built-in file tools. Shell commands may need approval that headless runs cannot provide. Older CLI versions or unexpected login formats can leave a provider unavailable. A local quota block can exclude an account even when a CLI cannot report its balance.

Each agent runs with a restricted environment. Orvia does not forward provider API keys. Check your account's usage and billing settings before a live run. Token counts come from each CLI's input and output fields. Caching and reasoning may be counted differently by provider.

## Run Codex on a trusted sample

Use a separate local Git repository with a clean working tree and at least one commit. Sign in through `codex login` with ChatGPT. Check `codex login status` before running this example. Replace the sample path with your repository root.

```bash
pnpm orvia run --provider codex --repo /path/to/sample "Fix cart removals after reload"
```

This command sends a task to Codex and can consume your allowance. Orvia requires a detected ChatGPT login, blocks API key logins and omits API keys from the child environment. It launches one `codex exec` process with no automatic retry or fallback. The CLI may make multiple model requests. Keep secrets out of task descriptions and repositories.

- Use Ctrl+C during execution to cancel the agent process group. The default agent timeout is 300 seconds. Set `--timeout` to a whole number from 1 to 300 to shorten it.
- Orvia copies the current commit into a temporary repository without a remote. Ignored files and installed dependencies stay behind. The agent runs locally with workspace-write permissions. This is intended for trusted samples.
- Orvia reads [structured Codex events](https://developers.openai.com/codex/noninteractive/) and requires a completed turn, a successful exit and a nonempty diff. It discards the event stream and diagnostics.
- Missing token counts stay unknown. A reported quota error stops execution without launching a second agent.
- The patch includes tracked edits, deletions and new non-ignored files. Git output and agent output each have a 16 MiB limit. Orvia removes the temporary copy on completion or handled failure.

## Review a run

The CLI prints a run ID and provider before live execution. A captured patch has a path and verification status. Review the file with `cat` using the printed path. To check whether a live patch applies without changing the source, use `git -C /path/to/sample apply --check /path/to/changes.patch`.

By default, Orvia saves the patch and reports **Verification: not run**. Add `--verify` to check the sample cart immediately, or use the run ID to check it later. Review the patch before applying it.

Orvia permits one active run or verification per home. It records the selected provider and attempt before launching the CLI. A timeout, cancellation, quota stop or failed turn keeps its own outcome. Orvia writes a complete patch before publishing its path. After a crash, use `verify --run <run-id>` to recover a saved patch without repeating the agent call.

Orvia needs an absolute home directory. Keep home and temporary directories outside the source repository.

- `~/.orvia/history.sqlite` stores the run ID, timestamp, task description, provider, mode, verification status and patch path. The `run_routes` table records the category, selection reason, initial paths, pinned model and first-attempt token counts when available.
- On first use, existing runs become first attempts. New checks, outcomes, durations and evidence directories are stored for each verification. Earlier screenshots stay on disk.
- `~/.orvia/runs/<run-id>/changes.patch` is relative to the selected repository root for live runs or `fixtures/cart/` for simulated runs.

## Inspect history and usage

```bash
pnpm orvia status
pnpm orvia usage
```

Add `--run <run-id>` to either command to inspect one run. Neither command launches a provider. Status shows the latest run, its attempts and their most recent checks, plus up to nine earlier run IDs. It omits task descriptions and raw provider messages.

Usage groups live runs by provider and task category. It counts each verified run once and reports attempt time separately from verification time. A partial total lists how many attempts lack that metric. A reported zero is preserved. Older runs can lack routing, timing or usage data. Billed amounts, cost estimates and remaining quota are unknown.

## Verify the sample cart

Build the evaluator image once with Docker running. Building downloads dependencies and Chromium. Repeat the build after changing the evaluator or the sample UI.

```bash
pnpm prepare:cart
pnpm orvia verify --fixture reference
```

The verifier uses fixed browser actions and makes zero model calls. The baseline and incomplete patch both pass the logic checks because they return the correct list immediately. Reloading the page reveals what was actually saved.

| Command | Expected result |
| --- | --- |
| `pnpm orvia verify --fixture baseline` | Fails when the notebook returns after reload. |
| `pnpm orvia verify --fixture incomplete` | Fails the same assertion. |
| `pnpm orvia verify --fixture reference` | Two pens remain at $2.00 after reload. Removing the final item and reloading leaves an empty cart at $0.00. |
| `pnpm orvia verify --run <run-id>` | Checks the saved patch against the original sample without launching a coding agent. |

Use `pnpm orvia run --verify --fixture reference "Fix cart persistence"` to capture and check a patch together. For a live run, add `--verify` to the [trusted sample command](#run-codex-on-a-trusted-sample). The sample repository must contain an unchanged copy of `fixtures/cart/cart.ts` at its root. Only live agent invocations can consume provider quota.

Each verification writes a fresh `~/.orvia/runs/<run-id>/verification-*/report.json` and saves available PNG screenshots alongside it. SQLite records the latest verdict. A passing check exits with code 0. A rejected patch or failed test exits with code 1. Unavailable infrastructure such as a missing image or browser exits with code 2. Fix the environment and retry with `verify --run` to reuse the patch.

## Allow one repair

For a trusted sample cart, `--repair` includes verification and permits **one more invocation of the same provider**. Both attempts can consume account allowance. Preview the limits before removing `--dry-run`.

```bash
pnpm orvia run --dry-run --repair --repo /path/to/sample "Keep removed cart items out after reload"
```

Orvia sends the failed check, a short source excerpt and the current patch to the original provider. The second checkout starts with that patch applied. Both `changes.patch` and `repair.patch` are complete diffs against the same source commit. Review or apply just one. If the repair stops before capturing a patch, the original remains available. `verify --run` checks the most recent captured patch and never requests a repair.

- Only an in-scope patch with a failed code check and diagnostic can trigger repair. Patches over 16 KiB remain reviewable but skip repair to bound prompt size.
- Access and local quota blocks are checked again. Infrastructure failures, cancellation, timeout and provider errors stop the run. Duplicate repair requests are rejected.
- The run budget is ten minutes including checks. Each invocation is limited to the smaller of `--timeout` and the remaining budget after reserving two minutes for verification. Cleanup can take additional time. These controls limit time and invocations. They cannot guarantee a token or currency ceiling.

## Development checks

Run `pnpm test:cart` after preparing the Docker image to reproduce both expected failures and verify the reference twice. Run `pnpm test:recovery` to exercise the default path, one repair, timeout and interrupted patch capture with a stand-in coding CLI and real browser checks. Both tests use temporary history. See the [redacted cart demo report](docs/cart-demo.md).

The image includes strict TypeScript checks, two logic tests and two [e2e](https://e2e.com/docs) browser tests with fixed locators. The separate evaluator dependency lock keeps the offline CLI installation small.

The cart evaluator accepts one text patch up to 1 MiB that edits only `cart.ts` relative to the sample root. Orvia starts from a fresh copy of the original cart, applies the patch to a temporary Git index and checks the path and file mode before checkout. This keeps the tests, browser harness and commands under evaluator control.

Each stage runs in a separate disposable container with external networking disabled, a read-only filesystem, temporary scratch space, two CPUs, 1 GiB of memory and a 256-process limit. Only the candidate file is mounted, read-only. A two-minute deadline covers the checks. A failed type check skips both dependent checks. Missing evidence or an unavailable tool cannot produce a pass.

To reproduce the sample bug locally, run `node evaluators/cart/server.ts` and open `http://127.0.0.1:4271` in a fresh browser profile. Remove the notebook and reload. The buggy cart saves the previous list, so the notebook returns.

Run `pnpm test tests/integrations.test.ts` to exercise the Claude Code and Gemini adapters with stand-ins. These tests inspect an empty-cart UI patch, run quantity boundary checks and switch providers explicitly after a simulated quota stop. Their temporary histories are discarded.

Run `pnpm typecheck` and `pnpm test` with Git installed. Tests use temporary repositories and a stand-in CLI, so they require no provider account. Cart tests apply both saved patches and reload from in-memory storage. The original cart deliberately saves the old item list. Only the reference patch keeps removed items gone after reload, including the final item.

## Feedback

When would you switch agents after a failed fix? [Open an issue](https://github.com/Asheesh7298/orvia/issues) with a task you tried, what went wrong and what helped.

To submit a pull request, see [the contribution guide](CONTRIBUTING.md).

## License

Copyright © 2026 Asheesh Kumar.

Orvia is licensed under the [Apache License, Version 2.0](LICENSE).
