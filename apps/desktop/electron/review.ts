import { isUtf8 } from "node:buffer";
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { withSlot } from "../../../src/storage/active.ts";
import { createDraft, publicationPlan, pushPatch } from "../../../src/runner/publish.ts";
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

function screenshots(patchPath: string, directory: string) {
  const parent = dirname(patchPath);
  if (resolve(directory) !== directory || dirname(directory) !== parent ||
      !/^verification-[a-zA-Z0-9]+$/.test(directory.slice(parent.length + 1))) return [];
  const evidence: string[] = [];
  for (const number of [1, 2]) {
    const path = join(directory, `repository-browser-${number}.png`);
    try {
      if (realpathSync(path) !== path) continue;
      const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 512 * 1024) continue;
        const bytes = Buffer.alloc(stat.size);
        const count = readSync(fd, bytes);
        if (count === stat.size && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") {
          evidence.push("data:image/png;base64," + bytes.toString("base64"));
        }
      } finally {
        closeSync(fd);
      }
    } catch {
      // A screenshot can be missing if no image was captured or local evidence was removed.
    }
  }
  return evidence;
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
    const reports = results.map((row, index): RunReview["reports"][number] => ({
      verdict: String(row.verdict),
      elapsed: Number(row.elapsed_ms),
      checkedAt: row.checked_at ? String(row.checked_at) : null,
      target: row.target ? String(row.target) : null,
      match: !input || !row.digest ? "unknown" : input.digest === row.digest ? "current" : "changed",
      ...(index === 0 && row.target === "repository"
        ? { screenshots: screenshots(run.patchPath, String(row.directory)) } : {}),
      checks: checks.all(row.directory!, id, run.number).map(check => ({
        name: String(check.name), status: String(check.status), detail: String(check.detail).slice(0, 2048),
      })),
    }));
    const published = db.prepare("SELECT repository, branch, pull_number FROM published_patches WHERE run_id = ?").get(id);
    const publication = published ? {
      repository: String(published.repository), branch: String(published.branch),
      number: published.pull_number === null ? null : Number(published.pull_number),
    } : null;
    return { source: origin, target, reports, publication } as const;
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

const { id, digest, action, publication } = workerData;
if (publication) {
  const result = await withSlot(async () => {
    const current = review(id);
    const latest = current.reports[0];
    if (!current.source || current.digest !== digest || current.change !== "rollback" || current.publication ||
        latest?.match !== "current" || latest.verdict !== "passed") throw new Error("Review the staged patch again.");
    const row = history(db => db.prepare("SELECT staged_tree FROM applied_patches WHERE run_id = ? AND digest = ?")
      .get(id, digest));
    if (!row) throw new Error("Missing staged patch.");
    const plan = publicationPlan(current.source, String(row.staged_tree), id, publication.title);
    if (!publication.approved) return plan;
    if (JSON.stringify(publication.approved) !== JSON.stringify(plan)) throw new Error("Publication details changed.");
    const commit = pushPatch(plan, current.source, current.diff);
    history(db => db.prepare("INSERT INTO published_patches (run_id, repository, branch, commit_sha) VALUES (?,?,?,?)")
      .run(id, plan.repo, plan.branch, commit));
    let number;
    try {
      number = createDraft(plan, commit);
    } catch {
      // Never repeat a successful push when the PR request fails or times out.
      return review(id);
    }
    history(db => db.prepare("UPDATE published_patches SET pull_number = ? WHERE run_id = ?").run(number, id));
    return review(id);
  });
  parentPort!.postMessage(result);
} else {
  await handleReview();
}

async function handleReview() {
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
}
