import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { ProviderId } from "../providers/adapter.ts";
import type { Candidate, Category } from "../router/route.ts";
import { historyPath } from "./database.ts";

export const windowSize = 20;

export type Sample = {
  id: ProviderId;
  runs: number;
  passed: number;
  attempts: number;
  tokens: number | null;
  elapsedMs: number | null;
};

// Limit by run before summing attempts. A repair adds work, a recheck adds none.
// The read touches neither task text nor provider transcripts.
const query = `
  WITH recent AS (
    SELECT r.id, r.verification
    FROM runs r JOIN run_routes t ON t.run_id = r.id
    WHERE r.mode = 'live' AND r.provider = ? AND t.category = ? AND t.model IS ?
      AND r.verification IN ('passed', 'failed')
      AND EXISTS (SELECT 1 FROM attempts a WHERE a.run_id = r.id AND a.state = 'captured')
      AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.run_id = r.id AND a.state <> 'captured')
    ORDER BY r.rowid DESC LIMIT ?
  )
  SELECT COUNT(DISTINCT recent.id) AS runs,
         COUNT(DISTINCT CASE WHEN verification = 'passed' THEN recent.id END) AS passed,
         COUNT(*) AS attempts,
         CASE WHEN COUNT(input_tokens + output_tokens) = COUNT(*)
           THEN SUM(input_tokens + output_tokens) END AS tokens,
         CASE WHEN COUNT(elapsed_ms) = COUNT(*) THEN SUM(elapsed_ms) END AS elapsedMs
  FROM recent JOIN attempts a ON a.run_id = recent.id
`;

function metric(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// Preview must never create or migrate a database. If this optional read fails,
// keep the ordinary decision. Live execution still requires a working history.
export function routingSamples(kind: Category, candidates: Candidate[]): Sample[] | null {
  const path = historyPath();
  const eligible = candidates.filter(candidate => candidate.access.eligible);
  if (!existsSync(path)) {
    return eligible.map(({ id }) => ({ id, runs: 0, passed: 0, attempts: 0, tokens: null, elapsedMs: null }));
  }
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(path, { readOnly: true, timeout: 250 });
    db.exec("BEGIN");
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 1) return null;
    const read = db.prepare(query);
    return eligible.map(({ id, access }) => {
      const row = read.get(id, kind, access.model ?? null, windowSize)!;
      return {
        id, runs: Number(row.runs), passed: Number(row.passed), attempts: Number(row.attempts),
        tokens: metric(row.tokens), elapsedMs: metric(row.elapsedMs),
      };
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
