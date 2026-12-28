import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git } from "./checkout.ts";

type Source = { repository: string; branch: string; base: string };

// Publication and rollback both require the exact tree staged by Orvia.
export function checkCheckout(source: Source, expectedTree?: string) {
  const { repository: repo, branch, base } = source;
  if (realpathSync(repo) !== repo || git(repo, "rev-parse", "--show-toplevel") !== repo + "\n" ||
      git(repo, "branch", "--show-current").trim() !== branch ||
      git(repo, "rev-parse", "--verify", "HEAD^{commit}").trim() !== base) {
    throw new Error("The recorded checkout, branch or commit changed.");
  }
  const gitDir = git(repo, "rev-parse", "--absolute-git-dir").trimEnd();
  const operations = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer", "index.lock"];
  if (operations.some(marker => existsSync(join(gitDir, marker)))) {
    throw new Error("Another Git operation is in progress.");
  }
  const status = git(repo, "status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none");
  if (expectedTree !== undefined) {
    if (git(repo, "write-tree").trim() !== expectedTree ||
        status.split("\n").some(line => line && line[1] !== " ")) {
      throw new Error("The staged patch or working files changed.");
    }
  } else if (status) {
    throw new Error("The checkout must be clean.");
  }
}

export function changeCheckout(source: Source, diff: string, expectedTree?: string) {
  checkCheckout(source, expectedTree);
  const repo = source.repository;
  // Use the approved bytes for both operations, never a mutable history path.
  const dir = mkdtempSync(join(tmpdir(), "orvia-apply-"));
  try {
    const file = join(dir, "reviewed.patch");
    writeFileSync(file, diff, { flag: "wx", mode: 0o600 });
    const flags = ["--index", "--whitespace=nowarn"];
    if (expectedTree !== undefined) flags.push("--reverse");
    git(repo, "apply", "--check", ...flags, file);
    git(repo, "apply", ...flags, file);
    return git(repo, "write-tree").trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
