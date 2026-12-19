import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("distinguishes missing tools, daemon errors and unverified access without leaking output", () => {
  const home = mkdtempSync(join(tmpdir(), "orvia-doctor-"));
  try {
    for (const name of ["git", "docker", "codex", "claude"]) {
      writeFileSync(join(home, name), `#!${process.execPath}
        if (process.argv[2] === "--version") process.exit(0);
        if (process.argv[2] === "login") console.error("Logged in using API key SECRET");
        else process.exit(1);
      `, { mode: 0o700 });
    }
    const result = spawnSync(process.execPath, ["src/cli/index.ts", "doctor"], {
      encoding: "utf8", env: { HOME: home, PATH: home },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Node.js: installed");
    expect(result.stdout).toContain("Git: installed");
    expect(result.stdout).toContain("Docker: installed, daemon unavailable");
    expect(result.stdout).toContain("Codex: installed, API key login blocked");
    expect(result.stdout).toContain("Claude Code: installed, access unverified");
    expect(result.stdout).toContain("Antigravity: missing");
    expect(result.stdout + result.stderr).not.toContain("SECRET");
    expect(existsSync(join(home, ".orvia"))).toBe(false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
