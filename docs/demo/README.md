# Orvia in three minutes

Show how a coding task moves from one routing decision to a patch the developer can review. This demo replays a recorded live run. It does not use the presenter's account.

## Before presenting

From a fresh checkout on Linux with Node.js 24.12+ and pnpm 12.21.0, install the locked dependencies.

~~~bash
git clone https://github.com/Asheesh7298/orvia.git
cd orvia
pnpm install --frozen-lockfile
pnpm orvia demo
~~~

The replay works offline after installation. Open the two screenshots below in tabs. For fresh browser checks, install Git and Docker, start the Docker daemon and build the evaluator with `pnpm prepare:cart` before presenting.

## 1. Show the bug and routing decision

**Allow 40 seconds.** Run `pnpm orvia demo`. Start with a shopper who removes a notebook. The page shows the correct total until they reload. Then the notebook comes back.

Point to the recorded access results. The router classified the request as logic and chose the first eligible provider, Codex. Claude Code was signed out and Antigravity was missing. Only one agent received the task. The replay runs the router on that saved information, so it needs no credentials.

## 2. Read the one-line fix

**Allow 35 seconds.** Point to the storage write in the [patch](../../evaluators/cart/reference.patch).

~~~diff
-  storage.setItem("cart", JSON.stringify(items));
+  storage.setItem("cart", JSON.stringify(remaining));
~~~

The function already returned the filtered list. Saving the original list brought the deleted item back after reload. The patch changes what the browser stores. Orvia captures the diff in a disposable checkout. The developer decides whether to apply it.

## 3. Show the browser evidence

**Allow 65 seconds.** With the evaluator image ready, run `pnpm orvia demo --verify`. It prints the replay first and labels the fresh Docker verification separately. Without Docker, use these recorded screenshots.

| After removing the notebook and reloading | After removing the pens and reloading |
| --- | --- |
| [![Two pens remain at $2.00](after-reload.png)](after-reload.png) | [![The cart is empty at $0.00](last-item.png)](last-item.png) |

The logic tests check the immediate result. The browser reloads from storage to check persistence. Both screenshots come from the recorded live patch. A fresh verification writes its own report and screenshots to the printed evidence directory.

For a failure example, run `pnpm orvia verify --fixture incomplete` with Docker. The logic checks pass, then Chromium finds the notebook again. Exit code 1 is expected.

## 4. Explain the cost boundary

**Allow 40 seconds.** Return to the usage lines. The original coding CLI reported 34,570 input and 314 output tokens in one attempt. One invocation may make several model calls. The browser checks used none. The CLI did not report a bill or remaining quota.

The replay adds no usage. With fresh verification, use the printed ID in `pnpm orvia status --run <run-id>` and `pnpm orvia usage --run <run-id>` to show that the new run is simulated and excluded from live totals.

A failed check stops by default. A developer can opt into one repair with the same provider. A quota error stops execution. A provider switch requires a new selection. See the [integration results](../integrations.md) and [recovery checks](../cart-demo.md).
