import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { publicationPlan, pushPatch } from "../src/runner/publish.ts";
import { git, sampleRepo } from "./repository.ts";
import { publishingFixture } from "./publishing.ts";

let home: string;
beforeEach(() => { home = mkdtempSync(join(tmpdir(), "orvia-publish-test-")); });
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

function staged() {
  const repo = sampleRepo(home);
  const remote = publishingFixture(home, repo);
  const source = { repository: repo, base: git(repo, "rev-parse", "HEAD").trim(),
    branch: git(repo, "branch", "--show-current").trim() };
  writeFileSync(join(repo, "value.txt"), "changed\n");
  git(repo, "add", "value.txt");
  const tree = git(repo, "write-tree").trim();
  const diff = git(repo, "diff", "--cached");
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", home);
  return { repo, remote, source, tree, diff };
}

it("refuses a different push destination and additional staged changes", () => {
  const { repo, source, tree } = staged();
  git(repo, "remote", "set-url", "--push", "origin", "git@github.com:example/other.git");
  const preview = () => publicationPlan(source, tree, randomUUID(), "fix: update");
  expect(preview).toThrow("matching origin");
  git(repo, "remote", "set-url", "--push", "origin", "git@github.com:example/project.git");
  git(repo, "rm", "remove.txt");
  expect(preview).toThrow("staged patch");
});

it("refuses mismatched verified content, existing remote branches and changed bases", () => {
  const { remote, source, tree, diff } = staged();
  const plan = publicationPlan(source, tree, randomUUID(), "fix: update");
  expect(() => pushPatch(plan, source, diff.replace("+changed", "+other"))).toThrow("tree mismatch");
  git(remote, "branch", plan.branch, source.base);
  expect(() => pushPatch(plan, source, diff)).toThrow("already exists");
  expect(git(remote, "rev-parse", plan.branch).trim()).toBe(source.base);
  git(remote, "branch", "-D", plan.branch);
  git(remote, "update-ref", "-d", "refs/heads/" + plan.base);
  expect(() => pushPatch(plan, source, diff)).toThrow("Remote base moved");
  expect(git(remote, "branch", "--list", plan.branch)).toBe("");
}, 15000);
