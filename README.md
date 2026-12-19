# Orvia

Orvia is a planned TypeScript CLI for choosing one coding agent per task and checking its work locally. The goal is to spend less time and quota on duplicate attempts while keeping the final patch easy to review.

**Status** — Planning. The CLI is still to come. [Read the six-day build plan](ORVIA_PLAN.md).

## First demo

A shopper removes an item from a cart, refreshes the page and sees it return. Orvia will explain which available agent it would use, run that agent in a disposable checkout and verify the fix with a browser test. The report will include the patch, check results and any usage data the agent provides.

The first integrations will target Codex, Claude Code and Gemini through Antigravity.

## Feedback

When would you switch agents after a failed fix? [Open an issue](https://github.com/Asheesh7298/orvia/issues) with a task you tried, what went wrong and what helped.
