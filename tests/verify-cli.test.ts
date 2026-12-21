import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it } from "vitest";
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
