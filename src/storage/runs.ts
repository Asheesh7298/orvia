import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Attempt, Task } from "../types.ts";
import type { verifyCart } from "../verify/index.ts";
import { history, historyPath, storageRoot } from "./database.ts";

export { storageRoot };

type Route = {
  repository: { source: string; branch: string; base: string };
  category: string;
  reason: string;
  paths: string[];
  model: string | null;
};

export type Saved = { id: string; number: number; patchPath: string };

export function saveRun(task: Task, attempt: Attempt) {
  return createRun(task, attempt.provider, attempt.patch);
}

export function startLive(task: Task, provider: string, route: Route) {
  return createRun(task, provider, undefined, route);
}

function createRun(task: Task, provider: string, patch?: string, route?: Route) {
  const id = randomUUID();
  const directory = join(storageRoot(), "runs", id);
  const patchPath = join(directory, "changes.patch");
  mkdirSync(join(storageRoot(), "runs"), { recursive: true, mode: 0o700 });
  mkdirSync(directory, { mode: 0o700 });
  try {
    if (patch !== undefined) writeFileSync(patchPath, patch, { flag: "wx", mode: 0o600 });
    history(db => {
      const { changes } = db.prepare(`
        INSERT INTO runs (id, task, provider, mode, verification, patch_path)
        VALUES (?, ?, ?, ?, 'not_run', ?)
      `).run(id, task.description, provider, route ? "live" : "simulated", patchPath);
      if (changes !== 1) throw new Error("Run was not saved to history.");
      if (route) {
        const { source, branch, base } = route.repository;
        db.prepare("INSERT INTO run_sources (run_id, repository, branch, base) VALUES (?, ?, ?, ?)")
          .run(id, source, branch, base);
        const result = db.prepare(`
          INSERT INTO run_routes (run_id, category, reason, paths_json, model)
          VALUES (?, ?, ?, ?, ?)
        `).run(id, route.category, route.reason, JSON.stringify(route.paths), route.model);
        if (result.changes !== 1) throw new Error("Route was not saved to history.");
      }
      db.prepare(`INSERT INTO attempts (run_id, number, state, patch_path)
        VALUES (?, 1, ?, ?)`).run(id, route ? "running" : "captured", patchPath);
    });
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
  return { id, number: 1, patchPath };
}

export function getRun(id: string) {
  if (!existsSync(historyPath())) throw new Error("Unknown run.");
  return history(db => {
    const row = db.prepare(`SELECT provider, mode, r.patch_path, a.number FROM runs r
      JOIN attempts a ON a.run_id = r.id AND a.patch_path = r.patch_path
      WHERE r.id = ? AND a.state = 'captured'`).get(id);
    const number = Number(row?.number);
    const patchPath = join(storageRoot(), "runs", id, number === 2 ? "repair.patch" : "changes.patch");
    if (!row || row.patch_path !== patchPath) throw new Error("Unknown run or no saved patch.");
    return { id, number, provider: row.provider, mode: row.mode, patchPath };
  });
}

export function verificationInput(patch: string, source?: { repository: string; base: string }) {
  const target = source ? "repository" : "cart";
  // Repository reports from before the browser check must be verified again.
  const digest = createHash("sha256")
    .update(JSON.stringify([source ? "repository-v2" : target, source?.repository, source?.base, patch])).digest("hex");
  return { target, digest };
}

export function recordVerification(
  input: ReturnType<typeof verificationInput>,
  run: Saved, directory: string, elapsed: number, report: Awaited<ReturnType<typeof verifyCart>>,
) {
  history(db => {
    const result = db.prepare("UPDATE runs SET verification = ? WHERE id = ? AND patch_path = ?")
      .run(report.status, run.id, run.patchPath);
    if (result.changes !== 1) throw new Error("Verification could not be recorded.");
    db.prepare("INSERT INTO verifications (directory, run_id, attempt, verdict, elapsed_ms) VALUES (?,?,?,?,?)")
      .run(directory, run.id, run.number, report.status, elapsed);
    db.prepare("INSERT INTO verification_inputs (directory, digest, target) VALUES (?,?,?)")
      .run(directory, input.digest, input.target);
    const insert = db.prepare(`INSERT INTO checks (run_id, attempt, directory, name, status, detail, model_calls)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const check of report.checks) {
      insert.run(run.id, run.number, directory, check.name, check.status, check.detail, check.modelCalls ?? null);
    }
  });
}
