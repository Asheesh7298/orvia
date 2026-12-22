import { existsSync } from "node:fs";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import { z } from "zod";
import { recoverIfIdle } from "../storage/active.ts";
import { history, historyPath } from "../storage/database.ts";

const selection = z.strictObject({ run: z.tuple([z.uuid()]).optional() });

export function historyCommand(name: "status" | "usage", values: unknown, help: string) {
  const args = selection.safeParse(values);
  if (!args.success) throw new Error(help);
  const id = args.data.run?.[0] ?? null;
  if (!existsSync(historyPath())) {
    if (id) throw new Error("Unknown run.");
    return console.log("No runs recorded.");
  }
  recoverIfIdle();
  history(db => {
    if (id && !db.prepare("SELECT 1 FROM runs WHERE id = ?").get(id)) throw new Error("Unknown run.");
    if (name === "status") status(db, id);
    else usage(db, id);
  });
}

function status(db: DatabaseSync, id: string | null) {
  const runs = db.prepare(`SELECT r.*, t.category, t.reason, t.model FROM runs r
    LEFT JOIN run_routes t ON t.run_id = r.id
    WHERE (? IS NULL OR id = ?) ORDER BY r.rowid DESC LIMIT 10`).all(id, id);
  const run = runs[0];
  if (!run) return console.log("No runs recorded.");
  console.log(`Run ID: ${run.id} (${run.created_at} UTC)`);
  console.log(`Provider: ${run.provider} (${run.mode})`);
  if (run.category) console.log(`Route: ${run.category}, ${run.reason}, model ${run.model ?? "unknown"}`);
  const attempts = db.prepare("SELECT * FROM attempts WHERE run_id = ? ORDER BY number").all(run.id!);
  for (const a of attempts) {
    console.log(`Attempt ${a.number}: ${a.state}, ${duration(a.elapsed_ms)}`);
    if (run.mode === "live") {
      console.log(`  Tokens: input ${a.input_tokens ?? "unknown"}, output ${a.output_tokens ?? "unknown"}`);
    }
    if (a.state === "captured" && run.provider !== "fixture:baseline") console.log(`  Patch: ${a.patch_path}`);
    const verification = db.prepare(`SELECT * FROM verifications WHERE run_id = ? AND attempt = ?
      ORDER BY rowid DESC LIMIT 1`).get(run.id!, a.number!);
    if (!verification) continue;
    const checks = db.prepare("SELECT name, status FROM checks WHERE directory = ? ORDER BY rowid")
      .all(verification.directory!);
    console.log(`  Checks: ${checks.map(c => c.name + " " + c.status).join(", ")} (${duration(verification.elapsed_ms)})`);
    console.log(`  Evidence: ${verification.directory}`);
  }
  console.log(`Verification: ${run.verification === "not_run" ? "not run" : run.verification}`);
  if (runs.length > 1) {
    console.log("Earlier runs:");
    for (const r of runs.slice(1)) console.log(`  ${r.id}  ${r.provider}  ${r.verification}`);
  }
}

function duration(ms: SQLOutputValue | undefined) {
  return typeof ms === "number" ? `${ms}ms` : "duration unknown";
}

// Count each run once even when a repair or multiple verifications exist.
function usage(db: DatabaseSync, id: string | null) {
  const groups = db.prepare(`SELECT provider, COALESCE(category, 'unknown') AS kind,
      COUNT(DISTINCT r.id) AS runs, COUNT(*) AS attempts, SUM(a.number = 2) AS repairs,
      COUNT(DISTINCT CASE WHEN verification = 'passed' THEN r.id END) AS passed,
      SUM(elapsed_ms) AS elapsed, COUNT(*) - COUNT(elapsed_ms) AS missing_time,
      SUM(a.input_tokens) AS inputs, COUNT(*) - COUNT(a.input_tokens) AS missing_input,
      SUM(a.output_tokens) AS outputs, COUNT(*) - COUNT(a.output_tokens) AS missing_output
    FROM runs r JOIN attempts a ON a.run_id = r.id
    LEFT JOIN run_routes t ON t.run_id = r.id
    WHERE mode = 'live' AND (? IS NULL OR r.id = ?)
    GROUP BY provider, kind ORDER BY provider, kind`).all(id, id);
  if (!groups.length) return console.log("No live attempts. Simulated runs are excluded.");
  for (const g of groups) {
    const attempts = g.attempts === 1 ? "1 attempt" : `${g.attempts} attempts`;
    const repairs = g.repairs === 1 ? "1 repair" : `${g.repairs} repairs`;
    console.log(`${g.provider} / ${g.kind}: ${g.passed}/${g.runs} verified, ${attempts}, ${repairs}`);
    console.log(`  Attempt time: ${metric(g.elapsed, g.missing_time, "ms")}`);
    console.log(`  Reported tokens: input ${metric(g.inputs, g.missing_input)}, output ${metric(g.outputs, g.missing_output)}`);
  }
  console.log("Billed amount: unknown. Estimated cost: unknown. Remaining quota: unknown.");
}

function metric(value: SQLOutputValue | undefined, missing: SQLOutputValue | undefined, unit = "") {
  if (value == null) return "unknown";
  return `${value}${unit}` + (missing ? ` known (${missing} unknown)` : "");
}
