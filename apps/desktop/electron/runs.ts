import { existsSync } from "node:fs";
import { parentPort } from "node:worker_threads";
import { recoverIfIdle } from "../../../src/storage/active.ts";
import { history, historyPath } from "../../../src/storage/database.ts";
import type { RunSummary } from "../bridge.ts";

function recentRuns(): RunSummary[] {
  if (!existsSync(historyPath())) return [];
  recoverIfIdle();
  return history(db => db.prepare(`
    SELECT r.id, r.provider, r.created_at, r.verification, a.state, a.elapsed_ms, a.patch_path
    FROM runs r JOIN attempts a ON r.id = a.run_id
    WHERE r.mode = 'live' AND a.number = (
      SELECT MAX(number) FROM attempts WHERE run_id = r.id
    )
    ORDER BY r.rowid DESC LIMIT 20
  `).all().map(row => ({
    id: String(row.id),
    provider: String(row.provider),
    started: String(row.created_at),
    state: String(row.state),
    elapsed: typeof row.elapsed_ms === "number" ? row.elapsed_ms : null,
    verification: String(row.verification),
    patch: row.state === "captured" ? String(row.patch_path) : null,
  })));
}

parentPort!.postMessage(recentRuns());
