import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentTime } from "../runner/budget.ts";
import type { Repair } from "../runner/repair.ts";
import { spawnSync } from "node:child_process";
import { z } from "zod";
import { capturePatch, type inspectSource } from "../runner/checkout.ts";
import { quotaError, runCommand } from "../runner/process.ts";
import type { Attempt, Task, Usage } from "../types.ts";

export const providerId = z.enum(["codex", "claude", "gemini"]);
export type ProviderId = z.infer<typeof providerId>;
export type Access = { eligible: boolean; reason: string; model?: string };

export type Adapter = {
  id: ProviderId;
  executable: string;
  detect(): Access;
  command(prompt: string, access: Access): { args: string[]; input: string };
  parse(output: string): Usage;
};

export const blocked = (reason: string): Access => ({ eligible: false, reason });

// Only forward variables needed by local CLI logins. API keys and endpoint overrides stay out.
function loginEnv(executable: string) {
  const env: NodeJS.ProcessEnv = {};
  const keys = ["PATH", "HOME", "LANG", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"];
  if (executable === "codex") keys.push("CODEX_HOME");
  if (executable === "claude") keys.push("CLAUDE_CONFIG_DIR");
  for (const key of keys) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

export function probe(executable: string, args: string[], timeout = 3000) {
  const result = spawnSync(executable, args, {
    env: loginEnv(executable), encoding: "utf8", timeout, killSignal: "SIGKILL",
    maxBuffer: 128 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    missing: result.error && "code" in result.error && result.error.code === "ENOENT",
    ok: !result.error && result.status === 0,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

const tokens = z.object({
  input_tokens: z.int().nonnegative().nullish(),
  output_tokens: z.int().nonnegative().nullish(),
}).nullish();

export function readUsage(value: unknown): Usage {
  const parsed = tokens.safeParse(value);
  if (!parsed.success) throw new Error("Invalid token counts from provider.");
  return { input: parsed.data?.input_tokens ?? null, output: parsed.data?.output_tokens ?? null };
}

export function jsonObject(line: string): Record<string, unknown> {
  try {
    const value = JSON.parse(line);
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // Never include raw provider output in an error.
  }
  throw new Error("Invalid JSON from provider.");
}

export function failedTurn(name: string, event: unknown): never {
  throw quotaError(JSON.stringify(event)) ?? new Error(`${name} reported a failed turn.`);
}

export type LiveOptions = {
  access: Access;
  repository: ReturnType<typeof inspectSource>;
  task: Task;
  paths: string[];
  timeout: number;
  deadline: number;
};

export async function runLive(
  adapter: Adapter, options: LiveOptions, onUsage: (usage: Usage) => void, repair?: Repair,
): Promise<Attempt> {
  const { access, repository, task, paths, timeout, deadline } = options;
  if (!access.eligible) throw new Error(`${adapter.id}: ${access.reason}`);
  const prompt = [
    "Edit files in the current checkout to complete this task. Do not commit or push.",
    ...(paths.length ? [`Suggested paths: ${JSON.stringify(paths)}`] : []),
    task.description,
    ...(repair ? [repair.prompt] : []),
  ].join("\n");

  let usage: Usage = { input: null, output: null };
  const patch = await capturePatch(repository.source, async (cwd) => {
    if (repair) writeFileSync(join(cwd, "cart.ts"), repair.source);
    const events = await runCommand({
      executable: adapter.executable, env: loginEnv(adapter.executable), cwd,
      timeoutMs: agentTime(timeout, deadline),
      ...adapter.command(prompt, access),
    });
    usage = adapter.parse(events);
    onUsage(usage);
  }, repository.base);
  return { provider: adapter.id, mode: "live", patch, usage };
}
