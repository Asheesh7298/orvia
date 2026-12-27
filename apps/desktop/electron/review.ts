import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { withSlot } from "../../../src/storage/active.ts";
import { targetsSampleCart } from "../../../src/verify/cart.ts";
import { checkSaved } from "../../../src/cli/verify.ts";
import { history } from "../../../src/storage/database.ts";
import { getRun } from "../../../src/storage/runs.ts";
import type { RunReview } from "../bridge.ts";

function preview(path: string) {
  if (realpathSync(path) !== path) throw new Error("Unexpected patch path.");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || !stat.size) throw new Error("Invalid patch.");
    const bytes = Buffer.alloc(Math.min(stat.size, 512 * 1024));
    const count = readSync(fd, bytes);
    const lines = bytes.toString("utf8", 0, count).split("\n", 4001);
    const truncated = lines.length > 4000 || count < stat.size;
    if (truncated) lines.pop();
    const diff = lines.join("\n");
    const eligible = !truncated && targetsSampleCart(diff);
    return { diff, truncated, cartDigest: eligible ? createHash("sha256").update(diff).digest("hex") : null };
  } finally {
    closeSync(fd);
  }
}

function review(id: string): RunReview {
  const run = getRun(id);
  if (run.mode !== "live") throw new Error("Expected a live run.");
  const metadata = history(db => {
    const source = db.prepare("SELECT repository, branch, base FROM run_sources WHERE run_id = ?").get(id);
    const latest = db.prepare(`
      SELECT directory, verdict FROM verifications WHERE run_id = ? AND attempt = ?
      ORDER BY rowid DESC LIMIT 1
    `).get(id, run.number);
    const checks = latest ? db.prepare(`
      SELECT name, status, detail FROM checks WHERE directory = ? AND run_id = ? AND attempt = ?
      ORDER BY rowid
    `).all(latest.directory!, id, run.number) : [];
    return {
      source: source ? {
        repository: String(source.repository), branch: String(source.branch), base: String(source.base),
      } : null,
      verification: String(latest?.verdict ?? "not_run"),
      checks: checks.map(row => ({
        name: String(row.name), status: String(row.status), detail: String(row.detail).slice(0, 2048),
      })),
    };
  });
  return { ...metadata, ...preview(run.patchPath), attempt: run.number };
}

const { id, digest } = workerData;
if (digest) {
  await withSlot(async () => {
    const run = getRun(id);
    if (run.mode !== "live") throw new Error("Expected a live run.");
    await checkSaved(run, false, Infinity, path => {
      const patch = preview(path);
      if (patch.cartDigest !== digest) throw new Error("Reload the patch before verification.");
      return patch.diff;
    });
  });
}
parentPort!.postMessage(review(id));
