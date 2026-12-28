import { blocked, failedTurn, jsonObject, probe, readUsage, type Adapter } from "./adapter.ts";
import { quotaError } from "../runner/process.ts";

// Account and model lookups both contact Google and can take several seconds.
const lookupTimeout = 15_000;

// Antigravity's usage command checks the account without sending a prompt.
export const gemini: Adapter = {
  id: "gemini",
  executable: "agy",
  detect() {
    const result = probe("agy", ["usage", "--json"], lookupTimeout);
    if (result.missing) return blocked("Antigravity (agy) missing");
    if (!result.ok) {
      return blocked(quotaError(result.stderr + result.stdout) ? "quota exhausted" : "agy usage unavailable");
    }
    let report;
    try {
      report = jsonObject(result.stdout);
    } catch {
      return blocked("access unverified");
    }
    if (report.status !== "SUCCESS" || typeof report.response !== "string" || !report.response.trim()) {
      return blocked("Antigravity account unverified");
    }
    const lines = report.response.split("\n").filter((line) => /gemini/i.test(line));
    if (lines.some((line) => /(?:^|[^0-9.])0(?:\.0+)?(?:%| left)|exhausted/i.test(line))) return blocked("quota exhausted");

    const models = probe("agy", ["models"], lookupTimeout);
    const model = models.stdout.match(/^\s*(gemini-(?!.*orchestrator)[a-z0-9.-]+)(?:\s|$)/im)?.[1];
    if (!models.ok || !model) return blocked("no available Gemini model in agy models");
    return { eligible: true, model, reason: `Antigravity account detected (${model}), quota unverified` };
  },
  command(prompt, access) {
    if (!access.model) throw new Error("Missing Antigravity model.");
    return {
      args: ["--input-format", "stream-json", "--output-format", "stream-json",
        "--mode", "accept-edits", "--model", access.model],
      input: JSON.stringify({ event: "user", message: { content: prompt } }) + "\n",
    };
  },
  parse(stream) {
    let usage;
    for (const line of stream.split("\n")) {
      if (!line.trim()) continue;
      const event = jsonObject(line);
      if (typeof event.event !== "string") throw new Error("Invalid Antigravity event.");
      if (event.event === "error") failedTurn("Antigravity", event);
      if (event.event !== "result") continue;
      const result = event.result;
      if (!result || typeof result !== "object" || !("status" in result) || result.status !== "SUCCESS") {
        failedTurn("Antigravity", event);
      }
      usage = readUsage("usage" in result ? result.usage : undefined);
    }
    if (!usage) throw new Error("Missing Antigravity result.");
    return usage;
  },
};
