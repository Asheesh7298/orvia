import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { capturePatch } from "../src/runner/checkout.ts";
import { git, sampleRepo } from "./repository.ts";

let parent: string;
let repo: string;
beforeEach(() => {
  parent = mkdtempSync(join(tmpdir(), "orvia-checkout-"));
  repo = sampleRepo(parent);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(parent, { recursive: true, force: true });
});

it("captures a reviewable patch from a separate checkout of HEAD", async () => {
  let copy = "";
  const patch = await capturePatch(repo, async (cwd) => {
    copy = cwd;
    expect(git(cwd, "rev-parse", "HEAD")).toBe(git(repo, "rev-parse", "HEAD"));
    expect(git(cwd, "remote")).toBe("");
    expect(existsSync(join(cwd, "ignored.txt"))).toBe(false);
    writeFileSync(join(cwd, "value.txt"), "new\n");
    unlinkSync(join(cwd, "remove.txt"));
    writeFileSync(join(cwd, "added file.bin"), Buffer.from([0, 1, 2]));
  });
  expect(existsSync(copy)).toBe(false);
  expect(git(repo, "status", "--porcelain")).toBe("");
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("old\n");
  const file = join(parent, "changes.patch");
  writeFileSync(file, patch);
  git(repo, "apply", file);
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("new\n");
  expect(existsSync(join(repo, "remove.txt"))).toBe(false);
  expect(readFileSync(join(repo, "added file.bin"))).toEqual(Buffer.from([0, 1, 2]));
});

it.each(["staged", "unstaged", "untracked"])("rejects %s changes before editing", async (state) => {
  writeFileSync(join(repo, state === "untracked" ? "new" : "value.txt"), "changed");
  if (state === "staged") git(repo, "add", ".");
  const edit = vi.fn();
  await expect(capturePatch(repo, edit)).rejects.toThrow("must be clean");
  expect(edit).not.toHaveBeenCalled();
});

it("rejects a temporary directory inside the source", async () => {
  vi.stubEnv("TMPDIR", repo);
  await expect(capturePatch(repo, vi.fn())).rejects.toThrow("outside the source");
});

it.each(["failed", "no changes"])("cleans up after an edit with %s", async (reason) => {
  let copy = "";
  await expect(capturePatch(repo, async (cwd) => {
    copy = cwd;
    if (reason === "failed") throw new Error(reason);
  })).rejects.toThrow(reason);
  expect(copy).not.toBe("");
  expect(existsSync(copy)).toBe(false);
});

it("never edits a different commit if HEAD changes during provider selection", async () => {
  const expected = git(repo, "rev-parse", "HEAD").trim();
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-qs", "--allow-empty", "-m", "test: change the selected commit");
  const edit = vi.fn();
  await expect(capturePatch(repo, edit, expected)).rejects.toThrow("changed during routing");
  expect(edit).not.toHaveBeenCalled();
});
