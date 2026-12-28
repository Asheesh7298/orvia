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

it("reports installed versions separately from access and suppresses raw banners", () => {
  const home = mkdtempSync(join(tmpdir(), "orvia-versions-"));
  try {
    for (const [name, banner] of Object.entries({
      codex: "codex-cli 0.179.0",
      claude: "2.1.335 (Claude Code)",
      agy: "agy v1.2.3-beta.4",
      gemini: "SECRET",
    })) {
      writeFileSync(join(home, name), `#!${process.execPath}
        if (process.argv[2] === "--version") console.error("${banner} SECRET");
        else if (process.argv[2] === "login") console.log("Logged in using ChatGPT");
        else if (process.argv.includes("auth")) console.log('{"loggedIn":false}');
        else process.exit(1);
      `, { mode: 0o700 });
    }
    const result = spawnSync(process.execPath, ["src/cli/index.ts", "doctor"], {
      encoding: "utf8", env: { HOME: home, PATH: home, OPENAI_API_KEY: "SECRET" },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("ChatGPT login detected, quota unverified, version 0.179.0");
    expect(result.stdout).toContain("Claude Code: installed, signed out, version 2.1.335");
    expect(result.stdout).toContain("agy usage unavailable, version 1.2.3-beta.4");
    expect(result.stdout).toContain("Gemini CLI: installed, access unverified, version unknown");
    expect(result.stdout + result.stderr).not.toContain("SECRET");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it("accepts Antigravity usage and model lookups that exceed the local probe timeout", () => {
  const home = mkdtempSync(join(tmpdir(), "orvia-agy-"));
  try {
    writeFileSync(join(home, "agy"), `#!${process.execPath}
      const command = process.argv[2];
      if (command === "--version") console.log("1.6.4");
      else if (command === "usage" || command === "models") {
        const output = command === "usage"
          ? JSON.stringify({ status: "SUCCESS", response: "Gemini Models 100%" })
          : "gemini-helium-high  Gemini Helium (High)";
        setTimeout(() => console.log(output), 3100);
      } else process.exit(1);
    `, { mode: 0o700 });
    const result = spawnSync(process.execPath, ["src/cli/index.ts", "doctor"], {
      encoding: "utf8", env: { HOME: home, PATH: home }, timeout: 12000,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Antigravity account detected (gemini-helium-high)");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}, 15000);
