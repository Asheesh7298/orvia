import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Attempt, Task, VerificationResult } from "../types.ts";

export function storageRoot() {
  const home = homedir();
  if (!isAbsolute(home)) throw new Error("Set HOME to an absolute home directory.");

  return join(home, ".orvia");
}

type Route = {
  category: string;
  reason: string;
  paths: string[];
  model: string | null;
};

export function saveRun(task: Task, attempt: Attempt, verification: VerificationResult, route?: Route) {
  const root = storageRoot();
  const id = randomUUID();
  const directory = join(root, "runs", id);
  const patchPath = join(directory, "changes.patch");

  mkdirSync(join(root, "runs"), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, "history.sqlite"));
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        task TEXT NOT NULL,
        provider TEXT NOT NULL,
        mode TEXT NOT NULL,
        verification TEXT NOT NULL,
        patch_path TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS run_routes (
        run_id TEXT PRIMARY KEY REFERENCES runs(id),
        category TEXT NOT NULL,
        reason TEXT NOT NULL,
        paths_json TEXT NOT NULL,
        model TEXT,
        input_tokens INTEGER,
        output_tokens INTEGER
      ) STRICT
    `);
    mkdirSync(directory, { mode: 0o700 });
    try {
      writeFileSync(patchPath, attempt.patch, { flag: "wx", mode: 0o600 });
      db.exec("BEGIN IMMEDIATE");
      const { changes } = db.prepare(`
        INSERT INTO runs (id, task, provider, mode, verification, patch_path)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, task.description, attempt.provider, attempt.mode, verification, patchPath);
      if (changes !== 1) throw new Error("Run was not saved to history.");
      if (route) {
        const result = db.prepare(`
          INSERT INTO run_routes (run_id, category, reason, paths_json, model, input_tokens, output_tokens)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(id, route.category, route.reason, JSON.stringify(route.paths), route.model,
          attempt.usage?.input ?? null, attempt.usage?.output ?? null);
        if (result.changes !== 1) throw new Error("Route was not saved to history.");
      }
      db.exec("COMMIT");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      rmSync(directory, { recursive: true, force: true });
      throw error;
    }
  } finally {
    db.close();
  }
  return { id, patchPath };
}

export function getRun(id: string) {
  const root = storageRoot();
  const history = join(root, "history.sqlite");
  if (!existsSync(history)) throw new Error("Unknown run.");
  const db = new DatabaseSync(history, { readOnly: true });
  try {
    const row = db.prepare("SELECT provider, mode, patch_path FROM runs WHERE id = ?").get(id);
    const patchPath = join(root, "runs", id, "changes.patch");
    if (!row || row.patch_path !== patchPath) throw new Error("Unknown run or invalid patch path.");
    return { provider: row.provider, mode: row.mode, patchPath };
  } finally {
    db.close();
  }
}

export function setVerification(id: string, status: VerificationResult) {
  const db = new DatabaseSync(join(storageRoot(), "history.sqlite"));
  try {
    const result = db.prepare("UPDATE runs SET verification = ? WHERE id = ?").run(status, id);
    if (result.changes !== 1) throw new Error("Verification could not be recorded.");
  } finally {
    db.close();
  }
}
