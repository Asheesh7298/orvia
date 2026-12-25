import type { DatabaseSync } from "node:sqlite";

export function seed(db: DatabaseSync, id: string, options: {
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
