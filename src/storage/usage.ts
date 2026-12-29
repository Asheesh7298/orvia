import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";

const usageGroup = z.object({
  provider: z.string(), kind: z.string(),
  runs: z.number(), attempts: z.number(), repairs: z.number(), passed: z.number(),
  elapsed: z.number().nullable(), missing_time: z.number(),
  inputs: z.number().nullable(), missing_input: z.number(),
  outputs: z.number().nullable(), missing_output: z.number(),
});
export type UsageGroup = z.infer<typeof usageGroup>;

// Count each run once even when a repair or multiple verifications exist.
export function liveUsage(db: DatabaseSync, id: string | null = null): UsageGroup[] {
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
  return usageGroup.array().parse(groups);
}
