# Provider validation

These results describe one Linux installation. Run `pnpm orvia doctor` for the versions and access available on your machine.

| Adapter | CLI and access observed | Result | Exercise and checks |
| --- | --- | --- | --- |
| Codex | `codex` 0.179.0, ChatGPT login detected, remaining quota unknown | Live-verified | The router selected one CLI for cart persistence. The patch applied cleanly, passed TypeScript, two logic tests and two Chromium tests. |
| Claude Code | `claude` 2.1.335, signed out | Fixture-tested, live blocked | The explicit dry run stopped. A stand-in changed the empty-cart message in `index.html`. The test applied the patch in a copy and checked the text and hidden state. |
| Gemini via Antigravity | `agy` 1.6.4, Google OAuth, `gemini-helium-high` | Live-verified | The cart persistence fix passed patch application, TypeScript, logic and browser checks. |

The Gemini adapter requires Antigravity. The standalone Gemini CLI cannot supply this adapter. The UI and quantity exercises test routing, CLI messages, patch capture and the resulting changes using scripted responses. They do not establish live model quality. The built-in Docker verifier covers the standalone cart persistence sample only.

## Gemini live check

The initial access checks exceeded three seconds, even though Google OAuth was active. Orvia now allows up to 15 seconds each for `agy usage --json` and `agy models`. Both the CLI and Electron detected the account.

The first live task produced no patch after a shell command needed approval. A separate task explicitly requested built-in file tools, named `cart.ts` and left testing to Orvia. Gemini saved the remaining items after removal. The source checkout stayed clean and the desktop review matched the passing report. This exercise used the CLI for execution and Electron for access and review.

## Inspect the Codex live result

The [redacted record](demo/run.json) contains the routing inputs, decision, verification results and reported usage. The captured diff matched the [reference patch](../evaluators/cart/reference.patch) byte for byte. Chromium recorded [the remaining pens](demo/after-reload.png) and [the empty cart](demo/last-item.png). The original Git checkout stayed clean.

The coding CLI reported 34,570 input tokens and 314 output tokens across one invocation. The browser checks made zero model calls. Billing, remaining allowance and the number of model requests inside the coding CLI are unknown. This sample cannot establish a provider ranking.

## Reproduce the adapter checks

Run `pnpm test tests/integrations.test.ts` to exercise both scripted adapters in temporary repositories. These tests use separate home directories. Their attempted calls and synthetic token counts never enter your personal usage history.

A simulated quota error ended the first run after one invocation, without a patch or fallback. The next run explicitly selected a different provider. Each run had a distinct ID and the original quota outcome remained in history.

To preview a switch yourself, substitute the path to a trusted, clean repository and choose an eligible provider.

```bash
pnpm orvia run --dry-run --repo /path/to/sample --provider gemini "Fix the quantity boundary"
```

The preview can probe account access but does not submit a task. Removing `--dry-run` starts a new run and can consume account allowance. Review the earlier run with `pnpm orvia status --run <run-id>`. If a patch already exists and only the checks failed to start, reuse it with `pnpm orvia verify --run <run-id>` instead.
