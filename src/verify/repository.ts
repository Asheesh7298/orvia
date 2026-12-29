import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { git } from "../runner/checkout.ts";
import { checkLimit } from "../runner/budget.ts";
import { repositoryBrowser } from "./repository-browser.ts";
import { containerArgs, execute, type Check } from "./docker.ts";

export type Source = { repository: string; base: string };
const scripts = z.object({ scripts: z.record(z.string(), z.string()) });

const browserResult = z.object({
  status: z.enum(["passed", "failed", "unavailable"]),
  detail: z.string().max(1600),
  screenshots: z.array(z.base64().max(700000)).max(2),
});

async function runScript(stage: "test" | "typecheck" | "browser", folder: string, modules: string | null,
  directory: string, signal: AbortSignal): Promise<Check> {
  const browser = stage === "browser";
  try {
    signal.throwIfAborted();
    const result = await execute(signal, name => [
      ...containerArgs(name),
      "--mount", `type=bind,src=${folder},dst=/source,readonly`,
      ...(modules ? ["--mount", `type=bind,src=${modules},dst=/work/node_modules,readonly`] : []),
      "--env", "HOME=/tmp", "--env", "CI=true", "--tmpfs", "/work:rw,uid=1000,gid=1000,size=256m", "--workdir", "/work",
      ...(browser ? ["--env", "E2E_TELEMETRY_DISABLED=1", "orvia-cart:1"] : ["node:24-bookworm-slim"]),
      "sh", "-ec", 'cp -R /source/. . || exit 125; exec node "$@"', "orvia",
      ...(browser ? ["--input-type=module", "-e", repositoryBrowser] : ["--run", stage]),
    ]);
    if (browser && result.code === 0) {
      const report = browserResult.parse(JSON.parse(result.output));
      if (report.status === "unavailable") throw new Error("No complete browser result");
      for (const [i, image] of report.screenshots.entries()) {
        const png = Buffer.from(image, "base64");
        if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") continue;
        writeFileSync(join(directory, `repository-browser-${i + 1}.png`), png, { flag: "wx", mode: 0o600 });
      }
      return { name: stage, status: report.status, detail: report.detail.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, " "), modelCalls: 0 };
    }
    if (!browser && result.code === 0) return { name: stage, status: "passed", detail: "" };
    if (!browser && result.code !== 125 && result.code !== 126 && result.code !== 127 && result.code !== 137) {
      return { name: stage, status: "failed", detail: `Script exited with code ${result.code}.` };
    }
  } catch {
    // Docker may be offline or the shared deadline may have elapsed.
  }
  return { name: stage, status: "unavailable", detail: signal.aborted ? "Verification timed out." :
    browser ? "Check the browser image (pnpm prepare:cart), installed e2e dependencies and the test:e2e report." :
      "Check Docker, the local node:24-bookworm-slim image and installed dependencies." };
}

export async function verifyRepository(source: Source, patch: string, directory: string) {
  const root = mkdtempSync(join(tmpdir(), "orvia-verify-"));
  const folder = join(root, "source");
  const checks: Check[] = [];
  const signal = AbortSignal.timeout(checkLimit);
  let problem = "The saved repository or base commit is unavailable. Check Git and the repository path.";
  try {
    const repo = source.repository;
    if (!isAbsolute(repo) || realpathSync(repo) !== repo || !/^[0-9a-f]{40}$/.test(source.base) ||
        git(repo, "rev-parse", "--show-toplevel") !== repo + "\n") throw new Error("Missing source");
    mkdirSync(folder, { mode: 0o755 });
    git(folder, "init", "--quiet");
    git(folder, "fetch", "--depth=1", "--no-tags", "--no-write-fetch-head", repo, source.base);
    git(folder, "read-tree", source.base);
    problem = "Expected a root package.json with a test script and a typecheck script for TypeScript.";
    const manifest = scripts.parse(JSON.parse(git(folder, "show", ":package.json"))).scripts;
    const input = join(root, "input.patch");
    writeFileSync(input, patch);
    problem = "The patch could not be applied to the saved commit.";
    git(folder, "apply", "--cached", "--whitespace=nowarn", input);
    problem = "Changes to package files, dependency locks, TypeScript configuration or node_modules are unsupported.";
    const protectedFiles = git(folder, "diff", "--cached", "--no-renames", "--name-only", source.base, "--",
      "package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "tsconfig*.json", ".npmrc", "node_modules");
    if (protectedFiles || git(folder, "ls-files", "--", "node_modules").trim()) {
      throw new Error("Unsupported project change");
    }
    const typed = !!git(folder, "ls-files", "--", "tsconfig.json", "*.ts", "*.tsx", "*.mts", "*.cts").trim();
    if (!manifest.test?.trim() || (typed && !manifest.typecheck?.trim())) {
      problem = "A test script is required. TypeScript also requires a typecheck script.";
      throw new Error(problem);
    }
    problem = "Could not prepare the temporary checkout or mount local dependencies.";
    git(folder, "checkout-index", "--all");
    rmSync(join(folder, ".git"), { recursive: true });
    chmodSync(folder, 0o755);
    const dependencies = join(repo, "node_modules");
    const modules = existsSync(dependencies) ? realpathSync(dependencies) : null;
    if ((modules && (modules !== dependencies || /[,\n"]/.test(modules))) || /[,\n"]/.test(folder)) {
      throw new Error("Unsupported mount");
    }
    checks.push({ name: "patch", status: "passed", detail: "" });
    if (manifest.typecheck?.trim()) checks.push(await runScript("typecheck", folder, modules, directory, signal));
    checks.push(checks.at(-1)?.status === "passed" ? await runScript("test", folder, modules, directory, signal) :
      { name: "test", status: "skipped", detail: "Type checking did not pass." });
    if (manifest["test:e2e"]?.trim()) checks.push(checks.at(-1)?.status === "passed"
      ? await runScript("browser", folder, modules, directory, signal)
      : { name: "browser", status: "skipped", detail: "Project checks did not pass." });
  } catch {
    checks.push({ name: "patch", status: "unavailable",
      detail: problem });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const status = checks.some(check => check.status === "unavailable") ? "unavailable" :
    checks.some(check => check.status === "failed") ? "failed" : "passed";
  const report = { status, checks } as const;
  writeFileSync(join(directory, "report.json"), JSON.stringify(report, null, 2), { flag: "wx", mode: 0o600 });
  return report;
}
