# Using local history for routing

## What counts

The router reads at most the 20 newest comparable runs per eligible provider. Runs must be live, match the task category and recorded model selection, and have a final verification result of `passed` or `failed`. All attempts must have captured a patch. An unpinned model matches only other unpinned runs. Orvia cannot detect model changes behind an unpinned CLI.

Each run contributes one outcome. A repair adds another attempt and its reported usage. Rechecking a saved patch updates the outcome without increasing the sample size. Simulations, cancelled or incomplete attempts, quota stops, missing categories and unavailable checks contribute no routing evidence.

This sample is narrower than `pnpm orvia usage`, which reports all live attempts. A missing token or duration measurement makes the corresponding total unknown. The router reads local SQLite data without creating or migrating history. It does not read task descriptions or patch contents.
