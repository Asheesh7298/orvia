import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

export function sampleRepo(parent: string) {
  const repo = join(parent, "sample repo");
  mkdirSync(repo);
  git(repo, "init", "--quiet");
  writeFileSync(join(repo, "value.txt"), "old\n");
  writeFileSync(join(repo, "remove.txt"), "remove\n");
  writeFileSync(join(repo, ".gitignore"), "ignored.txt\n");
  writeFileSync(join(repo, "ignored.txt"), "private\n");
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "--quiet", "-s", "-m", "test: seed sample files");
  return repo;
}

export function cartRepo(parent: string) {
  const repo = sampleRepo(parent);
  copyFileSync("fixtures/cart/cart.ts", join(repo, "cart.ts"));
  git(repo, "add", "cart.ts");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-qs", "-m", "test: seed cart");
  symlinkSync(resolve("tests/helpers/cart-agent.ts"), join(parent, "codex"));
  mkdirSync(join(parent, ".orvia"), { recursive: true });
  writeFileSync(join(parent, ".orvia/config.json"), JSON.stringify({ order: ["codex"] }));
  return repo;
}
