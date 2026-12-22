# Orvia cart verification report

A shopper removes the notebook from a cart containing two pens and one notebook. The total should remain $2.00 after reload. Removing the pens and reloading again should leave an empty cart at $0.00.

## Observed results

| Input | Provider invocations | Outcome |
| --- | --- | --- |
| Previously saved live patch | One original attempt, zero on recheck | TypeScript, both logic tests and both browser tests passed. |
| Unmodified cart and incomplete fixture | Zero | Both passed the logic tests. Chromium found one notebook removal button after reload when it expected zero. |
| Reference fixture and its saved patch | Zero | Both passed all checks. |
| Stand-in CLI with verification enabled | One | The incomplete patch failed after reload. Execution stopped. |
| Stand-in CLI with repair enabled | Two, same provider | The first patch failed. The second passed. Both retained their evidence. |
| Stand-in CLI with a one-second timeout | One | The attempt stopped with a timeout. No repair started. |

All completed browser checks reported zero model calls. The saved live run predates usage collection. Its original token counts, elapsed time and cost are unknown. The stand-in supplies synthetic token counts in a temporary home. These results do not measure provider performance.

## Recovery and limits

- An injected SQLite failure interrupted the update just after the completed patch was renamed. Rechecking the same run recovered the file and reproduced the failed browser assertion without another invocation.
- In a separate manual test, the CLI received SIGKILL after printing the reference fixture's patch path. A new CLI process verified the saved patch successfully.
- A cancellation test stopped a stand-in agent and its child. Concurrent launches, duplicate repair requests and a new local quota block prevented extra invocations.
- A missing Docker image or browser stops verification. A code failure can trigger one repair only when explicitly enabled.

## Reproduce without an account

From the repository root with Node.js, pnpm, Git and Docker installed, run the following commands. Initial installation and image preparation require network access.

```bash
pnpm install --frozen-lockfile
pnpm prepare:cart
pnpm test
pnpm test:cart
pnpm test:recovery
```

The integration suites use real containers and Chromium. The recovery suite uses a stand-in coding CLI and deletes its temporary history. To inspect a saved sample run in your own history, run `pnpm orvia verify --run <run-id>`, then `pnpm orvia status --run <run-id>` and `pnpm orvia usage --run <run-id>`.

This report omits local paths, run identifiers, account details, task prompts, patches and raw logs.
