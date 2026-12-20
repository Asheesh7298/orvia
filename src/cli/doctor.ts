import { spawnSync } from "node:child_process";
import { adapters } from "../providers/index.ts";

export function doctor() {
  const lines = [`Node.js: installed (${process.version})`];
  for (const [label, command] of [
    ["Git", "git"],
    ["Docker", "docker"],
    ["Codex", "codex"],
    ["Claude Code", "claude"],
    ["Antigravity", "agy"],
    ["Gemini CLI", "gemini"],
  ] as const) {
    const version = spawnSync(command, ["--version"], {
      stdio: "ignore", timeout: 3000, killSignal: "SIGKILL",
    });
    if (version.error && "code" in version.error && version.error.code === "ENOENT") {
      lines.push(`${label}: missing`);
      continue;
    }
    if (version.status !== 0) {
      lines.push(`${label}: version check failed`);
      continue;
    }

    let access = "";
    if (command === "docker") {
      const info = spawnSync(command, ["info", "--format", "{{.ServerVersion}}"], {
        stdio: "ignore", timeout: 3000, killSignal: "SIGKILL",
      });
      access = info.status === 0 ? ", daemon reachable" : ", daemon unavailable";
    } else if (command === "codex" || command === "claude" || command === "agy") {
      access = `, ${adapters[command === "agy" ? "gemini" : command].detect().reason}`;
    } else if (command !== "git") {
      access = ", access unverified";
    }
    lines.push(`${label}: installed${access}`);
  }
  return lines.join("\n");
}
