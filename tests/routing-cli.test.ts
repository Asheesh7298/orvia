import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { history } from "../src/storage/database.ts";
import { seed } from "./helpers/routing-history.ts";
import { git, sampleRepo } from "./repository.ts";

let home: string;
let repo: string;
let path: string;

function configure(options: Record<string, unknown> = {}) {
  writeFileSync(join(home, ".orvia/config.json"), JSON.stringify({ order: ["claude", "gemini"], ...options }));
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-route-"));
  repo = sampleRepo(home);
  symlinkSync(process.execPath, join(home, "node"));
  for (const name of ["claude", "agy"]) symlinkSync(resolve("tests/helpers/fake-provider.ts"), join(home, name));
  writeFileSync(join(home, "scenario"), "ok");
  path = join(home, ".orvia/history.sqlite");
  vi.stubEnv("HOME", home);
  try {
    history(db => {
      for (let i = 0; i < 10; i++) {
        seed(db, "a" + i, { provider: "claude", verdict: i < 7 ? "passed" : "failed" });
        seed(db, "b" + i, { provider: "gemini", model: "gemini-test", input: null });
        seed(db, "noise" + i, { provider: "gemini", model: "gemini-test", mode: "simulated", verdict: "failed" });
      }
    });
  } finally {
    vi.unstubAllEnvs();
  }
  configure();
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

function cli(code: number, ...args: string[]) {
  const result = spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home, PATH: home + ":/usr/bin:/bin" }, encoding: "utf8", timeout: 5000,
  });
  expect(result.status, result.stdout + result.stderr).toBe(code);
  expect(result.stdout).not.toContain("private");
  return result.stdout + result.stderr;
}

function preview(...flags: string[]) {
  const output = cli(0, "run", "--repo", repo, "--dry-run", ...flags, "Fix persistence");
  expect(existsSync(join(home, "calls"))).toBe(false);
  return output;
}

it("shows advice without changing order, launching an agent or writing history", { timeout: 15000 }, () => {
  const original = readFileSync(path);
  const advice = preview();
  expect(advice).toContain("Recommendation: gemini (higher verified rate)");
  expect(advice).toContain("Selected: claude (logic, first eligible in configured order)");
  configure({ routing: "history" });
  expect(preview()).toContain("Selected: gemini (logic, history: higher verified rate)");
  const rules = preview("--routing", "rules");
  expect(rules).toContain("Selected: claude");
  expect(rules).not.toContain("History");
  expect(preview("--routing", "advisory")).toContain("Selected: claude");
  expect(readFileSync(path)).toEqual(original);
});

it("applies history once and records the original evidence in status", () => {
  const live = cli(0, "run", "--repo", repo, "--routing", "history", "Fix persistence");
  expect(live).toContain("Provider: gemini (live)");
  const call = JSON.parse(readFileSync(join(home, "calls"), "utf8"));
  expect(call.args).toContain("gemini-test");
  const status = cli(0, "status");
  expect(status).toContain("Route: logic, history: higher verified rate");
  expect(status).toContain("claude: 7/10 verified");
  expect(status).toContain("gemini: 10/10 verified, 1.00 attempts/fix, tokens/fix unknown");
  expect(git(repo, "status", "--porcelain")).toBe("");
});

it("respects provider overrides, eligibility and preferences ahead of history", { timeout: 15000 }, () => {
  configure({ routing: "history", quotaBlocked: ["gemini"] });
  expect(preview()).toContain("History: only one eligible provider");
  expect(cli(1, "run", "--repo", repo, "--provider", "gemini", "Fix persistence"))
    .toContain("quota blocked locally");
  configure({ routing: "history", preferences: { logic: "claude" } });
  expect(preview()).toContain("Selected: claude (logic, task category preference)");
  configure({ routing: "history" });
  expect(preview("--provider", "claude")).toContain("Selected: claude (logic, explicit provider request)");
  writeFileSync(join(repo, ".orvia.json"), '{"defaultProvider":"claude"}');
  git(repo, "add", ".orvia.json");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-qs", "-m", "test: set project default");
  expect(preview()).toContain("Selected: claude (logic, project default)");
});

it("falls back on sparse or locked history", () => {
  configure({ routing: "history" });
  const db = new DatabaseSync(path);
  try {
    db.exec("UPDATE runs SET verification = 'not_run' WHERE id = 'b0'");
    const sparse = preview();
    expect(sparse).toContain("need 10 comparable runs");
    expect(sparse).toContain("Selected: claude");
    db.exec("BEGIN EXCLUSIVE");
    const locked = preview();
    expect(locked).toContain("history unavailable");
    expect(locked).toContain("Selected: claude");
  } finally {
    db.close();
  }
});

it("rejects ambiguous or unsupported routing flags before execution", () => {
  for (const args of [["--repo", repo, "--routing", "auto"], ["--fixture", "reference", "--routing", "history"],
    ["--repo", repo, "--routing", "rules", "--routing", "history"]]) {
    expect(cli(1, "run", ...args, "Fix persistence")).toContain("Usage:");
  }
  expect(existsSync(join(home, "calls"))).toBe(false);
});

it("binds approval to the task, checkout, selected agent and limits", { timeout: 20000 }, () => {
  const id = preview().match(/^Plan ID: ([a-f0-9]{64})$/m)?.[1];
  expect(id).toBeDefined();
  const flags = ["run", "--repo", repo, "--expect-plan", id!];
  const task = "Fix persistence";
  configure({ routing: "history" });
  expect(cli(1, ...flags, task)).toContain("run plan changed");
  configure();
  expect(cli(1, ...flags, "Fix something else")).toContain("run plan changed");
  expect(cli(1, ...flags, "--timeout", "20", task)).toContain("run plan changed");
  const branch = git(repo, "branch", "--show-current").trim();
  git(repo, "switch", "-c", "changed");
  expect(cli(1, ...flags, task)).toContain("run plan changed");
  expect(existsSync(join(home, "calls"))).toBe(false);
  git(repo, "switch", branch);
  expect(cli(0, ...flags, task)).toContain("Selected: claude");
  expect(readFileSync(join(home, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
});
