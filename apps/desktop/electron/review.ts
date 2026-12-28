import { isUtf8 } from "node:buffer";
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { withSlot } from "../../../src/storage/active.ts";
import { changeCheckout } from "../../../src/runner/apply.ts";
import { requireCart, targetsSampleCart } from "../../../src/verify/cart.ts";
import { checkSaved } from "../../../src/cli/verify.ts";
import { history } from "../../../src/storage/database.ts";
import { getRun, verificationInput } from "../../../src/storage/runs.ts";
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
    if (!truncated && !isUtf8(bytes)) throw new Error("Invalid patch encoding.");
    if (truncated) lines.pop();
    const diff = lines.join("\n");
    return { diff, truncated };
  } finally {
    closeSync(fd);
  }
}

function review(id: string): RunReview {
  const run = getRun(id);
  if (run.mode !== "live") throw new Error("Expected a live run.");
  const patch = preview(run.patchPath);
  const metadata = history(db => {
    const source = db.prepare("SELECT repository, branch, base FROM run_sources WHERE run_id = ?").get(id);
    const origin = source ? {
      repository: String(source.repository), branch: String(source.branch), base: String(source.base),
    } : null;
    const target = patch.truncated ? null : targetsSampleCart(patch.diff) ? "cart" :
      origin ? "repository" : null;
    const input = target ? verificationInput(patch.diff, target === "repository" ? origin! : undefined) : null;
    const results = db.prepare(`
      SELECT v.directory, v.verdict, v.elapsed_ms, i.digest, i.target, i.checked_at
      FROM verifications v LEFT JOIN verification_inputs i ON i.directory = v.directory
      WHERE v.run_id = ? AND v.attempt = ? ORDER BY v.rowid DESC LIMIT 10
    `).all(id, run.number);
    const checks = db.prepare(`
      SELECT name, status, detail FROM checks WHERE directory = ? AND run_id = ? AND attempt = ?
      ORDER BY rowid
    `);
    const reports = results.map((row): RunReview["reports"][number] => ({
      verdict: String(row.verdict),
      elapsed: Number(row.elapsed_ms),
      checkedAt: row.checked_at ? String(row.checked_at) : null,
      target: row.target ? String(row.target) : null,
      match: !input || !row.digest ? "unknown" : input.digest === row.digest ? "current" : "changed",
      checks: checks.all(row.directory!, id, run.number).map(check => ({
        name: String(check.name), status: String(check.status), detail: String(check.detail).slice(0, 2048),
      })),
    }));
    return { source: origin, target, reports } as const;
  });
  const { target } = metadata;
  const digest = !patch.truncated ? createHash("sha256")
    .update(JSON.stringify([id, run.number, metadata.source, target, patch.diff])).digest("hex") : null;
  const applied = history(db => db.prepare("SELECT digest FROM applied_patches WHERE run_id = ?").get(id));
  const latest = metadata.reports[0];
  const eligible = latest?.match === "current" && latest.verdict === "passed";
  const change = !metadata.source || !digest ? null : applied?.digest === digest ? "rollback" :
    !applied && eligible ? "apply" : null;
  return { ...metadata, ...patch, attempt: run.number, target, digest, change };
}

const { id, digest, action } = workerData;
if (digest) {
  await withSlot(async () => {
    const run = getRun(id);
    if (run.mode !== "live") throw new Error("Expected a live run.");
    const approved = review(id);
    if (!approved.target || approved.digest !== digest || approved.attempt !== run.number) {
      throw new Error("Reload the patch before verification.");
    }
    if (action) {
      if (action !== approved.change || !approved.source) throw new Error("Review this patch again.");
      const source = approved.source;
      if (approved.target === "cart") requireCart(source.repository, source.base);
      if (action === "apply") {
        const tree = changeCheckout(source, approved.diff);
        history(db => db.prepare("INSERT INTO applied_patches (run_id, digest, staged_tree) VALUES (?, ?, ?)")
          .run(id, digest, tree));
      } else {
        const receipt = history(db => db.prepare("SELECT staged_tree FROM applied_patches WHERE run_id = ? AND digest = ?")
          .get(id, digest));
        if (!receipt) throw new Error("No matching staged patch.");
        changeCheckout(source, approved.diff, String(receipt.staged_tree));
        history(db => db.prepare("DELETE FROM applied_patches WHERE run_id = ? AND digest = ?").run(id, digest));
      }
      return;
    }
    await checkSaved(run, false, Infinity, () => {
      const current = review(id);
      if (current.digest !== digest) throw new Error("Reload the patch before verification.");
      return current.diff;
    }, approved.target === "repository" ? approved.source! : undefined);
  });
}
parentPort!.postMessage(review(id));
