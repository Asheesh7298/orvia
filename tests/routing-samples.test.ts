import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Candidate } from "../src/router/route.ts";
import { history, historyPath, storageRoot } from "../src/storage/database.ts";
import { routingSamples, windowSize } from "../src/storage/routing.ts";

const providers: Candidate[] = [
  { id: "codex", access: { eligible: true, reason: "ok" } },
  { id: "claude", access: { eligible: false, reason: "blocked" } },
  { id: "gemini", access: { eligible: true, reason: "ok", model: "gemini-test" } },
];
let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-samples-"));
  vi.stubEnv("HOME", home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

function seed(db: DatabaseSync, id: string, options: {
  mode?: string; provider?: string; category?: string; model?: string; verdict?: string; state?: string;
  input?: number | null;
} = {}) {
  db.prepare(`INSERT INTO runs (id, task, provider, mode, verification, patch_path)
    VALUES (?, 'private', ?, ?, ?, 'unused')`).run(id, options.provider ?? "codex", options.mode ?? "live",
    options.verdict ?? "passed");
  db.prepare("INSERT INTO run_routes VALUES (?, ?, 'reason', '[]', ?, NULL, NULL)")
    .run(id, options.category ?? "logic", options.model ?? null);
  db.prepare("INSERT INTO attempts VALUES (?, 1, ?, 'unused', 100, ?, 0)")
    .run(id, options.state ?? "captured", options.input === undefined ? 10 : options.input);
}

it("leaves a missing, older or unreadable history untouched", () => {
  expect(routingSamples("logic", providers)?.map(s => s.runs)).toEqual([0, 0]);
  expect(existsSync(storageRoot())).toBe(false);
  history(db => db.exec("PRAGMA user_version = 0"));
  const before = readFileSync(historyPath());
  expect(routingSamples("logic", providers)).toBeNull();
  expect(readFileSync(historyPath())).toEqual(before);
  writeFileSync(historyPath(), "invalid database");
  expect(routingSamples("logic", providers)).toBeNull();
  expect(readFileSync(historyPath(), "utf8")).toBe("invalid database");
});

it("counts completed live runs once, including every repair and excluding rechecks", () => {
  history(db => {
    seed(db, "repair");
    db.exec(`INSERT INTO attempts VALUES ('repair', 2, 'captured', 'repair.patch', 50, 3, 1);
      INSERT INTO verifications VALUES ('old', 'repair', 1, 'failed', 100);
      INSERT INTO verifications VALUES ('new', 'repair', 2, 'passed', 100);
      INSERT INTO verifications VALUES ('recheck', 'repair', 2, 'passed', 100);`);
    seed(db, "bad", { verdict: "failed" });
    seed(db, "fixture", { mode: "simulated" });
    seed(db, "other", { category: "docs" });
    seed(db, "unverified", { verdict: "not_run" });
    seed(db, "infra", { verdict: "unavailable" });
    seed(db, "running", { verdict: "failed" });
    db.exec("INSERT INTO attempts VALUES ('running', 2, 'running', 'temp', NULL, NULL, NULL)");
    seed(db, "blocked", { provider: "claude" });
    seed(db, "old-model", { provider: "gemini", model: "old" });
    seed(db, "unknown", { provider: "gemini", model: "gemini-test", input: null });
  });
  expect(routingSamples("logic", providers)).toEqual([
    { id: "codex", runs: 2, passed: 1, attempts: 3, tokens: 24, elapsedMs: 250 },
    { id: "gemini", runs: 1, passed: 1, attempts: 1, tokens: null, elapsedMs: 100 },
  ]);
});

it("uses the latest comparable runs per provider and keeps a reported zero", () => {
  history(db => {
    seed(db, "old", { verdict: "failed" });
    for (let i = 0; i < windowSize; i++) seed(db, String(i), { input: 0 });
    seed(db, "other", { category: "ui" });
  });
  expect(routingSamples("logic", providers)?.[0]).toMatchObject({ runs: windowSize, passed: windowSize, tokens: 0 });
});
