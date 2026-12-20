import { blocked, failedTurn, jsonObject, probe, readUsage, runLive, type Adapter } from "./adapter.ts";
import type { Provider, Usage } from "../types.ts";

export function checkTurn(stream: string): Usage {
  let usage: Usage | undefined;
  for (const line of stream.split("\n")) {
    if (!line.trim()) continue;
    const event = jsonObject(line);
    if (typeof event.type !== "string") throw new Error("Invalid event from Codex.");
    if (event.type === "turn.failed" || event.type === "error") failedTurn("Codex", event);
    if (event.type === "turn.completed") usage = readUsage(event.usage);
  }
  if (!usage) throw new Error("Codex did not confirm a completed turn.");
  return usage;
}

export const codex: Adapter = {
  id: "codex",
  executable: "codex",
  detect() {
    const result = probe("codex", ["login", "status"]);
    if (result.missing) return blocked("missing");
    const output = [result.stdout, result.stderr].join("\n").trim();
    if (/api key/i.test(output)) return blocked("API key login blocked");
    if (/not logged in/i.test(output)) return blocked("signed out");
    if (result.ok && /^Logged in using ChatGPT$/im.test(output)) {
      return { eligible: true, reason: "ChatGPT login detected, quota unverified" };
    }
    return blocked("access unverified");
  },
  command(input) {
    return {
      args: ["exec", "--json", "--ephemeral", "--ignore-user-config", "--no-subagents",
        "--sandbox", "workspace-write", "-"],
      input,
    };
  },
  parse: checkTurn,
};

export function codexProvider(repository: string, timeoutMs: number): Provider {
  return { run: (task) => runLive(codex, codex.detect(), repository, timeoutMs, task, []) };
}
