import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { history, historyPath, storageRoot } from "./database.ts";

// A separate SQLite file gives us a process lock released by the OS on exit.
// History remains readable during a long agent call or browser check.
function acquire() {
  mkdirSync(storageRoot(), { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(storageRoot(), "active.sqlite"));
  try {
    lock.exec("BEGIN EXCLUSIVE");
    return lock;
  } catch (error) {
    lock.close();
    if ((error as { errcode?: number }).errcode === 5) return null; // SQLITE_BUSY
    throw error;
  }
}

function recover() {
  if (!existsSync(historyPath())) return;
  history(db => {
    for (const row of db.prepare("SELECT * FROM attempts WHERE state = 'running'").all()) {
      // Only a complete, atomically renamed patch can survive as a candidate.
      const captured = existsSync(String(row.patch_path));
      db.prepare("UPDATE attempts SET state = ? WHERE run_id = ? AND number = ?")
        .run(captured ? "captured" : "interrupted", row.run_id!, row.number!);
      if (captured) {
        db.prepare("UPDATE runs SET patch_path = ?, verification = 'not_run' WHERE id = ?")
          .run(row.patch_path!, row.run_id!);
      }
    }
  });
}

export async function withSlot<T>(work: () => Promise<T>) {
  const lock = acquire();
  if (!lock) throw new Error("Another Orvia task is active. No new attempt started.");
  try {
    recover();
    return await work();
  } finally {
    lock.close();
  }
}

// A reader can reconcile a crashed writer, but must never interrupt a live one.
export function recoverIfIdle() {
  const lock = acquire();
  if (!lock) return;
  try {
    recover();
  } finally {
    lock.close();
  }
}
