import assert from "node:assert/strict";
import { cpSync, realpathSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { verifyRepository } from "../src/verify/repository.ts";
import { git, sampleRepo } from "./repository.ts";

const root = mkdtempSync(join(tmpdir(), "orvia-node-test-"));
try {
  const repo = sampleRepo(root);
  writeFileSync(join(repo, "package.json"), JSON.stringify({
    scripts: { typecheck: "node node_modules/typescript/bin/tsc --noEmit index.ts", test: "node --test test.mjs" },
  }));
  writeFileSync(join(repo, "index.ts"), "export const value: number = 1;\n");
  writeFileSync(join(repo, "test.mjs"), [
    'import assert from "node:assert/strict";',
    'import { value } from "./index.ts";',
    'import { expected } from "sample";',
    'assert.equal(value, expected);',
  ].join("\n"));
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "commit", "-qsm", "test: add Node project");
  const source = { repository: repo, base: git(repo, "rev-parse", "HEAD").trim() };
  mkdirSync(join(repo, "node_modules/sample"), { recursive: true });
  writeFileSync(join(repo, "node_modules/sample/index.js"), "exports.expected = 2;");
  const compiler = realpathSync("node_modules/typescript");
  cpSync(compiler, join(repo, "node_modules/typescript"), { recursive: true });
  const native = "@typescript/typescript-linux-" + process.arch;
  cpSync(realpathSync(join(dirname(compiler), native)), join(repo, "node_modules", native), { recursive: true });
  const before = git(repo, "status", "--porcelain");
  for (const [value, status, test] of [["2", "passed", "passed"], ["3", "failed", "failed"], ["false", "failed", "skipped"]] as const) {
    writeFileSync(join(repo, "index.ts"), "export const value: number = " + value + ";\n");
    const patch = git(repo, "diff");
    git(repo, "restore", "index.ts");
    const result = await verifyRepository(source, patch, mkdtempSync(join(root, "report-")));
    console.log(result);
    assert.equal(result.status, status);
    assert.equal(result.checks.at(-1)?.status, test);
    assert.equal(git(repo, "status", "--porcelain"), before);
  }
  writeFileSync(join(repo, "package.json"), '{"scripts":{"test":"exit 0"}}');
  const blocked = await verifyRepository(source, git(repo, "diff"), mkdtempSync(join(root, "report-")));
  assert.equal(blocked.status, "unavailable");
  assert.deepEqual(blocked.checks.map(check => check.name), ["patch"]);
} finally {
  rmSync(root, { recursive: true, force: true });
}
