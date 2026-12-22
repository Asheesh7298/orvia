import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { git, sampleRepo } from "./repository.ts";

let home: string;
let repo: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "orvia-live-"));
  repo = sampleRepo(home);
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), join(home, "codex"));
  env = {
    PATH: `${home}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TMPDIR: home,
    CODEX_API_KEY: "SECRET", OPENAI_API_KEY: "SECRET",
  };
});

afterEach(() => {
  try {
    expect(git(repo, "status", "--porcelain")).toBe("");
    expect(readdirSync(home).filter((name) => name.startsWith("orvia-run-"))).toEqual([]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function expectStopped(state: string) {
  const path = join(home, ".orvia", "history.sqlite");
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = db.prepare("SELECT * FROM attempts").all();
    expect(rows).toMatchObject([{ number: 1, state, elapsed_ms: expect.any(Number) }]);
    expect(existsSync(String(rows[0]?.patch_path))).toBe(false);
    expect(readFileSync(path).includes("SECRET")).toBe(false);
  } finally {
    db.close();
  }
}

const task = "Edit value.txt; $(echo literal)";
function command(scenario: string, ...options: string[]) {
  writeFileSync(join(home, "scenario"), scenario);
  return ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, ...options, task];
}

it("launches once, passes the task on stdin and saves only the patch and run metadata", () => {
  const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Provider: codex (live)");
  expect(result.stdout + result.stderr).not.toContain("SECRET");
  const call = JSON.parse(readFileSync(join(home, "calls"), "utf8"));
  expect(call.args).toEqual(["exec", "--json", "--ephemeral", "--ignore-user-config",
    "--no-subagents", "--sandbox", "workspace-write", "-"]);
  expect(call.input).toContain(task);
  expect(call.cwd).not.toBe(repo);
  expect(existsSync(call.cwd)).toBe(false);
  const root = join(home, ".orvia");
  const db = new DatabaseSync(join(root, "history.sqlite"), { readOnly: true });
  try {
    const rows = db.prepare("SELECT * FROM runs").all();
    expect(rows).toMatchObject([{ task, provider: "codex", mode: "live", verification: "not_run" }]);
    const id = String(rows[0]?.id);
    expect(result.stdout).toContain(`Run ID: ${id}`);
    const directory = join(root, "runs", id);
    expect(readdirSync(directory)).toEqual(["changes.patch"]);
    const patch = join(directory, "changes.patch");
    expect(readFileSync(patch, "utf8")).toContain("+updated");
    git(repo, "apply", "--check", patch);
    expect(readFileSync(join(root, "history.sqlite")).includes("SECRET")).toBe(false);
  } finally {
    db.close();
  }
});

it.each([
  ["blocked", "API key login blocked"],
  ["fail", "failed turn"],
  ["wait", "timed out"],
])("fails safely for %s", (scenario, error) => {
  const result = spawnSync(process.execPath, command(scenario, "--timeout", "1"), {
    env, encoding: "utf8", timeout: 5000,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout + result.stderr).not.toContain("SECRET");
  if (scenario === "blocked") {
    expect(existsSync(join(home, "calls"))).toBe(false);
    expect(existsSync(join(home, ".orvia"))).toBe(false);
  } else {
    expectStopped(scenario === "wait" ? "timeout" : "failed");
  }
});

it("cancels the agent and its subprocess on Ctrl+C", async () => {
  const cli = spawn(process.execPath, command("wait", "--timeout", "4"), { env });
  const closed = once(cli, "close");
  let stderr = "";
  cli.stderr.on("data", (chunk) => { stderr += chunk; });
  const pids = join(home, "pids");
  await vi.waitFor(() => expect(existsSync(pids)).toBe(true), { timeout: 2500 });
  const duplicate = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(duplicate.stderr).toContain("Another Orvia task is active");
  expect(readFileSync(join(home, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
  cli.kill("SIGINT");
  expect(await closed).toEqual([1, null]);
  expect(stderr).toContain("cancelled");
  for (const pid of readFileSync(pids, "utf8").split(",")) {
    const path = `/proc/${pid}/status`;
    await vi.waitFor(() => {
      if (existsSync(path)) expect(readFileSync(path, "utf8")).toMatch(/^State:\s+Z/m);
    });
  }
  expectStopped("cancelled");
});

it.each([["--fixture", "reference"], ["--timeout", "301"], ["--provider", "codex"]])(
  "rejects conflicting or invalid flags (case %#)",
  (...options) => {
    const result = spawnSync(process.execPath, command("ok", ...options), { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Usage:");
    expect(existsSync(join(home, "calls"))).toBe(false);
  },
);

it("uses the exact repository path even when it ends in a space", () => {
  const path = repo + " ";
  renameSync(repo, path);
  repo = path;
  const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
});

it("stops before launching an agent when the source is dirty", () => {
  const file = join(repo, "new.txt");
  writeFileSync(file, "local edit");
  try {
    const result = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must be clean");
    expect(readFileSync(file, "utf8")).toBe("local edit");
    expect(existsSync(join(home, "calls"))).toBe(false);
    expect(existsSync(join(home, ".orvia"))).toBe(false);
  } finally {
    rmSync(file, { force: true });
  }
});

function routed(scenario: string, ...options: string[]) {
  writeFileSync(join(home, "scenario"), scenario);
  for (const name of ["claude", "agy"]) {
    symlinkSync(resolve("tests/helpers/fake-provider.ts"), join(home, name));
  }
  const args = ["src/cli/index.ts", "run", "--repo", repo, ...options, "Style the button in value.txt"];
  const result = spawnSync(process.execPath, args, {
    env: { ...env, ANTHROPIC_API_KEY: "SECRET", GEMINI_API_KEY: "SECRET" }, encoding: "utf8",
  });
  expect(result.stdout + result.stderr).not.toContain("SECRET");
  return result;
}

function configure(config: unknown) {
  mkdirSync(join(home, ".orvia"));
  writeFileSync(join(home, ".orvia", "config.json"), JSON.stringify(config));
}

it("previews the category preference, paths and limits without execution or history", () => {
  configure({ preferences: { ui: "claude" } });
  const result = routed("ok", "--dry-run", "--timeout", "15");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Selected: claude (ui, task category preference)");
  expect(result.stdout).toContain("value.txt");
  expect(result.stdout).toContain("15s timeout");
  expect(existsSync(join(home, "calls"))).toBe(false);
  expect(readdirSync(join(home, ".orvia"))).toEqual(["config.json"]);
});

it.each(["claude", "gemini"])("launches only %s and saves the decision and usage", (id) => {
  configure({ preferences: { ui: id } });
  const result = routed("ok");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain(`Provider: ${id} (live)`);
  const call = JSON.parse(readFileSync(join(home, "calls"), "utf8"));
  expect(call.input).toContain("value.txt");
  if (id === "gemini") {
    expect(JSON.parse(call.input).event).toBe("user");
    expect(call.args).toContain("gemini-test");
    expect(result.stdout).toContain("input unknown, output unknown");
  } else {
    expect(call.args).toContain("acceptEdits");
    expect(result.stdout).toContain("input 21, output 0");
  }
  const db = new DatabaseSync(join(home, ".orvia", "history.sqlite"), { readOnly: true });
  try {
    expect(db.prepare("SELECT * FROM run_routes JOIN runs ON id = run_id").all()).toMatchObject([{
      provider: id, category: "ui", reason: "task category preference", paths_json: '["value.txt"]',
      input_tokens: id === "claude" ? 21 : null, output_tokens: id === "claude" ? 0 : null,
    }]);
  } finally {
    db.close();
  }
});

it.each([
  ["api", "claude", "subscription login required"],
  ["empty", "gemini", "quota exhausted"],
])("rejects a requested provider with %s access before executing", (scenario, id, message) => {
  const result = routed(scenario, "--provider", id);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(message);
  expect(existsSync(join(home, "calls"))).toBe(false);
});

it.each(["quota", "malformed"])("does not switch providers after %s output", (scenario) => {
  const result = routed(scenario, "--provider", "claude");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(scenario === "quota" ? "quota" : "Invalid JSON");
  expect(readFileSync(join(home, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
  expectStopped(scenario === "quota" ? "quota" : "failed");
});

it("filters locally blocked providers and applies the project default", () => {
  configure({ quotaBlocked: ["claude"], preferences: { ui: "claude" } });
  writeFileSync(join(repo, ".orvia.json"), '{"defaultProvider":"gemini"}');
  git(repo, "add", ".orvia.json");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "core.hooksPath=/dev/null", "commit", "-qs", "-m", "test: set project default");
  const result = routed("ok", "--dry-run");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("quota blocked locally");
  expect(result.stdout).toContain("Selected: gemini (ui, project default)");
  expect(existsSync(join(home, "calls"))).toBe(false);
});

it("fails closed on invalid preferences before launching any agent", () => {
  configure({ order: ["codex", "codex"] });
  const result = routed("ok");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Invalid routing configuration");
  expect(existsSync(join(home, "calls"))).toBe(false);
});

it("does not let an explicit choice enable a locally disabled provider", () => {
  configure({ order: ["codex"] });
  const result = routed("ok", "--provider", "gemini");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("disabled in local order");
  expect(existsSync(join(home, "calls"))).toBe(false);
});

it("rolls back both records and the new patch if the route cannot be saved", () => {
  const first = spawnSync(process.execPath, command("ok"), { env, encoding: "utf8" });
  expect(first.status).toBe(0);
  const root = join(home, ".orvia");
  const db = new DatabaseSync(join(root, "history.sqlite"));
  try {
    db.exec("CREATE TRIGGER skip BEFORE INSERT ON run_routes BEGIN SELECT RAISE(IGNORE); END");
    const result = routed("ok");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Route was not saved");
    expect(db.prepare("SELECT id FROM runs").all()).toHaveLength(1);
    expect(db.prepare("SELECT run_id FROM run_routes").all()).toHaveLength(1);
    expect(readdirSync(join(root, "runs"))).toHaveLength(1);
  } finally {
    db.close();
  }
});

it("distinguishes reported zero from missing usage and counts stopped attempts", () => {
  const live = routed("ok", "--provider", "claude");
  const id = /^Run ID: (.+)$/m.exec(live.stdout)?.[1];
  if (!id) throw new Error(live.stderr);
  const query = (...args: string[]) =>
    spawnSync(process.execPath, ["src/cli/index.ts", ...args], { env, encoding: "utf8" });
  const status = query("status", "--run", id);
  expect(status.stdout).toContain("Tokens: input 21, output 0");
  writeFileSync(join(home, "scenario"), "quota");
  expect(query("run", "--repo", repo, "--provider", "claude", "Change the UI").status).toBe(1);
  expect(query("status").stdout).toContain("Attempt 1: quota");
  const total = query("usage");
  expect(total.stdout).toContain("claude / ui: 0/2 verified, 2 attempts, 0 repairs");
  expect(total.stdout).toContain("input 21 known (1 unknown), output 0 known (1 unknown)");
  expect(query("usage", "--run", id).stdout).toContain("input 21, output 0");
  expect(readFileSync(join(home, "calls"), "utf8").trim().split("\n")).toHaveLength(2);
});
