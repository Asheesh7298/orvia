import { renameSync, writeFileSync } from "node:fs";
import type { Attempt, Usage } from "../types.ts";
import { AgentStop } from "../runner/process.ts";
import { history } from "./database.ts";
import type { Saved } from "./runs.ts";

export async function captureAttempt(run: Saved, execute: () => Promise<Attempt>) {
  const start = performance.now();
  let attempt: Attempt;
  try {
    attempt = await execute();
  } catch (error) {
    const state = error instanceof AgentStop ? error.state : "failed";
    finish(run, state, start);
    throw error;
  }
  const temp = run.patchPath + ".tmp";
  writeFileSync(temp, attempt.patch, { flag: "wx", mode: 0o600, flush: true });
  renameSync(temp, run.patchPath);
  finish(run, "captured", start, attempt.usage);
  return attempt;
}

function finish(run: Saved, state: string, start: number, usage?: Usage) {
  history(db => {
    const input = usage?.input ?? null;
    const output = usage?.output ?? null;
    const result = db.prepare(`UPDATE attempts SET state = ?, elapsed_ms = ?, input_tokens = ?, output_tokens = ?
      WHERE run_id = ? AND number = ? AND state = 'running'`)
      .run(state, Math.round(performance.now() - start), input, output, run.id, run.number);
    if (result.changes !== 1) throw new Error("Attempt is no longer active.");
    if (run.number === 1) {
      db.prepare("UPDATE run_routes SET input_tokens = ?, output_tokens = ? WHERE run_id = ?")
        .run(input, output, run.id);
    }
    if (state === "captured") {
      db.prepare("UPDATE runs SET patch_path = ?, verification = 'not_run' WHERE id = ?")
        .run(run.patchPath, run.id);
    }
  });
}
