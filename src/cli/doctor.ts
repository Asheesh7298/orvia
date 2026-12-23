import { spawnSync } from "node:child_process";
import { probe } from "../providers/adapter.ts";
import { adapters } from "../providers/index.ts";

// Keep banners, account names and diagnostic output out of copyable reports.
function versionNumber(output: string) {
  const first = output.trim().split(/\r?\n/, 1)[0];
  return first?.match(/(?:^|\s)v?(\d{1,6}\.\d{1,6}\.\d{1,6}(?:-(?:rc|beta|alpha)\.?\d+)?)(?=[\s,)]|$)/i)?.[1];
}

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
    const version = probe(command, ["--version"]);
    if (version.missing) {
      lines.push(`${label}: missing`);
      continue;
    }
    if (!version.ok) {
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
    const number = versionNumber(version.stdout || version.stderr) ?? "unknown";
    lines.push(`${label}: installed${access}, version ${number}`);
  }
  return lines.join("\n");
}
