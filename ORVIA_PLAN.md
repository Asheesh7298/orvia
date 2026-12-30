# Orvia — Architecture and implementation plan

Orvia is a local TypeScript CLI that chooses one coding agent for a task, verifies the resulting patch and records the outcome. The main question for the demo is whether a developer can get a verified fix with one agent invocation.

**Development setup** — Use a Linux development machine, a trusted sample repository and at least one authenticated coding CLI. Use offline fixtures while live access is unavailable.

## What ships

- A CLI with `doctor`, `demo`, `run --dry-run`, `run`, `verify`, `status` and `usage` commands.
- A local router that explains its choice before spending quota. Each task goes to one provider.
- Adapters for Codex, Claude Code and Gemini through Antigravity. Prioritize one complete live path, then validate the others as access permits.
- A disposable working copy, a reviewable patch and automatic checks selected from the changed files.
- SQLite history for provider decisions, checks, elapsed time, retry counts and available usage.
- A small TypeScript shopping cart with a reproducible bug and an independent browser test using [e2e](https://github.com/e2e-inc/e2e).

## First user journey

A shopper removes an item, refreshes the page and sees the item return. After preparing the Docker image, run these commands from Orvia with a trusted sample repository. The live command can use provider allowance.

```bash
pnpm orvia doctor
pnpm orvia run --dry-run --repo /path/to/sample --verify "Keep removed cart items out after reload"
pnpm orvia run --repo /path/to/sample --verify "Keep removed cart items out after reload"
pnpm orvia status
pnpm orvia usage
```

The dry run shows available providers, the chosen agent, its selection reason, initial context and limits. A live run returns a patch, verification evidence and usage. The developer reviews the patch before applying it. Capture and verification leave the original checkout untouched. Desktop application requires separate approval.

## Implementation and acceptance criteria

### Build the offline path

**Implemented** — [Run the offline demo](README.md#run-the-offline-demo) with either saved cart patch. The CLI records each run as simulated and saves the patch for optional verification.

- Set up pnpm, Node.js, strict TypeScript, Zod and Vitest. Use Node's built-in CLI argument parsing and a SQLite binding compatible with the installed runtime.
- Create a minimal cart fixture with a persistence bug. Save a reference patch and an incomplete patch that only hides the item.
- Define task, provider, attempt and verification result types. Implement a fixture provider that returns saved patches. Label simulated runs in storage and output.

**Done when** one command runs the fixture provider, saves a patch and shows a run ID without credentials or network access.

### Connect one live coding agent

**Implemented** — [Run Codex on a trusted sample](README.md#run-codex-on-a-trusted-sample) with an explicit repository root. A live run on a clean copy of the cart produced the reference fix and left the source unchanged. The cancellation test uses a stand-in CLI with a child process. The saved live patch also passed the cart verifier.

- Implement `doctor` to detect Git, Docker, Node and installed agent CLIs. Report missing or unverified access separately.
- Create a disposable checkout from the current commit. Require a clean source tree for the MVP. Capture modifications, deletions and new files. Keep artifacts outside the checkout.
- Wrap [Codex structured execution](https://developers.openai.com/blog/eval-skills) using Node child processes with argument arrays, a timeout and cancellation. If another provider is already authenticated, start with that adapter.
- Keep provider authentication in its supported CLI flow. Exclude credentials and raw transcripts from reports.

**Done when** one configured agent can produce a real patch, cancellation stops the process and the source repository stays clean. Record any account blocker and continue offline.

### Route to one provider

**Implemented** — [Preview a decision](README.md#routing-rules) with `--dry-run`. Live runs require an explicit `--repo`. Routing and one-agent execution are covered by offline tests. Codex and Gemini passed live cart verification. Claude Code still needs live validation.

- Add thin adapters for [Claude Code](https://code.claude.com/docs/en/cli-reference) and [Gemini via Antigravity](https://antigravity.google/docs/cli/headless/). Use the same provider contract for detection, execution and usage parsing.
- Implement the routing rules below. Use file paths and ripgrep matches to assemble a short context summary. Show the selected paths in the dry run.
- Test provider selection with fake CLI events, including missing usage, malformed output, unavailable providers and an exhausted quota.

**Done when** a dry run makes zero model calls, a normal run starts exactly one adapter and an unavailable requested provider produces a clear reason.

### Verify the patch

**Implemented** — [Verify a fixture or saved run](README.md#verify-the-sample-cart) in Docker. The baseline and incomplete fix failed after reload. The reference patch passed twice with zero model calls. Browser screenshots and assertions are stored with the run.

- Apply the patch to a fresh checkout. Reject out-of-scope paths and changes to evaluator-owned checks. Keep the test commands under Orvia's control.
- Run the sample app and verification in disposable Docker environments with resource limits, no host credentials and no external network during checks. Use a prepared image with dependencies and browser binaries.
- Run type checks and Vitest for cart logic. Add an e2e test with fixed locators and assertions. Remove one of two items, reload, check the remaining quantity and total, then remove the final item and confirm the empty state.
- Save the failed assertion and browser evidence. Distinguish an unavailable browser from an application failure.

**Done when** the baseline and incomplete fix fail the reload check, the reference patch passes twice and verification requires zero model calls.

### Add recovery, history and spending controls

**Implemented** — [Inspect attempts and usage](README.md#inspect-history-and-usage), resume verification or [opt into one repair](README.md#allow-one-repair). The [redacted cart demo](docs/cart-demo.md) covers a saved live fix, an incomplete fix and a stopped run. Repair and cancellation used a stand-in coding CLI.

- Save runs, attempts, checks and usage in SQLite. Implement `status` and `usage`. Keep patch files and screenshots in a per-run directory.
- Add an optional single repair attempt. Supply the current patch, the failed assertion and relevant lines. Check the remaining budget before launching it.
- Test cancellation, timeouts, missing metrics, duplicate retry requests and a crash after patch capture. Resume verification from the saved patch.
- Run the complete cart demo and save a redacted report.

**MVP gate** — Demonstrate a verified live fix with one provider, a rejected incomplete fix and a stopped run. Confirm the default path never starts a second agent. If live access is blocked, mark the demo as simulated and keep live verification pending.

### Validate integrations and prepare the demo

**Implemented** — [Replay the recorded run](docs/demo/README.md) with `pnpm orvia demo`. Codex and Gemini passed live verification. Claude Code passed stand-in exercises with live access blocked. The [validation report](docs/integrations.md) records versions, access and the explicit provider switch after a simulated quota stop.

- Exercise each available adapter on a different small task. Use cart persistence, an empty-state UI change and a quantity boundary fix. Record the exact CLI version, authentication outcome and checks for each.
- Confirm that a quota error stops cleanly and that a developer can explicitly select a different provider for a subsequent attempt.
- Document setup, supported providers and known limitations. Prepare a three-minute demonstration showing the routing decision, patch, browser evidence and usage summary.

**Release gate** — A fresh checkout can run the offline demo. Each provider is marked live-verified, fixture-tested or blocked. Only live runs count toward performance history.

### Improve routing with historical usage data

**Implemented** — [Local history routing](docs/routing.md) compares recent verified outcomes and usage per fix. Advice is on by default. Only an explicit opt-in lets history change the fallback provider.

**Acceptance check** — Run `pnpm test:routing` for a synthetic comparison against configured order on held-out tasks. The CLI tests cover sparse data, user overrides, unavailable history and a single agent launch. Real-world performance remains unmeasured.

### Desktop UI preview

**Implemented** — [Explore the sample workspace](README.md#desktop-ui-preview) with `pnpm dev`. Start with active tasks and open PRs, switch between project boards, and inspect a sample patch alongside a conversation, terminal output and checks.

The React renderer keeps demo state in session storage. The browser preview runs independently of Electron.

**Acceptance check** — `pnpm test:ui` builds the renderer and exercises project and task creation, review, bookmarks, navigation, keyboard shortcuts, preferences and mobile layouts in Chromium.

### Desktop shell

Run `pnpm desktop` to build and load the same React workspace in Electron. A sandboxed preload exposes typed requests to the local workspace. The main process opens the native directory picker and runs the existing CLI access checks in a worker. React receives the chosen folder and provider status summaries. Sample workspaces support simulated reviews. The separate live launch flow below uses the CLI.

**Acceptance check** — `pnpm test:desktop` exercises the renderer boundary, folder selection, cancellation, duplicate detection and access refresh. `pnpm test:ui` checks that native controls stay out of the browser preview.

### Accounts and connections

Use [local email codes](README.md#local-account-testing) or configure hosted Supabase Auth for email, GitHub and Google. The desktop app opens OAuth in the system browser. Electron keeps tokens in memory and returns a profile to the workspace. Sign-out clears the session’s demo data.

Users can continue straight to the workspace or check their local coding CLI accounts. Settings includes the same optional checks.

### Read-only GitHub access

Use the local GitHub CLI account independently of Orvia sign-in. The desktop process runs fixed GraphQL queries for repository names, issues and pull requests. It checks repository IDs and the active GitHub login before returning results. It builds GitHub links from previously loaded items. Keep the connection and results in memory and clear them on disconnect or sign-out.

**Acceptance check** — `pnpm test:desktop` uses two repositories with the same PR number and branch. It checks pagination, open work, review and check status, links to the correct GitHub pages and disconnection. [Try it with a local CLI login](README.md#github-repositories).

### Desktop live task launch

**Implemented** — The New task dialog in Electron can run one selected coding agent against a trusted local repository. The main process shows the CLI dry run in a native confirmation dialog before starting the real run. The result includes the run ID and saved patch path.

**Acceptance check** — The Electron test cancels a preview, confirms a second request, and checks for exactly one stand-in agent invocation, a captured patch, and a clean source repository.

### Desktop run monitoring

**Implemented** — Open Runs to inspect recent local CLI outcomes, find a captured patch path and cancel the current desktop launch. A worker reads the latest attempt for each run from local history. The main process matches the requested ID to its own CLI child before signaling cancellation.

**Acceptance check** — Electron tests exercise a mismatched ID, cancellation, reload and history access from a fresh desktop process.

### Desktop patch review

**Implemented** — Open a captured run to inspect the saved Git diff, source repository, branch, base commit and latest checks for the captured attempt. The main process accepts a run ID and resolves the file through local history. Loading a patch uses a worker and leaves the checkout untouched.

**Acceptance check** — Electron tests open a captured patch in a fresh process, check the latest verification report, read older history without source metadata and exercise partial, missing and symlinked files.

### Linux desktop package

Build the [amd64 Debian package](README.md#linux-desktop-package) with `pnpm package:linux`. The application menu entry and terminal command launch the same packaged runtime.

**Acceptance check** — Extract the package outside the checkout and run the Electron workspace tests against its installed launcher. Confirm the bundled CLI captures a patch, supports cancellation, and opens saved reviews after a restart.

### Desktop sample verification

Open a captured sample cart diff and choose **Verify cart patch**. The worker checks that the patch matches the preview and uses the CLI verification lock, fixed Docker commands, and attempt history. Run `ORVIA_TEST_CART=1 pnpm test:desktop` with the prepared local image to exercise a failed browser check after an incomplete fix.

### Desktop repository verification

**Implemented** — Choose **Verify repository** on a complete saved patch for a trusted Node project. Orvia binds the preview to the run, attempt and source commit, applies the diff in a temporary checkout and runs project checks offline in Docker. The original repository stays untouched. See [setup and limitations](README.md#desktop-repository-verification).

**Acceptance check** — With the Node image available on Linux, run `pnpm test:repository` for passing tests, failed tests, type errors and rejected script changes. Run `ORVIA_TEST_REPOSITORY=1 pnpm test:desktop` to check retry after Docker is unavailable, recorded commit selection and saved results.

### Desktop verification history

**Implemented** — Review the ten most recent reports for the captured attempt, with check details, duration and a comparison to the displayed patch. Store a digest of the verification inputs with each new report in the same SQLite transaction. Keep legacy reports readable when no digest is available.

**Acceptance check** — Run `ORVIA_TEST_REPOSITORY=1 pnpm test:desktop`. Verify a patch, edit the saved diff, reload and confirm the previous verdict is marked as historical. Verify again and expand earlier checks to compare results without launching another agent.

### Desktop patch export

**Implemented** — Save a complete [reviewed patch](README.md#export-a-reviewed-patch) through the native Save dialog. Electron receives a run ID and preview digest from the renderer, resolves the destination through the dialog and checks the saved run again before creating the file.

**Acceptance check** — The Electron suite checks cancellation, partial previews, stale diffs, destinations inside the recorded checkout and existing files. Compare the exported bytes to the saved patch, run `git apply --check` and confirm a clean source checkout.

### Desktop patch application and rollback

**Implemented** — [Apply a verified patch](README.md#apply-or-roll-back-a-verified-patch) after a native confirmation. Recheck the preview and latest passing report under the task lock. Require the pinned checkout and a clean Git status before staging. Store the digest and staged tree in SQLite so a later confirmation can reverse the unchanged patch.

**Acceptance check** — Run `pnpm test` for Git conflicts, additions, deletions and protection of later edits. Run `ORVIA_TEST_REPOSITORY=1 pnpm test:desktop` for cancellation, a moved commit, staging, reload and rollback in a disposable repository.

### Desktop draft pull requests

**Implemented** — After staging a verified change, [review the publication](README.md#publish-a-draft-pull-request) and confirm in Electron. Build a signed-off commit from the reviewed tree, push a new branch and record the draft PR number. Keep local rollback independent from remote publication.

**Acceptance check** — Run `ORVIA_TEST_REPOSITORY=1 pnpm test:desktop`. The publishing test uses a temporary bare Git remote and a stand-in GitHub CLI. Check cancellation, commit parent and tree, sign-off, draft request and saved result after reload.

### Desktop automatic routing

**Implemented** — In **New task → Run on repository**, choose **Auto** to use the CLI router. Manual selection stays the default. Electron keeps the dry-run plan ID in the main process and passes it back on confirmation. The CLI checks the new decision against that ID before invoking a provider.

**Acceptance check** — Run `pnpm test:desktop`. Change the eligible provider order during confirmation. Approval of the previous choice and cancellation of a new preview must each launch zero agents. Confirming an unchanged preview must launch exactly one agent and leave the source clean.

### Desktop usage analytics

**Implemented** — [Analytics](README.md#desktop-usage-analytics) reads live usage for the local user through a dedicated worker. The CLI and desktop share one SQLite query. The renderer receives aggregate rows by agent and task type. The browser preview keeps its sample chart.

**Acceptance check** — Run `pnpm test:desktop`. Verify totals beyond the latest 20 runs, a repair, a simulated run, missing and zero token counts, filtering, and recovery from a failed history read.

### Desktop first-run setup

**Implemented** — **Check setup** reports Git, Docker and agent access in the live task form. Select a recent repository from local run history to reopen the routing preview. The desktop resolves the selected repository from history and uses the same clean-checkout and approval steps as a new repository.

**Acceptance check** — Run `pnpm test:desktop`. Exercise missing tools, an unavailable Docker daemon, saved repositories after reload, and blocking a dirty checkout. Cancel the reopened preview and confirm it starts no additional agent.

### Desktop tasks from GitHub issues

**Implemented** — Start a live draft from an open issue. Fetch the description on demand and confirm the selected local checkout and branch before launch. The CLI checks the checkout’s GitHub origin both times it evaluates the plan.

**Acceptance check** — Run `pnpm test:desktop`. Select an issue with the same number in two repositories, edit its description, reject a mismatched origin, cancel, and then change the origin during approval. Only an unchanged matching approval should launch one agent.

### Desktop browser verification for repositories

**Implemented** — For supported Node projects, **Verify repository** runs the saved commit’s `test:e2e` script after the project checks. The browser uses the prepared local Chromium image and the patched temporary checkout. The latest browser verdict, assertion detail and available screenshots appear in patch review. A passing report under the current policy is required to apply the patch.

**Acceptance check** — With both Docker images prepared, run `ORVIA_TEST_REPOSITORY_E2E=1 pnpm test:desktop`. The preferences fixture passes project tests but loses dark mode on reload. Review the screenshot and failed browser check, update the saved patch, and verify again without another agent call.

### Desktop developer pilot

The [pilot guide](docs/desktop-pilot.md) walks developers from installing the Linux preview to opening a draft PR on their own repository. The feedback form records where they stopped and whether they needed help. Participant sessions are pending.

**Done when** three developers have tried the workflow, at least two reach a draft PR without live help, and the most common blocker has been addressed.

## Execution flow

```mermaid
flowchart TD
    Task[User task] --> Context[Local file search and task rules]
    Context --> Router[Filter providers and choose one]
    Router --> Gate{Eligible provider and budget?}
    Gate -->|No| Stop[Explain blocker]
    Gate -->|Yes| Agent[Run one selected CLI]
    Agent --> Patch[Capture patch]
    Patch --> Verify[Select and run checks]
    Verify --> Result{Outcome}
    Result -->|Pass| Deliver[Show verified patch]
    Result -->|Code failure| Repair{Repair enabled and budget left?}
    Repair -->|Yes, once| Agent
    Repair -->|No| Review[Show evidence for review]
    Result -->|Infrastructure error| Pause[Save patch for verification retry]
    Deliver & Review & Pause & Stop --> History[SQLite history]
    History -. Comparable live outcomes .-> Router
```

## Routing and cost policy

1. Honor an explicit provider choice if eligible. If unavailable, explain the blocker.
2. Filter by installed CLI, configured access, required capabilities, known quota blocks and allowed billing method. Treat unknown quota as unknown.
3. Use local rules to classify UI, logic, documentation and mixed tasks. Choose the user's configured provider preference for that category, then the project default. If neither applies, use configured order unless the user enables history routing and a clear recommendation exists. Log the decision.
4. Start with one active task, a five-minute agent timeout, a two-minute verification timeout and zero automatic retries. With `--repair`, allow one additional attempt within a ten-minute total run deadline. Stop on quota or infrastructure errors. Switching providers requires explicit user choice.
5. Target ₹0 in additional paid services. Use supported personal access within available allowances. Disable paid API fallback by default. Live account eligibility and quotas need confirmation. Keep billed amounts, estimates and subscription usage separate. Display unavailable metrics as unknown.
6. Record each attempt. Show success counts and elapsed time per provider and task type. Keep history advisory until enough comparable runs exist. A small sample of different tasks cannot establish a provider ranking.

The context summary limits what Orvia sends initially. The selected CLI may read more files or make multiple model requests. Measure reported token usage separately from CLI launches. Enforce hard token limits only where the provider supports them.

## Selective verification

| Changed files | Required checks |
|---|---|
| Documentation only | Validate changed Markdown and local links |
| TypeScript logic | Type check and relevant Vitest tests |
| UI, styling or browser storage | Build and run affected e2e flows plus relevant logic checks |
| Shared configuration, dependencies or uncertain impact | Full sample suite |

A failed build blocks dependent checks. Show skipped checks explicitly. Missing required checks prevent a verified result. Keep the MVP limited to trusted sample repositories because the coding CLI runs locally and Docker isolates the verification step.

## Code layout

| Path | Owns |
|---|---|
| src/cli | Commands, flags and human-readable output |
| src/router | Provider eligibility, context selection and decision reasons |
| src/providers | Codex, Claude Code, Antigravity and fixture adapters |
| src/runner | Checkouts, patch capture, timeouts and repair limits |
| src/verify | Change classification, Docker execution and check results |
| src/storage | SQLite history and artifact references |
| fixtures/cart | Reproducible TypeScript application |
| evaluators/cart | Independent checks and reference patches |

## Extensions

- **Routing validation** — Evaluate recommendations on real held-out tasks with comparable verification. Track verified fixes, attempts per fix, elapsed time and known spend. Reserve repeated multi-provider comparisons for explicit experiments.
- **Context optimization** — Add Tree-sitter and dependency indexing if search results are too large or miss important dependencies.
- **Collaboration** — Split genuinely independent tasks across agents and verify the combined patch. Measure whether concurrency helps on the local machine.
- **Optional integrations** — Add Semgrep for policy checks, Langfuse for traces, ACP for compatible providers and Daytona for remote execution as needs arise. Consider a Next.js dashboard once the CLI report is stable.
