import { existsSync } from "node:fs";
import { parentPort } from "node:worker_threads";
import { z } from "zod";
import { history, historyPath } from "../../../src/storage/database.ts";
import type { RecentRepository } from "../bridge.ts";

function list(): RecentRepository[] {
  if (!existsSync(historyPath())) return [];
  return history(db => {
    const rows = db.prepare(`
      WITH recent AS (
        SELECT s.repository AS path, MIN(r.rowid) AS first_run, MAX(r.rowid) AS last_run
        FROM runs r JOIN run_sources s ON s.run_id = r.id
        WHERE r.mode = 'live'
        GROUP BY s.repository
        ORDER BY last_run DESC LIMIT 8
      )
      SELECT r.id, recent.path
      FROM recent JOIN runs r ON r.rowid = recent.first_run
      ORDER BY recent.last_run DESC
    `).all();
    return z.array(z.object({ id: z.uuid(), path: z.string().min(1) })).parse(rows);
  });
}

parentPort!.postMessage(list());
