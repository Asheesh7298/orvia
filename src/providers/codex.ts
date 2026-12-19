import { spawnSync } from "node:child_process";
import { capturePatch } from "../runner/checkout.ts";
import { runCommand } from "../runner/process.ts";
import type { Provider } from "../types.ts";

const chatGptLogin = "ChatGPT login detected, quota unverified";

// Use the CLI's own login. Never inherit API keys or provider overrides.
function codexEnv() {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "HOME", "CODEX_HOME", "LANG", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

export function codexAccess() {
  const result = spawnSync("codex", ["login", "status"], {
    env: codexEnv(), encoding: "utf8", timeout: 3000, killSignal: "SIGKILL",
    maxBuffer: 16 * 1024, stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error && "code" in result.error && result.error.code === "ENOENT") return "missing";
  const output = [result.stdout, result.stderr].join("\n").trim();
  if (result.status === 0 && /^Logged in using ChatGPT$/im.test(output)) {
    return chatGptLogin;
  }
  if (/not logged in/i.test(output)) return "signed out";
  if (/api key/i.test(output)) return "API key login blocked";
  return "access unverified";
}

export function checkTurn(stream: string) {
  let completed = false;
  for (const line of stream.split("\n")) {
    if (!line.trim()) continue;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      throw new Error("Invalid JSON from Codex.");
    }
    if (!event || typeof event !== "object" || !("type" in event) || typeof event.type !== "string") {
      throw new Error("Invalid event from Codex.");
    }
    if (event.type === "turn.failed" || event.type === "error") {
      throw new Error("Codex reported a failed turn.");
    }
    if (event.type === "turn.completed") completed = true;
  }
  if (!completed) throw new Error("Codex did not confirm a completed turn.");
}

export function codexProvider(repository: string, timeoutMs: number): Provider {
  return {
    async run(task) {
      const patch = await capturePatch(repository, async (cwd) => {
        const access = codexAccess();
        if (access !== chatGptLogin) {
          throw new Error(`Codex: ${access}. Check 'codex login status' and sign in with ChatGPT.`);
        }
        const events = await runCommand({
          executable: "codex",
          args: [
            "exec", "--json", "--ephemeral", "--ignore-user-config", "--no-subagents",
            "--sandbox", "workspace-write", "-",
          ],
          cwd, env: codexEnv(), timeoutMs,
          input: "Edit files in the current checkout to complete this task. Do not commit or push.\n" +
            task.description,
        });
        checkTurn(events);
      });
      return { provider: "codex", mode: "live", patch };
    },
  };
}
