import { dirname, join } from "node:path";
import { renameSync, writeFileSync } from "node:fs";
import type { Attempt, Usage } from "../types.ts";
import { AgentStop } from "../runner/process.ts";
import { history } from "./database.ts";
import type { Saved } from "./runs.ts";

export async function captureAttempt(run: Saved, execute: (record: (usage: Usage) => void) => Promise<Attempt>) {
  const start = performance.now();
  let attempt: Attempt;
  try {
    attempt = await execute(usage => recordUsage(run, usage));
  } catch (error) {
    const state = error instanceof AgentStop ? error.state : "failed";
    finish(run, state, start);
    throw error;
  }
  const temp = run.patchPath + ".tmp";
  writeFileSync(temp, attempt.patch, { flag: "wx", mode: 0o600, flush: true });
  renameSync(temp, run.patchPath);
  finish(run, "captured", start);
  return attempt;
}

// A completed turn can report usage even if Git later finds no changes.
function recordUsage(run: Saved, { input, output }: Usage) {
  history(db => {
    db.prepare("UPDATE attempts SET input_tokens = ?, output_tokens = ? WHERE run_id = ? AND number = ?")
      .run(input, output, run.id, run.number);
    if (run.number === 1) {
      db.prepare("UPDATE run_routes SET input_tokens = ?, output_tokens = ? WHERE run_id = ?")
        .run(input, output, run.id);
    }
  });
}

function finish(run: Saved, state: string, start: number) {
  history(db => {
    const result = db.prepare(`UPDATE attempts SET state = ?, elapsed_ms = ?
      WHERE run_id = ? AND number = ? AND state = 'running'`)
      .run(state, Math.round(performance.now() - start), run.id, run.number);
    if (result.changes !== 1) throw new Error("Attempt is no longer active.");
    if (state === "captured") {
      db.prepare("UPDATE runs SET patch_path = ?, verification = 'not_run' WHERE id = ?")
        .run(run.patchPath, run.id);
    }
  });
}

// Claim the only remaining attempt before invoking the provider.
export function reserveRepair(first: Saved): Saved {
  const patchPath = join(dirname(first.patchPath), "repair.patch");
  return history(db => {
    const result = db.prepare(`INSERT INTO attempts (run_id, number, state, patch_path)
      SELECT id, 2, 'running', ? FROM runs
      WHERE id = ? AND mode = 'live' AND verification = 'failed' AND patch_path = ?
      ON CONFLICT (run_id, number) DO NOTHING`).run(patchPath, first.id, first.patchPath);
    if (result.changes !== 1) throw new Error("Repair already requested or no longer eligible.");
    return { id: first.id, number: 2, patchPath };
  });
}
