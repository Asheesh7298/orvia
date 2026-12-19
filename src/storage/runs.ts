import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Attempt, Task, VerificationResult } from "../types.ts";

export function storageRoot() {
  const home = homedir();
  if (!isAbsolute(home)) throw new Error("Set HOME to an absolute home directory.");

  return join(home, ".orvia");
}

export function saveRun(task: Task, attempt: Attempt, verification: VerificationResult) {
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
      ) STRICT
    `);
    mkdirSync(directory, { mode: 0o700 });
    try {
      writeFileSync(patchPath, attempt.patch, { flag: "wx", mode: 0o600 });
      const { changes } = db.prepare(`
        INSERT INTO runs (id, task, provider, mode, verification, patch_path)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, task.description, attempt.provider, attempt.mode, verification, patchPath);
      if (changes !== 1) throw new Error("Run was not saved to history.");
    } catch (error) {
      rmSync(directory, { recursive: true, force: true });
      throw error;
    }
  } finally {
    db.close();
  }
  return { id, patchPath };
}
