import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cartRepo, git } from "./repository.ts";

const home = mkdtempSync(join(tmpdir(), "orvia-recovery-"));
const calls = join(home, "calls");

function cli(code: number, ...args: string[]) {
  const result = spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home, PATH: home + ":/usr/bin:/bin" },
    encoding: "utf8", timeout: 300_000,
  });
  assert.equal(result.status, code, result.stdout + result.stderr);
  return result.stdout + result.stderr;
}

function run(repo: string, scenario: string, code: number, launches: number, ...flags: string[]) {
  rmSync(calls, { force: true });
  writeFileSync(join(home, "scenario"), scenario);
  const output = cli(code, "run", "--repo", repo, ...flags, "Fix cart persistence");
  const id = /^Run ID: (.+)$/m.exec(output)?.[1];
  assert.ok(id, output);
  assert.equal(readFileSync(calls, "utf8").trim().split("\n").length, launches);
  assert.equal(git(repo, "status", "--porcelain"), "");
  return { output, id };
}

try {
  const repo = cartRepo(home);
  symlinkSync(process.execPath, join(home, "node"));
  console.log("Stand-in coding CLI with real Docker and Chromium checks");
  const stopped = run(repo, "timeout", 1, 1, "--repair", "--timeout", "1");
  assert.match(cli(0, "status", "--run", stopped.id), /Attempt 1: timeout/);
  console.log("Timeout recorded after one invocation");

  const first = run(repo, "default", 1, 1, "--verify");
  assert.match(first.output, /Remove Notebook[\s\S]*Verification: failed/);
  console.log("Default run rejected the incomplete fix without retrying");

  const repaired = run(repo, "repair", 0, 2, "--repair");
  assert.match(repaired.output, /Verification: failed[\s\S]*Verification: passed/);
  const status = cli(0, "status", "--run", repaired.id);
  assert.match(status, /browser failed[\s\S]*browser passed/);
  const usage = cli(0, "usage", "--run", repaired.id);
  assert.match(usage, /1\/1 verified, 2 attempts, 1 repair/);
  assert.match(usage, /input 40, output 0/);
  console.log("One repair passed after reload and both attempts retained their evidence");

  // Inject a failure after the atomic file rename but before the attempt update commits.
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"));
  try {
    db.exec(`CREATE TRIGGER interrupt_capture BEFORE UPDATE OF state ON attempts
      WHEN NEW.state = 'captured' BEGIN SELECT RAISE(ABORT, 'interrupted capture'); END`);
    const interrupted = run(repo, "crash", 1, 1, "--verify");
    assert.match(interrupted.output, /interrupted capture/);
    db.exec("DROP TRIGGER interrupt_capture");
    const before = readFileSync(calls, "utf8");
    const resumed = cli(1, "verify", "--run", interrupted.id);
    assert.match(resumed, /Remove Notebook[\s\S]*Verification: failed/);
    assert.equal(readFileSync(calls, "utf8"), before);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM checks WHERE model_calls = 0").get()?.n, 4);
    console.log("Recovered the patch and reproduced the browser failure without another invocation");
  } finally {
    db.close();
  }
} finally {
  rmSync(home, { recursive: true, force: true });
}
