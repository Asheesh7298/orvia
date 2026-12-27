import { isUtf8 } from "node:buffer";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { storageRoot } from "../storage/runs.ts";

export function git(cwd: string, ...args: string[]) {
  const result = spawnSync("git", ["--no-optional-locks", "-c", "core.hooksPath=/dev/null", ...args], {
    cwd, timeout: 30_000, killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024,
    env: {
      PATH: process.env.PATH, HOME: homedir(), GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: dirname(cwd),
    },
    stdio: ["ignore", "pipe", "ignore"],
  });
  const code = result.error && "code" in result.error ? result.error.code : undefined;
  if (code === "ENOENT") throw new Error("Git or repository directory is missing.");
  if (code === "ENOBUFS") throw new Error("Git output exceeds 16 MiB.");
  if (result.status !== 0) throw new Error(`Git ${args[0]} failed. Check the repository and its HEAD commit.`);
  if (!isUtf8(result.stdout)) throw new Error("Git output is not valid UTF-8.");
  return result.stdout.toString();
}

function requireOutside(source: string, path: string) {
  const target = realpathSync(path);
  if (target === source || target.startsWith(source + sep)) {
    throw new Error("Choose a temporary directory and home outside the source repository.");
  }
}

export function inspectSource(repository: string) {
  const source = realpathSync(repository);
  if (git(source, "rev-parse", "--show-toplevel") !== source + "\n") {
    throw new Error("Select the root of the Git repository.");
  }
  if (git(source, "status", "--porcelain", "--untracked-files=normal", "--ignore-submodules=none")) {
    throw new Error("The source must be clean. Commit or stash changes and untracked files first.");
  }
  const base = git(source, "rev-parse", "--verify", "HEAD^{commit}").trim();
  const storage = storageRoot();
  requireOutside(source, tmpdir());
  requireOutside(source, homedir());
  for (const path of [storage, join(storage, "runs"), join(storage, "history.sqlite")]) {
    if (existsSync(path)) requireOutside(source, path);
  }

  return { source, base, branch: git(source, "branch", "--show-current").trim() };
}

export async function capturePatch(
  repository: string, edit: (cwd: string) => Promise<void>, expectedBase?: string,
) {
  const { source, base } = inspectSource(repository);
  if (expectedBase && expectedBase !== base) {
    throw new Error("The source commit changed during routing. Run again to refresh the context.");
  }
  const cwd = mkdtempSync(join(tmpdir(), "orvia-run-"));
  try {
    // Fetch the pinned commit without a shared index, hard links or a configured remote.
    git(cwd, "init", "--quiet");
    git(cwd, "fetch", "--depth=1", "--no-tags", "--no-write-fetch-head", source, base);
    git(cwd, "checkout", "--detach", base);
    await edit(cwd);

    git(cwd, "add", "-A", "--", ".");
    const patch = git(cwd, "diff", "--cached", "--binary", "--no-ext-diff", "--no-textconv", base, "--");
    if (!patch) throw new Error("The agent produced no changes.");
    return patch;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
