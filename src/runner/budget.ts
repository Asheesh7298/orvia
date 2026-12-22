import { AgentStop } from "./process.ts";

export const runLimit = 600_000;
export const checkLimit = 120_000;

// Reserve a full verification window before spending another agent invocation.
export function agentTime(timeout: number, deadline: number, now = performance.now()) {
  const available = Math.floor(deadline - now - checkLimit);
  if (available < 1000) throw new AgentStop("timeout", "Insufficient time left for an agent and verification.");
  return Math.min(timeout, available);
}
