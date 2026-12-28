import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { changeCheckout } from "../src/runner/apply.ts";
import { git, sampleRepo } from "./repository.ts";

let root: string, repo: string, patch: string;
let source: Parameters<typeof changeCheckout>[0];
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "orvia-apply-test-"));
  repo = sampleRepo(root);
  source = { repository: repo, branch: git(repo, "branch", "--show-current").trim(),
    base: git(repo, "rev-parse", "HEAD").trim() };
  writeFileSync(join(repo, "value.txt"), "new\n");
  patch = git(repo, "diff");
  git(repo, "restore", "value.txt");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("stages and reverses edits, additions and deletions without a commit", () => {
  git(repo, "rm", "remove.txt");
  writeFileSync(join(repo, "added.txt"), "added\n");
  git(repo, "add", "added.txt");
  const combined = patch + git(repo, "diff", "--cached");
  git(repo, "restore", "--staged", "--worktree", ".");
  const tree = changeCheckout(source, combined);
  expect(git(repo, "diff", "--cached", "--name-only")).toBe("added.txt\nremove.txt\nvalue.txt\n");
  expect(git(repo, "diff")).toBe("");
  changeCheckout(source, combined, tree);
  expect(git(repo, "status", "--porcelain")).toBe("");
  expect(git(repo, "rev-parse", "HEAD").trim()).toBe(source.base);
});

it("refuses a moved branch, wrong base, conflicting patch or dirty checkout", () => {
  expect(() => changeCheckout({ ...source, branch: "other" }, patch)).toThrow();
  expect(() => changeCheckout({ ...source, base: "0".repeat(40) }, patch)).toThrow();
  expect(() => changeCheckout(source, patch.replace("-old", "-missing"))).toThrow();
  writeFileSync(join(repo, "extra"), "keep");
  expect(() => changeCheckout(source, patch)).toThrow();
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("old\n");
});

it("protects later unstaged and staged edits during rollback", () => {
  const tree = changeCheckout(source, patch);
  writeFileSync(join(repo, "value.txt"), "mine\n");
  expect(() => changeCheckout(source, patch, tree)).toThrow();
  git(repo, "add", "value.txt");
  expect(() => changeCheckout(source, patch, tree)).toThrow();
  expect(git(repo, "show", ":value.txt")).toBe("mine\n");
});

it("does not replace an ignored local file when the patch adds the same path", () => {
  const addition = "diff --git a/ignored.txt b/ignored.txt\nnew file mode 100644\n" +
    "--- /dev/null\n+++ b/ignored.txt\n@@ -0,0 +1 @@\n+replacement\n";
  expect(() => changeCheckout(source, addition)).toThrow();
  expect(readFileSync(join(repo, "ignored.txt"), "utf8")).toBe("private\n");
});

it("leaves an in-progress merge alone even with a clean working tree", () => {
  writeFileSync(join(repo, ".git", "MERGE_HEAD"), source.base + "\n");
  expect(() => changeCheckout(source, patch)).toThrow("Git operation");
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("old\n");
});
