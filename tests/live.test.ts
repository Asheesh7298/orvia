import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { git, sampleRepo } from "./repository.ts";

let home: string;
let repo: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-live-"));
  repo = sampleRepo(home);
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), join(home, "codex"));
  env = {
    PATH: `${home}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TMPDIR: home,
    CODEX_API_KEY: "SECRET", OPENAI_API_KEY: "SECRET",
  };
});

afterEach(() => {
  try {
    expect(git(repo, "status", "--porcelain")).toBe("");
    expect(readdirSync(home).filter((name) => name.startsWith("orvia-run-"))).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

const task = "Edit value.txt; $(echo literal)";
function command(scenario: string, ...options: string[]) {
  writeFileSync(join(home, "scenario"), scenario);
  return ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, ...options, task];
}

it("launches once, passes the task on stdin and saves only the patch and run metadata", () => {
  const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Provider: codex (live)");
  expect(result.stdout + result.stderr).not.toContain("SECRET");
  const call = JSON.parse(readFileSync(join(home, "calls"), "utf8"));
  expect(call.args).toEqual(["exec", "--json", "--ephemeral", "--ignore-user-config",
    "--no-subagents", "--sandbox", "workspace-write", "-"]);
  expect(call.input).toContain(task);
  expect(call.cwd).not.toBe(repo);
  expect(existsSync(call.cwd)).toBe(false);
  const root = join(home, ".orvia");
  const db = new DatabaseSync(join(root, "history.sqlite"), { readOnly: true });
  try {
    const rows = db.prepare("SELECT * FROM runs").all();
    expect(rows).toMatchObject([{ task, provider: "codex", mode: "live", verification: "not_run" }]);
    const id = String(rows[0]?.id);
    expect(result.stdout).toContain(`Run ID: ${id}`);
    const directory = join(root, "runs", id);
    expect(readdirSync(directory)).toEqual(["changes.patch"]);
    const patch = join(directory, "changes.patch");
    expect(readFileSync(patch, "utf8")).toContain("+updated");
    git(repo, "apply", "--check", patch);
    expect(readFileSync(join(root, "history.sqlite")).includes("SECRET")).toBe(false);
  } finally {
    db.close();
  }
});

it.each([
  ["blocked", "API key login blocked"],
  ["fail", "failed turn"],
  ["wait", "timed out"],
])("fails safely for %s", (scenario, error) => {
  const result = spawnSync(process.execPath, command(scenario, "--timeout", "1"), {
    env, encoding: "utf8", timeout: 5000,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout + result.stderr).not.toContain("SECRET");
  expect(existsSync(join(home, ".orvia"))).toBe(false);
  if (scenario === "blocked") expect(existsSync(join(home, "calls"))).toBe(false);
});

it("cancels the agent and its subprocess on Ctrl+C", async () => {
  const cli = spawn(process.execPath, command("wait", "--timeout", "4"), { env });
  const closed = once(cli, "close");
  let stderr = "";
  cli.stderr.on("data", (chunk) => { stderr += chunk; });
  const pids = join(home, "pids");
  await vi.waitFor(() => expect(existsSync(pids)).toBe(true), { timeout: 2500 });
  cli.kill("SIGINT");
  expect(await closed).toEqual([1, null]);
  expect(stderr).toContain("cancelled");
  for (const pid of readFileSync(pids, "utf8").split(",")) {
    const path = `/proc/${pid}/status`;
    await vi.waitFor(() => {
      if (existsSync(path)) expect(readFileSync(path, "utf8")).toMatch(/^State:\s+Z/m);
    });
  }
  expect(existsSync(join(home, ".orvia"))).toBe(false);
});

it.each([["--fixture", "reference"], ["--timeout", "301"], ["--provider", "codex"]])(
  "rejects conflicting or invalid flags (case %#)",
  (...options) => {
    const result = spawnSync(process.execPath, command("ok", ...options), { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Usage:");
    expect(existsSync(join(home, "calls"))).toBe(false);
  },
);

it("uses the exact repository path even when it ends in a space", () => {
  const path = repo + " ";
  renameSync(repo, path);
  repo = path;
  const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
});

it("stops before launching an agent when the source is dirty", () => {
  const file = join(repo, "new.txt");
  writeFileSync(file, "local edit");
  try {
    const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must be clean");
    expect(readFileSync(file, "utf8")).toBe("local edit");
    expect(existsSync(join(home, "calls"))).toBe(false);
    expect(existsSync(join(home, ".orvia"))).toBe(false);
  } finally {
    rmSync(file, { force: true });
  }
});
