import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as cart from "../fixtures/cart/cart.ts";

let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-test-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["src/cli/index.ts", ...args], {
    env: { HOME: home },
    encoding: "utf8",
  });
}

const description = "Keep the shopper's item removed after reload";

function runFixture(name: string) {
  const result = cli("run", "--fixture", name, description);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain(`Provider: fixture:${name} (simulated)`);
  expect(result.stdout).toContain("Verification: not run");
  const id = /^Run ID: (.+)$/m.exec(result.stdout)?.[1];
  if (!id) throw new Error("Missing run ID");
  const patch = join(home, ".orvia", "runs", id, "changes.patch");
  expect(result.stdout).toContain(`Patch: ${patch}`);
  expect(readFileSync(patch, "utf8")).toBe(readFileSync(`evaluators/cart/${name}.patch`, "utf8"));
  return { id, patch, provider: `fixture:${name}` };
}

it("keeps separate, explicitly simulated records for repeated tasks", () => {
  const first = runFixture("reference");
  const second = runFixture("incomplete");
  expect(first.id).not.toBe(second.id);
  expect(existsSync(first.patch)).toBe(true);

  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"), { readOnly: true });
  try {
    const rows = db.prepare("SELECT * FROM runs ORDER BY rowid").all();
    const expected = [first, second].map(({ id, patch, provider }) => ({
      id,
      task: description,
      provider,
      mode: "simulated",
      verification: "not_run",
      patch_path: patch,
    }));
    expect(rows).toMatchObject(expected);
  } finally {
    db.close();
  }
});

it.each([
  { action: "ABORT, 'history write failed'", error: "history write failed" },
  { action: "IGNORE", error: "Run was not saved to history" },
])("cleans up the new patch when SQLite raises $action", ({ action, error }) => {
  const first = runFixture("reference");
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"));
  try {
    db.exec(`
      CREATE TRIGGER reject_insert BEFORE INSERT ON runs
      BEGIN SELECT RAISE(${action}); END
    `);
  } finally {
    db.close();
  }

  const result = cli("run", "--fixture", "incomplete", description);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout).not.toContain("Run ID");
  expect(readdirSync(join(home, ".orvia", "runs"))).toEqual([first.id]);
});

it.each([
  ["run", description],
  ["run", "--fixture", "reference", "--fixture=incomplete", description],
  ["run", "--fixture", "invalid", "--fixture", "reference", description],
  ["run", "--fixture", "../reference", description],
  ["run", "--fixture", "incomplete", "  "],
  ["run", "--fixture", "reference", "extra", "argument"],
  ["status", "--run", "bad"],
  ["usage", "--fixture", "reference"],
])("rejects invalid input without creating history (case %#)", (...args) => {
  const result = cli(...args);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Usage:");
  expect(existsSync(join(home, ".orvia"))).toBe(false);
});

it.each(["", "relative"])("rejects HOME=%j without writing in the working directory", (value) => {
  const result = spawnSync(process.execPath, [
    resolve("src/cli/index.ts"), "run", "--fixture", "reference", description,
  ], {
    cwd: home,
    env: { HOME: value },
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("absolute home directory");
  expect(result.stdout).not.toContain("Run ID");
  expect(readdirSync(home)).toEqual([]);
});

const book = { id: "book", quantity: 1, priceCents: 500 };
const pen = { id: "pen", quantity: 2, priceCents: 100 };

async function loadSample(variant: string) {
  if (variant === "baseline") return cart;

  const { patch } = runFixture(variant);
  const file = join(home, "cart.ts");
  copyFileSync("fixtures/cart/cart.ts", file);
  execFileSync("git", ["apply", patch], { cwd: home });
  const sample: typeof cart = await import(pathToFileURL(file).href);
  return sample;
}

function cartStorage(items: cart.CartItem[]) {
  const data = new Map([["cart", JSON.stringify(items)]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  };
}

it.each([
  { variant: "baseline", afterReload: [book, pen] },
  { variant: "incomplete", afterReload: [book, pen] },
  { variant: "reference", afterReload: [pen] },
])("checks the $variant cart after removing an item and reloading", async ({ variant, afterReload }) => {
  const sample = await loadSample(variant);
  const storage = cartStorage([book, pen]);
  expect(sample.removeItem(storage, book.id)).toEqual([pen]);
  expect(sample.loadCart(storage)).toEqual(afterReload);
});

it("keeps the reference cart empty after the last item is removed and reloaded", async () => {
  const sample = await loadSample("reference");
  const storage = cartStorage([book, pen]);
  sample.removeItem(storage, book.id);
  expect(sample.loadCart(storage)).toEqual([pen]);
  expect(sample.removeItem(storage, pen.id)).toEqual([]);
  expect(sample.loadCart(storage)).toEqual([]);
});

it("reads history without launching a provider or counting fixtures as usage", () => {
  expect(cli("status").stdout).toContain("No runs recorded");
  expect(cli("usage").stdout).toContain("No runs recorded");
  expect(existsSync(join(home, ".orvia"))).toBe(false);
  const first = runFixture("reference");
  const second = runFixture("incomplete");
  const latest = cli("status");
  expect(latest.stdout).toContain(`Run ID: ${second.id}`);
  expect(latest.stdout).toContain(first.id);
  const selected = cli("status", "--run", first.id);
  expect(selected.stdout).toContain("Attempt 1: captured");
  expect(selected.stdout).toContain(first.patch);
  expect(selected.stdout).not.toContain(second.id);
  expect(cli("usage", "--run", first.id).stdout).toContain("Simulated runs are excluded");
});

it("replays the recorded decision without executables, configuration or history writes", () => {
  const result = spawnSync(process.execPath, ["src/cli/index.ts", "demo"], {
    env: { HOME: home, PATH: home }, encoding: "utf8",
  });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Offline replay");
  expect(result.stdout).toContain("Selected: codex (logic, first eligible in configured order)");
  expect(result.stdout).toContain(readFileSync("evaluators/cart/reference.patch", "utf8").trimEnd());
  expect(result.stdout).toContain("Recorded checks: patch passed, typecheck passed, logic passed, browser passed");
  expect(result.stdout).toContain("docs/demo/after-reload.png");
  expect(result.stdout).toContain("docs/demo/last-item.png");
  expect(result.stdout).toContain("34570 input tokens, 314 output tokens");
  expect(result.stdout).toContain("Browser model calls: 0");
  expect(readdirSync(home)).toEqual([]);
});

it.each([["--provider", "codex"], ["--repair"], ["--repo", "."], ["extra"]])(
  "does not accept live options or extra arguments for a demo (case %#)", (...args) => {
    const result = cli("demo", ...args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Usage:");
    expect(existsSync(join(home, ".orvia"))).toBe(false);
  },
);
