import { parentPort } from "node:worker_threads";
import { adapters } from "../../../src/providers/index.ts";
import type { ProviderId } from "../../../src/providers/adapter.ts";
import type { ProviderReport, ProviderStatus } from "../bridge.ts";

function check(id: ProviderId): ProviderStatus {
  try {
    const { eligible, reason } = adapters[id].detect();
    return { eligible, reason };
  } catch {
    return { eligible: false, reason: "access unverified" };
  }
}

parentPort!.postMessage({
  codex: check("codex"),
  claude: check("claude"),
  gemini: check("gemini"),
} satisfies ProviderReport);
