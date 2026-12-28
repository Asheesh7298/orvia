import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function storageRoot() {
  const home = homedir();
  if (!isAbsolute(home)) throw new Error("Set HOME to an absolute home directory.");
  return join(home, ".orvia");
}

export function historyPath() {
  return join(storageRoot(), "history.sqlite");
}

// A short transaction covers each state change. Never hold it while a subprocess runs.
export function history<T>(action: (db: DatabaseSync) => T) {
  mkdirSync(storageRoot(), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(historyPath(), { timeout: 3000 });
  try {
    db.exec("BEGIN IMMEDIATE");
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version === 0) migrate(db);
    else if (version !== 1) throw new Error("Unsupported history version.");
    db.exec(`CREATE TABLE IF NOT EXISTS run_sources (
      run_id TEXT PRIMARY KEY REFERENCES runs(id),
      repository TEXT NOT NULL,
      branch TEXT NOT NULL,
      base TEXT NOT NULL
    ) STRICT`);
    db.exec(`CREATE TABLE IF NOT EXISTS verification_inputs (
      directory TEXT PRIMARY KEY REFERENCES verifications(directory) ON DELETE CASCADE,
      digest TEXT NOT NULL,
      target TEXT NOT NULL,
      checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT`);
    db.exec(`CREATE TABLE IF NOT EXISTS applied_patches (
      run_id TEXT PRIMARY KEY REFERENCES runs(id),
      digest TEXT NOT NULL,
      staged_tree TEXT NOT NULL
    ) STRICT`);
    db.exec(`CREATE TABLE IF NOT EXISTS published_patches (
      run_id TEXT PRIMARY KEY REFERENCES runs(id),
      repository TEXT NOT NULL,
      branch TEXT NOT NULL,
      commit_sha TEXT NOT NULL,
      pull_number INTEGER
    ) STRICT`);
    const result = action(db);
    db.exec("COMMIT");
    return result;
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
  }
}

function migrate(db: DatabaseSync) {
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
    ) STRICT;
    CREATE TABLE attempts (
      run_id TEXT REFERENCES runs(id),
      number INTEGER CHECK (number IN (1, 2)),
      state TEXT NOT NULL,
      patch_path TEXT NOT NULL,
      elapsed_ms INTEGER,
      input_tokens INTEGER,
      output_tokens INTEGER,
      PRIMARY KEY (run_id, number)
    ) STRICT;
    CREATE TABLE checks (
      run_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      directory TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL,
      model_calls INTEGER,
      PRIMARY KEY (directory, name),
      FOREIGN KEY (run_id, attempt) REFERENCES attempts(run_id, number)
    ) STRICT;
    CREATE TABLE verifications (
      directory TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      verdict TEXT NOT NULL,
      elapsed_ms INTEGER NOT NULL,
      FOREIGN KEY (run_id, attempt) REFERENCES attempts(run_id, number)
    ) STRICT;
    INSERT INTO attempts (run_id, number, state, patch_path, input_tokens, output_tokens)
      SELECT r.id, 1, 'captured', r.patch_path, t.input_tokens, t.output_tokens
      FROM runs r LEFT JOIN run_routes t ON t.run_id = r.id;
    PRAGMA user_version = 1;
  `);
}
