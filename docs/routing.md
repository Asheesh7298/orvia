# Using local history for routing

## What counts

The router reads at most the 20 newest comparable runs per eligible provider. Runs must be live, match the task category and recorded model selection, and have a final verification result of `passed` or `failed`. All attempts must have captured a patch. An unpinned model matches only other unpinned runs. Orvia cannot detect model changes behind an unpinned CLI.

Each run contributes one outcome. A repair adds another attempt and its reported usage. Rechecking a saved patch updates the outcome without increasing the sample size. Simulations, cancelled or incomplete attempts, quota stops, missing categories and unavailable checks contribute no routing evidence.

This sample is narrower than `pnpm orvia usage`, which reports all live attempts. A missing token or duration measurement makes the corresponding total unknown. The router reads local SQLite data without creating or migrating history. It does not read task descriptions or patch contents.

## How a recommendation is made

A recommendation requires at least two eligible providers and ten comparable runs for **every** eligible provider. A candidate has to beat every alternative using these rules in order.

1. Prefer a verified rate at least 20 percentage points higher. For example, 9/10 beats 7/10. A smaller lead is inconclusive.
2. Only when rates are identical and positive, prefer at least 20% fewer attempts per verified fix.
3. Only when those attempt rates also match, prefer at least 20% fewer reported tokens per verified fix. Both totals must be complete.

Totals include unsuccessful runs. Divide by the number of verified fixes, including fixes made on a second attempt. For example, 12 total attempts and 8 fixes yield 1.5 attempts per fix. Elapsed time includes agent attempts and patch capture, excluding verification. It is shown for context only.

The thresholds are conservative heuristics. Task difficulty varies within a category, and providers can count tokens differently. Token totals do not establish billing or remaining quota. Nothing here measures a causal advantage.

## Inspect a decision

Use `pnpm orvia run --dry-run --routing history "Fix cart reload"` in a clean repository. An eligible explicit choice, category preference or repository default settles the decision before any comparison. Disabled and quota-blocked providers cannot receive a recommendation.

For each eligible provider, the comparison shows fixes over runs, attempts per fix, reported tokens per fix and attempt time per fix. A live selection based on history saves that evidence with its reason. Use `pnpm orvia status --run <id>` to inspect it later. Repairs stay with the original provider.

If the history read fails, the preview keeps the configured order. Live execution still needs writable history to record a run. Run `pnpm test tests/routing-cli.test.ts` to exercise these decisions with temporary databases and stand-in CLIs.

## Reproduce the offline comparison

Run `pnpm test:routing`. The script creates a temporary database, seeds synthetic histories, and freezes both policies' choices before scoring them on five separate tasks. It calls no providers. The scenarios include a reliability lead that reverses on the next task, a repair tie-breaker, a token tie-breaker and sparse history.

| Policy | Verified fixes | Attempts per fix | Total tokens | Attempt time | Spend |
| --- | ---: | ---: | ---: | ---: | --- |
| Configured order | 4/5 | 1.50 | 600 | 5,200 ms | Unknown |
| History enabled | 4/5 | 1.25 | 540 | 4,700 ms | Unknown |

These figures come from invented outcomes. They check the implementation and cannot establish real savings. In particular, the two policies fail on different tasks. Ordinary runs observe only the chosen provider's outcome. Orvia never sends a task to another provider to fill in a missing comparison.

History spans local repositories. The current verifier covers the cart fixture, so evidence is limited to tasks checked there. A small set of similar fixes may generalize poorly to another project. Use `--routing rules` to ignore that history.
