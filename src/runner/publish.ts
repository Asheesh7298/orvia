import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { checkCheckout } from "./apply.ts";
import { git } from "./checkout.ts";

export const pullTitle = z.string().trim().min(1).max(120).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u);
type Source = Parameters<typeof checkCheckout>[0];

function run(cwd: string, program: "gh" | "git", args: string[], input?: string) {
  const env: NodeJS.ProcessEnv = { GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" };
  for (const key of ["HOME", "PATH", "GH_CONFIG_DIR", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  // Read the user's Git configuration only for identity. Never use URL rewrites for publication.
  if (program === "git" && args[0] !== "config") {
    env.GIT_CONFIG_GLOBAL = "/dev/null";
    env.GIT_CONFIG_NOSYSTEM = "1";
  }
  try {
    return execFileSync(program, args, {
      env, cwd, input: input ?? "", encoding: "utf8", stdio: "pipe",
      timeout: 30000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
    }).trim();
  } catch {
    throw new Error("Check Git identity, GitHub CLI login, repository permissions and connectivity.");
  }
}

function githubRepo(url: string) {
  const repo = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(url)?.[1];
  if (!repo || /^\.{1,2}$/.test(repo.split("/")[1]!)) throw new Error("Expected a single GitHub origin.");
  return repo;
}

export function publicationPlan(source: Source, tree: string, id: string, title: string) {
  checkCheckout(source, tree);
  const cwd = source.repository;
  const repo = githubRepo(git(cwd, "remote", "get-url", "--all", "origin").trim());
  if (!source.branch || githubRepo(git(cwd, "remote", "get-url", "--push", "--all", "origin").trim()) !== repo) {
    throw new Error("Expected a named branch and matching origin URLs.");
  }
  const identity = (field: string) => pullTitle.parse(run(cwd, "git", ["config", "--get", "user." + field]));
  const login = run(cwd, "gh", ["api", "--hostname", "github.com", "user", "--jq", ".login"]);
  const metadata = z.object({ full_name: z.string(), private: z.boolean(), permissions: z.object({ push: z.literal(true) }) })
    .parse(JSON.parse(run(cwd, "gh", ["api", "--hostname", "github.com", "repos/" + repo])));
  if (metadata.full_name !== repo || !/^[\w-]+$/.test(login)) throw new Error("GitHub identity mismatch.");
  return {
    repo, login, private: metadata.private, name: identity("name"), email: identity("email"),
    title: pullTitle.parse(title), branch: "orvia/" + z.uuid().parse(id), base: source.branch, sha: source.base, tree,
  };
}

export type PublicationPlan = ReturnType<typeof publicationPlan>;

export function pushPatch(plan: PublicationPlan, source: Source, diff: string) {
  const dir = mkdtempSync(join(tmpdir(), "orvia-publish-"));
  try {
    // Build the exact verified tree in a private index. Leave the user's branch and index alone.
    git(dir, "init", "--quiet", "--initial-branch=" + plan.branch);
    git(dir, "fetch", "--depth=1", "--no-tags", "--no-write-fetch-head", source.repository, plan.sha);
    git(dir, "update-ref", "HEAD", plan.sha);
    git(dir, "read-tree", plan.sha);
    writeFileSync(join(dir, "input.patch"), diff, { mode: 0o600, flag: "wx" });
    git(dir, "apply", "--cached", "--whitespace=nowarn", "input.patch");
    if (git(dir, "write-tree").trim() !== plan.tree) throw new Error("Staged tree mismatch.");
    git(dir, "-c", "user.name=" + plan.name, "-c", "user.email=" + plan.email, "commit", "-s", "-m", plan.title);
    const commit = git(dir, "rev-parse", "HEAD").trim();
    const remote = "https://github.com/" + plan.repo + ".git";
    const network = (...args: string[]) => run(dir, "git", ["-c", "core.hooksPath=/dev/null",
      "-c", "credential.helper=!gh auth git-credential", ...args]);
    const base = "refs/heads/" + plan.base;
    const head = "refs/heads/" + plan.branch;
    if (network("ls-remote", "--refs", remote, base, head) !== plan.sha + "\t" + base) {
      throw new Error("Remote base moved or publication branch already exists.");
    }
    checkCheckout(source, plan.tree);
    // Empty expected value requires an absent remote ref, even if it appears during the push.
    network("push", "--force-with-lease=" + head + ":", remote, commit + ":" + head);
    return commit;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function createDraft(plan: PublicationPlan, commit: string) {
  if (run(tmpdir(), "gh", ["api", "--hostname", "github.com", "user", "--jq", ".login"]) !== plan.login) {
    throw new Error("Active GitHub account changed.");
  }
  const body = { title: plan.title, head: plan.branch, base: plan.base, draft: true };
  const raw = run(tmpdir(), "gh", ["api", "--hostname", "github.com", "repos/" + plan.repo + "/pulls", "--method", "POST", "--input", "-"],
    JSON.stringify(body));
  return z.object({ number: z.int().positive(), head: z.object({ sha: z.literal(commit) }), draft: z.literal(true) })
    .parse(JSON.parse(raw)).number;
}
