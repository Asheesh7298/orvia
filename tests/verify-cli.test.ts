import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { verificationInput } from "../src/storage/runs.ts";
import { sampleRepo } from "./repository.ts";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-verify-"));
  writeFileSync(join(home, "docker"), `#!${process.execPath}\nprocess.exit(125);`, { mode: 0o700 });
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home, PATH: home + ":/usr/bin:/bin" }, encoding: "utf8",
  });
}

it("keeps earlier evidence and updates the same run on recheck", () => {
  const first = cli("run", "--verify", "--fixture", "reference", "Fix cart persistence");
  expect(first.status, first.stderr).toBe(2);
  expect(first.stdout).toContain("Verification: unavailable");
  const id = /^Run ID: (.+)$/m.exec(first.stdout)?.[1];
  const folder = /^Evidence: (.+)$/m.exec(first.stdout)?.[1];
  if (!id || !folder) throw new Error("Missing run or evidence path");
  const report = join(folder, "report.json");
  const before = readFileSync(report, "utf8");
  expect(JSON.parse(before).status).toBe("unavailable");
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"), { readOnly: true });
  try {
    const rows = db.prepare("SELECT id, verification FROM runs");
    expect(rows.all()).toEqual([{ id, verification: "unavailable" }]);
    const path = join(home, ".orvia", "runs", id, "changes.patch");
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("cart.ts", "cart.test.ts"));
    const next = cli("verify", "--run", id);
    expect(next.status).toBe(1);
    expect(next.stdout).toContain("Evaluator files are protected");
    expect(next.stdout).toContain("typecheck: skipped");
    expect(next.stdout).not.toContain(folder);
    expect(rows.all()).toEqual([{ id, verification: "failed" }]);
    expect(readFileSync(report, "utf8")).toBe(before);
    const inputs = db.prepare("SELECT digest, target FROM verification_inputs").all();
    expect(inputs).toHaveLength(2);
    expect(inputs[0]?.digest).not.toEqual(inputs[1]?.digest);
    expect(inputs.map(input => input.target)).toEqual(["cart", "cart"]);
  } finally {
    db.close();
  }
});

it.each([
  ["verify"], ["verify", "--run", "../sample"], ["verify", "--run", randomUUID(), "--fixture", "baseline"],
  ["verify", "--provider", "codex", "--fixture", "reference"],
])("rejects ambiguous or invalid verification requests (case %#)", (...args) => {
  expect(cli(...args).stderr).toContain("Usage:");
  expect(existsSync(join(home, ".orvia"))).toBe(false);
});

it("rejects unknown runs without creating history", () => {
  expect(cli("verify", "--run", randomUUID()).stderr).toContain("Unknown run");
  expect(existsSync(join(home, ".orvia"))).toBe(false);
});

it("rejects unrelated repositories before checking providers", () => {
  const result = cli("run", "--verify", "--repo", sampleRepo(home), "Change a file");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Cart verification requires");
  expect(result.stdout).toBe("");
});

it("imports old runs once and keeps every verification with its checks", () => {
  const first = cli("verify", "--fixture", "incomplete");
  expect(first.status).toBe(2);
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"));
  try {
    const id = String(db.prepare("SELECT id FROM runs").get()?.id);
    db.exec(`DROP TABLE checks; DROP TABLE verifications; DROP TABLE attempts; PRAGMA user_version = 0;
      INSERT INTO run_routes VALUES ('${id}', 'logic', 'test', '[]', NULL, 11, NULL)`);
    for (let n = 0; n < 2; n++) expect(cli("verify", "--run", id).status).toBe(2);
    expect(db.prepare("SELECT * FROM attempts").all()).toMatchObject([
      { number: 1, input_tokens: 11, output_tokens: null, elapsed_ms: null },
    ]);
    expect(db.prepare("SELECT * FROM verifications WHERE verdict = 'unavailable'").all()).toHaveLength(2);
    expect(db.prepare("SELECT * FROM checks WHERE attempt = 1").all()).toHaveLength(8);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});

it("recovers a renamed patch after a crash before the SQLite update", () => {
  const result = cli("run", "--fixture", "reference", "Recover this patch");
  const id = /^Run ID: (.+)$/m.exec(result.stdout)?.[1];
  if (!id) throw new Error(result.stderr);
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"));
  try {
    db.exec("UPDATE attempts SET state = 'running'");
    const resumed = cli("verify", "--run", id);
    expect(resumed.stdout).toContain("patch: passed");
    expect(db.prepare("SELECT state FROM attempts").all()).toEqual([{ state: "captured" }]);
  } finally {
    db.close();
  }
});

it("keeps a fresh unavailable demo check separate from the recorded pass and live totals", () => {
  const result = cli("demo", "--verify");
  expect(result.status, result.stderr).toBe(2);
  expect(result.stdout).toContain("Recorded checks:");
  expect(result.stdout).toContain("Fresh verification");
  expect(result.stdout).toContain("Provider: fixture:reference (simulated)");
  expect(result.stdout).toContain("Verification: unavailable");
  expect(cli("usage").stdout).toContain("No live attempts");
  expect(cli("status").stdout).toContain("Verification: unavailable");
});

it("distinguishes identical patches checked on different sources and targets", () => {
  const patch = "same patch";
  const source = { repository: "/projects/one", base: "a".repeat(40) };
  const input = verificationInput(patch, source);
  expect(verificationInput(patch, { ...source })).toEqual(input);
  expect(verificationInput(patch, { ...source, repository: "/projects/two" }).digest).not.toBe(input.digest);
  expect(verificationInput(patch, { ...source, base: "b".repeat(40) }).digest).not.toBe(input.digest);
  expect(verificationInput(patch).digest).not.toBe(input.digest);
});
