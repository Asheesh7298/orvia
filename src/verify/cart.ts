import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git } from "../runner/checkout.ts";

const original = new URL("../../fixtures/cart/cart.ts", import.meta.url);
export const maxPatchBytes = 1024 * 1024;

export function targetsSampleCart(diff: string) {
  const index = /^diff --git a\/cart\.ts b\/cart\.ts\nindex ([a-f0-9]{7,40})\.\./.exec(diff)?.[1];
  if (!index || diff.includes("\ndiff --git ")) return false;
  const source = readFileSync(original);
  const blob = createHash("sha1").update(`blob ${source.length}\0`).update(source).digest("hex");
  return blob.startsWith(index);
}

export class PatchRejected extends Error {}

export function requireCart(repo: string, base: string) {
  if (!git(repo, "ls-tree", base, "--", "cart.ts").startsWith("100644 blob ") ||
      git(repo, "show", `${base}:cart.ts`) !== readFileSync(original, "utf8")) {
    throw new Error("Cart verification requires the original fixtures/cart/cart.ts at the repository root.");
  }
}

function applyPatch(cwd: string, patch: string) {
  if (!patch.trim() || Buffer.byteLength(patch) > maxPatchBytes) {
    throw new PatchRejected("Expected a nonempty cart patch up to 1 MiB.");
  }
  writeFileSync(join(cwd, "input.patch"), patch);
  let stats;
  try {
    stats = git(cwd, "apply", "--numstat", "-z", "input.patch");
  } catch {
    throw new PatchRejected("Invalid Git patch.");
  }
  if (!/^\d+\t\d+\tcart\.ts\0$/.test(stats)) {
    throw new PatchRejected("Only edits to cart.ts are allowed. Evaluator files are protected.");
  }

  // Apply to Git's index first. Materialize only the reviewed, regular file.
  try {
    git(cwd, "apply", "--cached", "--whitespace=nowarn", "input.patch");
  } catch {
    throw new PatchRejected("Patch does not apply to the original cart.");
  }
  const index = git(cwd, "ls-files", "--stage", "-z");
  if (!/^100644 [a-f0-9]+ 0\tcart\.ts\0$/.test(index)) {
    throw new PatchRejected("The patch must preserve cart.ts as a regular, non-executable file.");
  }
}

export async function withCart<T>(patch: string | null, check: (file: string) => Promise<T>) {
  const cwd = mkdtempSync(join(tmpdir(), "orvia-cart-"));
  const file = join(cwd, "cart.ts");
  try {
    git(cwd, "init", "--quiet");
    const source = readFileSync(original);
    writeFileSync(file, source, { mode: 0o644 });
    git(cwd, "add", "--", "cart.ts");
    if (patch !== null) applyPatch(cwd, patch);
    git(cwd, "checkout-index", "--force", "--", "cart.ts");
    if (!existsSync(file) || statSync(file).size > maxPatchBytes) {
      throw new PatchRejected("Missing or oversized cart.ts.");
    }
    if (patch !== null && readFileSync(file).equals(source)) throw new PatchRejected("No cart changes.");
    // The container reader may have a different UID. The parent directory stays private.
    chmodSync(file, 0o644);
    return await check(file);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
