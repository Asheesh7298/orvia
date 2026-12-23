import { spawnSync } from "node:child_process";
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { git, sampleRepo } from "./repository.ts";

let home: string;
let repo: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-integrations-"));
  repo = sampleRepo(home);
  copyFileSync("fixtures/cart/index.html", join(repo, "index.html"));
  writeFileSync(join(repo, "quantity.ts"), "export function decrement(qty: number) { return qty - 1; }\n");
  git(repo, "add", "index.html", "quantity.ts");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-qs", "-m", "test: seed provider exercises");
  symlinkSync(process.execPath, join(home, "node"));
  for (const name of ["claude", "agy"]) symlinkSync(resolve("tests/helpers/fake-provider.ts"), join(home, name));
  mkdirSync(join(home, ".orvia"));
  writeFileSync(join(home, ".orvia/config.json"), JSON.stringify({
    order: ["claude", "gemini"], preferences: { ui: "claude", logic: "gemini" },
  }));
});

afterEach(() => {
  try {
    expect(git(repo, "status", "--porcelain")).toBe("");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home, PATH: home + ":/usr/bin:/bin" }, encoding: "utf8", timeout: 8000,
  });
}

function run(task: string, ...options: string[]) {
  writeFileSync(join(home, "scenario"), "cart");
  const result = cli("run", "--repo", repo, ...options, task);
  expect(result.status, result.stderr).toBe(0);
  const patch = /^Patch: (.+)$/m.exec(result.stdout)?.[1];
  if (!patch) throw new Error("Missing patch");
  git(repo, "apply", "--check", patch);
  const copy = join(home, "review");
  git(home, "clone", "--quiet", "--no-local", repo, copy);
  git(copy, "apply", patch);
  return { copy, output: result.stdout };
}

const quantity = "In quantity.ts fix the decrement function so quantity never goes below zero";

it("routes the empty-state UI change to the Claude stand-in and preserves hidden markup", () => {
  const { copy, output } = run("Update the empty cart UI in index.html to suggest adding a product");
  expect(output).toContain("Selected: claude (ui, task category preference)");
  expect(git(copy, "diff", "--name-only")).toBe("index.html\n");
  expect(readFileSync(join(copy, "index.html"), "utf8"))
    .toContain("<p hidden>Your cart is empty. Add a product to start.</p>");
});

it("routes the quantity boundary to the Gemini stand-in and exercises the patched code", async () => {
  const { copy, output } = run(quantity);
  expect(output).toContain("Selected: gemini (logic, task category preference)");
  expect(git(copy, "diff", "--name-only")).toBe("quantity.ts\n");
  const { decrement } = await import(pathToFileURL(join(copy, "quantity.ts")).href);
  expect([0, 1, 2].map(decrement)).toEqual([0, 0, 1]);
});

it("stops on quota and switches only on a separate explicit run", () => {
  writeFileSync(join(home, "scenario"), "quota");
  const first = cli("run", "--repo", repo, "--provider", "claude", quantity);
  expect(first.status).toBe(1);
  expect(first.stderr).toContain("No retry or fallback");
  expect(first.stdout).not.toContain("Patch:");
  const id = /^Run ID: (.+)$/m.exec(first.stdout)?.[1];
  if (!id) throw new Error("Missing quota stop");
  const calls = () => readFileSync(join(home, "calls"), "utf8").trim().split("\n");
  expect(calls()).toHaveLength(1);
  expect(cli("status", "--run", id).stdout).toContain("Attempt 1: quota");

  const { output } = run(quantity, "--provider", "gemini");
  expect(output).toContain("Selected: gemini (logic, explicit provider request)");
  expect(output).not.toContain(id);
  expect(calls()).toHaveLength(2);
  expect(cli("status", "--run", id).stdout).toContain("Attempt 1: quota");
  expect(cli("usage", "--run", id).stdout).toContain("claude / logic: 0/1 verified, 1 attempt, 0 repairs");
});
