import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { agentTime, checkLimit } from "../src/runner/budget.ts";
import { reserveRepair } from "../src/storage/attempts.ts";
import { cartRepo, git } from "./repository.ts";

let home: string;
let repo: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-repair-"));
  repo = cartRepo(home);
  writeFileSync(join(home, "docker"), `#!${process.execPath}
    const fs = require('node:fs');
    const scenario = fs.readFileSync(process.env.HOME + '/scenario', 'utf8');
    if (scenario === 'missing') process.exit(125);
    if (process.argv.includes('node_modules/.bin/tsc')) process.exit(0);
    if (process.argv.includes('logic.ts')) console.log('{"status":"passed"}');
    else console.log('{"status":"failed","detail":"Remove Notebook: count 1","tokens":0,"maxCalls":0}');
  `, { mode: 0o700 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  expect(git(repo, "status", "--porcelain")).toBe("");
  rmSync(home, { recursive: true, force: true });
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home, PATH: `${home}:/usr/bin:${dirname(process.execPath)}:/bin` },
    encoding: "utf8", timeout: 8000,
  });
}

function run(scenario: string, ...flags: string[]) {
  writeFileSync(join(home, "scenario"), scenario);
  return cli("run", "--repo", repo, ...flags, "Fix cart persistence");
}

function calls() {
  const path = join(home, "calls");
  return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
}

it("provides the failed patch, assertion and source to the same agent exactly once", () => {
  const result = run("fail", "--repair");
  expect(result.status, result.stderr).toBe(1);
  const id = /^Run ID: (.+)$/m.exec(result.stdout)?.[1];
  if (!id) throw new Error(result.stderr);
  const first = join(home, ".orvia", "runs", id, "changes.patch");
  const patch = readFileSync(first, "utf8");
  const log = calls();
  expect(log).toHaveLength(2);
  expect(log[1].input).toContain(patch);
  expect(log[1].input).toContain("Remove Notebook: count 1");
  expect(log[1].input).toContain("function removeItem");
  expect(log[1].source).not.toContain("storage.setItem");
  expect(readFileSync(join(dirname(first), "repair.patch"), "utf8")).toContain("JSON.stringify(remaining)");
  expect(cli("usage").stdout).toContain("0/1 verified, 2 attempts, 1 repairs");
  expect(cli("usage").stdout).toContain("input 40, output 0");
  expect(cli("verify", "--run", id).stdout).toContain("repair.patch");
  expect(calls()).toHaveLength(2);
});

it("preserves the first patch and refuses another repair after a quota stop", () => {
  const result = run("quota", "--repair");
  expect(result.stderr).toContain("quota");
  expect(calls()).toHaveLength(2);
  const status = cli("status");
  expect(status.stdout).toContain("Attempt 2: quota");
  const id = /^Run ID: (.+)$/m.exec(result.stdout)?.[1];
  if (!id) throw new Error(result.stderr);
  const patchPath = join(home, ".orvia", "runs", id, "changes.patch");
  vi.stubEnv("HOME", home);
  expect(() => reserveRepair({ id, number: 1, patchPath })).toThrow("already requested");
  expect(cli("verify", "--run", id).stdout).toContain(patchPath);
});

it.each([
  ["fail", "--verify", 1, "Verification: failed"],
  ["missing", "--repair", 2, "Verification: unavailable"],
  ["outside", "--repair", 1, "Evaluator files are protected"],
  ["blocked", "--repair", 1, "quota blocked locally"],
] as const)("never retries %s with %s", (scenario, flag, code, message) => {
  const result = run(scenario, flag);
  expect(result.status, result.stderr).toBe(code);
  expect(result.stdout + result.stderr).toContain(message);
  expect(calls()).toHaveLength(1);
});

it("rejects duplicate opt-ins and previews the limit without launching", () => {
  expect(run("fail", "--repair", "--repair").stderr).toContain("Usage:");
  expect(run("fail", "--repair", "--dry-run").stdout).toContain("1 optional repair");
  expect(calls()).toHaveLength(0);
});

it("retains reported usage even if the agent made no changes", () => {
  const result = run("unchanged", "--repair");
  expect(result.stderr).toContain("no changes");
  expect(cli("usage").stdout).toContain("input 20, output 0");
  expect(calls()).toHaveLength(1);
});

it("caps the agent timeout and reserves verification time", () => {
  expect(agentTime(300_000, 600_000, 0)).toBe(300_000);
  expect(agentTime(300_000, 600_000, 420_000)).toBe(60_000);
  expect(() => agentTime(300_000, checkLimit + 999, 0)).toThrow("Insufficient time");
});
