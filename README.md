# Orvia

Orvia is a TypeScript CLI for choosing one coding agent per task and checking its work locally. The goal is to avoid duplicate attempts and give developers a patch they can review.

**Current status** — The offline demo works with saved patches. Live agents, routing and automatic verification are planned. [Read the architecture and implementation plan](ORVIA_PLAN.md).

## Check local tools

Run `pnpm orvia doctor` after installation to check Node.js, Git, Docker and coding CLIs. It checks Docker daemon access and Codex login status without sending a task. A detected login does not establish remaining quota.

## Run the offline demo

Use Node.js 24.12+ and pnpm 12.21.0 on Linux. Install dependencies once with `pnpm install --frozen-lockfile`. The demo then runs without network access, credentials or model calls.

```bash
pnpm orvia run --fixture reference "Keep removed cart items out after reload"
```

After saving both the patch and its history entry, the CLI prints a run ID, the simulated provider, verification status and the saved patch path. It leaves the checkout untouched. Read the patch with `cat` using the printed path.

The task description is recorded locally. Choose exactly one `--fixture` value. It determines which prewritten patch you get, regardless of the description.

| Fixture | What happens after removing an item |
| --- | --- |
| `reference` | The cart saves the remaining items. The removed item stays gone after reload. |
| `incomplete` | The item disappears from the current view and returns after reload. |

## Check the behavior

Run `pnpm typecheck` and `pnpm test` with Git installed. The tests apply each saved patch to a temporary copy of [the cart](fixtures/cart/cart.ts) and reload the cart from in-memory storage. The original cart deliberately saves the old item list. The tests also check that the reference patch keeps the cart empty after removing the final item and reloading.

The CLI only captures the patch, so each run reports **Verification: not run**. Browser checks will come later.

## Disposable checkouts

The Codex adapter checks for a ChatGPT login and runs `codex exec` in workspace-write mode. It sends the task on standard input and requires a completed JSON event and a successful exit. Orvia discards the event stream and diagnostics. Ctrl+C or a timeout stops the agent process group on Linux.

Live edits require a clean Git repository root with a commit. Orvia copies the current commit into a temporary repository without a remote. Ignored files stay behind. The patch includes tracked edits, deletions and new non-ignored files. Orvia removes the temporary copy on completion or handled failure.

## Local files

Orvia needs an absolute home directory. An empty or relative `HOME` stops the run before Orvia writes any files.

- `~/.orvia/history.sqlite` stores the run ID, timestamp, task description, provider, mode, verification status and patch path.
- `~/.orvia/runs/<run-id>/changes.patch` contains the patch relative to `fixtures/cart/`.

## Feedback

When would you switch agents after a failed fix? [Open an issue](https://github.com/Asheesh7298/orvia/issues) with a task you tried, what went wrong and what helped.
