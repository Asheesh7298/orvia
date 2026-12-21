import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "orvia-integration-"));
const original = readFileSync("fixtures/cart/cart.ts");

function check(label: string, verdict: "failed" | "passed", ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["src/cli/index.ts", "verify", ...args], {
    env: { ...process.env, HOME: home, PATH: "/usr/bin:" + process.env.PATH },
    encoding: "utf8", timeout: 150_000,
  });
  assert.equal(status, verdict === "passed" ? 0 : 1, stdout + stderr);
  const id = /^Run ID: (.+)$/m.exec(stdout)?.[1];
  const directory = /^Evidence: (.+)$/m.exec(stdout)?.[1];
  assert.ok(id && directory, stdout);
  const report = JSON.parse(readFileSync(join(directory, "report.json"), "utf8"));
  assert.equal(report.status, verdict);
  const [patch, types, logic, browser] = report.checks;
  for (const check of [patch, types, logic]) assert.equal(check.status, "passed", stdout);
  assert.equal(browser.status, verdict);
  assert.equal(browser.modelCalls, 0);
  if (verdict === "failed") {
    assert.match(browser.detail, /Remove Notebook[\s\S]*expected: count 0[\s\S]*observed: count 1/);
  }
  const files = readdirSync(directory);
  for (const name of ["after-reload", "last-item"]) {
    assert.ok(files.some(file => file.endsWith(`-${name}.png`)), `Missing ${name} evidence`);
  }
  assert.deepEqual(readFileSync("fixtures/cart/cart.ts"), original);
  console.log(`${label} — browser ${verdict} as expected, zero model calls`);
  return id;
}

try {
  check("baseline", "failed", "--fixture", "baseline");
  check("incomplete", "failed", "--fixture", "incomplete");
  const id = check("reference", "passed", "--fixture", "reference");
  assert.equal(check("saved reference", "passed", "--run", id), id);
} finally {
  rmSync(home, { recursive: true, force: true });
}
