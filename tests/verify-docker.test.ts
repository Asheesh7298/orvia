import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dockerArgs } from "../src/verify/docker.ts";
import { verifyCart } from "../src/verify/index.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "orvia-checks-"));
  mkdirSync(join(root, "evidence"));
  vi.stubEnv("PATH", root + ":" + process.env.PATH);
  writeFileSync(join(root, "docker"), `#!${process.execPath}
    const scenario = process.env.CHECK_SCENARIO;
    if (scenario === "missing") process.exit(125);
    if (process.argv.includes("node_modules/.bin/tsc")) {
      if (scenario === "compile") { console.log("cart.ts: error TS2322"); process.exit(2); }
      process.exit(0);
    }
    if (process.argv.includes("logic.ts")) console.log('{"status":"passed"}');
    else if (scenario === "assertion") console.log('{"status":"failed","detail":"expected 0, got 1","tokens":0,"maxCalls":0}');
    else if (scenario === "no-evidence") console.log('{"status":"passed","tokens":0,"maxCalls":0}');
    else console.log('{"status":"unavailable","detail":"Browser unavailable"}');
  `, { mode: 0o700 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it("mounts only the cart and fixes container resources and the test command", () => {
  const args = dockerArgs("browser", "/tmp/a file", "test");
  expect(args).toContain("type=bind,src=/tmp/a file,dst=/opt/fixtures/cart/cart.ts,readonly");
  expect(args.filter(item => item === "--mount")).toHaveLength(1);
  expect(args[args.indexOf("--network") + 1]).toBe("none");
  expect(args[args.indexOf("--pull") + 1]).toBe("never");
  expect(args).toContain("--read-only");
  expect(args).toContain("--memory");
  expect(args).toContain("--pids-limit");
  expect(args).toContain("--cpus");
  expect(args.slice(-2)).toEqual(["node", "browser.ts"]);
});

it.each([
  ["missing", "unavailable", "skipped"],
  ["compile", "failed", "skipped"],
  ["browser", "unavailable", "unavailable"],
  ["assertion", "failed", "failed"],
  ["no-evidence", "unavailable", "unavailable"],
])("classifies %s and saves a report", async (scenario, verdict, browser) => {
  vi.stubEnv("CHECK_SCENARIO", scenario);
  const evidence = join(root, "evidence");
  const report = await verifyCart(null, evidence);
  expect(report.status).toBe(verdict);
  expect(report.checks.at(-1)).toMatchObject({ name: "browser", status: browser });
  expect(JSON.parse(readFileSync(join(evidence, "report.json"), "utf8"))).toEqual(report);
});
