import { execFileSync } from "node:child_process";
import { _electron, expect, test as base, type ElectronApplication } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join, resolve } from "node:path";

function launchOptions(profile: string) {
  const binary = process.env.ORVIA_TEST_BINARY;
  const args = ["--user-data-dir=" + profile];
  return binary ? { executablePath: binary, cwd: dirname(profile), args } : { args: [".", ...args] };
}

const test = base.extend<{ desktop: ElectronApplication }>({
  desktop: async ({}, use, info) => {
    const home = info.outputPath();
    const desktop = await _electron.launch({
      ...launchOptions(join(home, "profile")),
      chromiumSandbox: true,
      env: { ...process.env, HOME: home, PATH: home, ORVIA_AUTH_URL: "", ORVIA_PUBLISHABLE_KEY: "" },
    });
    try {
      if (process.env.ORVIA_TEST_BINARY) expect(await desktop.evaluate(({ app }) => app.isPackaged)).toBe(true);
      await use(desktop);
    } finally {
      await desktop.close();
    }
  },
});

test("limits the renderer to validated workspace requests", async ({ desktop }) => {
  const page = await desktop.firstWindow();
  await expect(page.getByRole("heading", { name: "Active tasks" })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(window.orvia!).sort())).toEqual([
    "account", "cancelRun", "changePatch", "checkProviders", "checkSetup", "chooseFolder", "exportPatch", "github", "launchTask", "onSignedOut", "publishPatch", "recentRepositories", "recentRuns", "reviewRun", "usage", "verifyPatch",
  ]);
  await expect(page.evaluate(() => window.orvia!.account({
    action: "social", provider: "file:///tmp" as "github",
  }))).rejects.toThrow("Invalid account request");
  await expect(page.evaluate(() => window.orvia!.github({
    action: "open", id: "unknown", number: 1, destination: "file:///tmp" as "pull",
  }))).rejects.toThrow("Invalid GitHub request");
  await expect(page.evaluate(() => window.orvia!.reviewRun("../changes.patch"))).rejects.toThrow("Invalid run ID");
  expect(await page.evaluate(() => "require" in window || "process" in window)).toBe(false);
  expect(await page.evaluate(() => window.open("about:blank") === null)).toBe(true);
  // Force a different document from the main process to exercise the IPC sender check.
  await desktop.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.loadURL("data:text/html,untrusted"));
  await expect(page.evaluate(() => window.orvia!.checkProviders())).rejects.toThrow("Invalid workspace request");
  await expect(page.evaluate(() => window.orvia!.account({ action: "status" }))).rejects.toThrow("Invalid workspace request");
  await expect(page.evaluate(() => window.orvia!.github({ action: "connect" }))).rejects.toThrow("Invalid workspace request");
});

test("keeps identical PR numbers and branches scoped to their GitHub repository", async ({ desktop }, info) => {
  const page = await desktop.firstWindow();
  const opened = await desktop.evaluateHandle(({ shell }) => {
    const links: string[] = [];
    shell.openExternal = async url => { links.push(url); };
    return links;
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("link", { name: "GitHub", exact: true }).click();
  await button("Connect GitHub").click();
  await expect(page.getByRole("alert")).toContainText("Install GitHub CLI");
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync(resolve("tests/helpers/fake-gh.ts"), info.outputPath("gh"));
  await button("Connect GitHub").click();
  await button("Load more repositories").click();
  await page.getByLabel("Find a repository").fill("one");
  await button("river/one").click();
  await expect(page.getByText("fix/login → main")).toBeVisible();
  await expect(page.getByText("Changes requested")).toBeVisible();
  await expect(page.getByText("Checks · Failure")).toBeVisible();
  await button("View diff").click();
  await button("Load more").click();
  await expect(button("Add sessions")).toBeVisible();
  await expect(button("Fix login")).toHaveCount(1);
  await page.getByLabel("Open only").check();
  await expect(button("Add sessions")).toHaveCount(0);
  await button("Change repository").click();
  await page.getByRole("button", { name: /river\/two/ }).click();
  await expect(page.getByText(/river\/two #7/)).toBeVisible();
  await button("Fix login").click();
  await button("Issues").click();
  await button("Login regression").click();
  await expect.poll(() => opened.jsonValue()).toEqual([
    "https://github.com/river/one/pull/7/files",
    "https://github.com/river/two/pull/7",
    "https://github.com/river/two/issues/9",
  ]);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await button("Disconnect").click();
  await expect(button("Connect GitHub")).toBeVisible();
  const result = await page.evaluate(() => window.orvia!.github({
    action: "open", id: "B", number: 7, destination: "pull",
  }));
  expect(result.type).toBe("disconnected");
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("river/two");
  expect(await page.pageErrors()).toEqual([]);
});

test("selects a folder, keeps it on cancellation and rejects duplicates", async ({ desktop }) => {
  const page = await desktop.firstWindow();
  await desktop.evaluate(({ dialog }) => {
    let calls = 0;
    dialog.showOpenDialog = async () => {
      if (++calls === 2) return { canceled: true, filePaths: [] };
      return { canceled: false, filePaths: ["/sample/Local project"] };
    };
  });
  const create = page.getByRole("button", { name: "New project" });
  const choose = page.getByRole("button", { name: "Choose folder" });
  const submit = page.getByRole("button", { name: "Create project" });
  await create.click();
  await choose.click();
  await expect(page.getByLabel("Project name")).toHaveValue("Local project");
  await page.getByRole("button", { name: "Change folder" }).click();
  await submit.click();
  await page.reload();
  await expect(page.getByText("/sample/Local project")).toBeVisible();
  await create.click();
  await choose.click();
  await expect(page.getByRole("alert")).toContainText("belongs to Local project");
  await expect(submit).toBeDisabled();
});

test("refreshes access through the CLI adapters without running a task", async ({ desktop }, info) => {
  const page = await desktop.firstWindow();
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync(resolve("tests/helpers/fake-provider.ts"), info.outputPath("claude"));
  writeFileSync(info.outputPath("scenario"), "api");
  await page.getByRole("link", { name: "Agents" }).click();
  await expect(page.getByText("Claude subscription login required")).toBeVisible();
  await expect(page.getByText("Antigravity (agy) missing")).toBeVisible();
  writeFileSync(info.outputPath("scenario"), "account");
  await page.getByRole("button", { name: "Refresh access" }).click();
  await expect(page.getByText("Claude account detected, quota unverified")).toBeVisible();
  expect(existsSync(info.outputPath("calls"))).toBe(false);
  expect(await page.pageErrors()).toEqual([]);
});

test("previews a repository task and only launches after confirmation", async ({ desktop }, info) => {
  const { cartRepo, git } = await import("../../../tests/repository");
  const repo = cartRepo(info.outputPath());
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  writeFileSync(info.outputPath("scenario"), "patch");
  const page = await desktop.firstWindow();
  await desktop.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    let prompts = 0;
    dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
      const detail = second?.detail ?? ("detail" in first ? first.detail : "");
      if (!detail?.includes(folder) || !detail.includes("Selected: codex")) {
        throw new Error("Missing routing preview");
      }
      return { response: prompts++ === 0 ? 0 : 1, checkboxChecked: false };
    };
  }, repo);
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.getByLabel("Task mode").selectOption("live");
  await page.getByLabel("Task title").fill("Update cart storage");
  const choose = page.getByRole("button", { name: "Choose repository" });
  await choose.click();
  await expect(page.getByRole("status")).toContainText("Run canceled.");
  expect(existsSync(info.outputPath("calls"))).toBe(false);
  await choose.click();
  await expect(page.getByRole("status")).toContainText("Verification: not run", { timeout: 15000 });
  const output = await page.getByRole("status").innerText();
  const patch = output.match(/^Patch: (.+)$/m)?.[1];
  expect(readFileSync(patch!, "utf8")).toContain("cart.ts");
  const restarted = await _electron.launch({
    ...launchOptions(info.outputPath("second-profile")),
    chromiumSandbox: true,
    env: { ...process.env, HOME: info.outputPath(), PATH: info.outputPath(), ORVIA_AUTH_URL: "", ORVIA_PUBLISHABLE_KEY: "" },
  });
  try {
    const restored = await restarted.firstWindow();
    await restored.getByRole("link", { name: "Runs", exact: true }).click();
    await expect(restored.getByText("captured", { exact: true })).toBeVisible();
    await expect(restored.getByText(patch!, { exact: true })).toBeVisible();
    await restored.getByRole("button", { name: "Review patch" }).click();
    const review = restored.getByRole("region", { name: "Saved patch" });
    await expect(review).toContainText(repo);
    await expect(review).toContainText(git(repo, "rev-parse", "HEAD").slice(0, 12));
    await expect(review).toContainText(git(repo, "branch", "--show-current").trim());
    await expect(review).toContainText("Latest verification · not run");
    await expect(review.getByLabel("Unified diff")).toContainText("diff --git a/cart.ts b/cart.ts");
    await expect(review).toContainText('-  storage.setItem("cart", JSON.stringify(items));');

    const verify = review.getByRole("button", { name: "Verify cart patch" });
    const saved = readFileSync(patch!);
    writeFileSync(patch!, "changed");
    await verify.click();
    await expect(review.getByRole("alert")).toContainText("Couldn’t verify");
    writeFileSync(patch!, saved);
    await verify.click();
    await expect(review).toContainText("Latest verification · unavailable");
    await expect(review).toContainText("typecheck · unavailable");
    if (process.env.ORVIA_TEST_CART === "1") {
      test.setTimeout(160000);
      symlinkSync("/usr/bin/docker", info.outputPath("docker"));
      await verify.click();
      await expect(review).toContainText("browser · failed", { timeout: 125000 });
      await expect(review).toContainText("Latest verification · failed");
    }

    // Seed two reports on the same attempt and simulate a run from before source tracking.
    const db = new DatabaseSync(info.outputPath(".orvia", "history.sqlite"), { timeout: 3000 });
    try {
      db.exec(`
        DELETE FROM run_sources;
        INSERT INTO verifications SELECT 'first', id, 1, 'passed', 20 FROM runs;
        INSERT INTO checks SELECT id, 1, 'first', 'Old check', 'passed', '', NULL FROM runs;
        INSERT INTO verifications SELECT 'latest', id, 1, 'failed', 30 FROM runs;
        INSERT INTO checks SELECT id, 1, 'latest', 'Cart test', 'failed', 'Item returned', NULL FROM runs;
        UPDATE runs SET verification = 'failed';
      `);
    } finally {
      db.close();
    }
    await restored.reload();
    await restored.getByRole("button", { name: "Review patch" }).click();
    await expect(review).toContainText("Repository details unavailable");
    await expect(review).toContainText("Cart test · failed");
    await expect(review).toContainText("Item returned");
    await expect(review).toContainText("Couldn’t match the last report");
    await expect(review.getByText("Old check · passed")).toBeHidden();
    await review.getByText(/Earlier checks/).click();
    await expect(review.getByText("Old check · passed")).toBeVisible();

    const original = readFileSync(patch!);
    const reload = review.getByRole("button", { name: "Reload patch" });
    writeFileSync(patch!, "line\n".repeat(4200));
    await reload.click();
    await expect(review).toContainText("Partial diff");
    await expect(verify).toHaveCount(0);
    await expect(review.getByRole("button", { name: "Export patch" })).toHaveCount(0);
    unlinkSync(patch!);
    await reload.click();
    await expect(review.getByRole("alert")).toBeVisible();
    symlinkSync(join(repo, "cart.ts"), patch!);
    await reload.click();
    await expect(review.getByRole("alert")).toBeVisible();
    unlinkSync(patch!);
    writeFileSync(patch!, original);
    await reload.click();
    await expect(review.getByLabel("Unified diff")).toContainText("diff --git");
  } finally {
    await restarted.close();
  }
  expect(readFileSync(info.outputPath("calls"), "utf8").trim().split("\n")).toHaveLength(1);
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("monitors and cancels only the active desktop run and restores history", async ({ desktop }, info) => {
  const { cartRepo, git } = await import("../../../tests/repository");
  const repo = cartRepo(info.outputPath());
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  writeFileSync(info.outputPath("scenario"), "timeout");
  const page = await desktop.firstWindow();
  await desktop.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  }, repo);
  await page.getByRole("link", { name: "Runs", exact: true }).click();
  await expect(page.getByText(/to start a run/)).toBeVisible();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("New task").click();
  await page.getByLabel("Task mode").selectOption("live");
  await page.getByLabel("Task title").fill("Update cart storage");
  await button("Choose repository").click();
  await expect.poll(() => existsSync(info.outputPath("calls"))).toBe(true);
  await button("View runs").click();
  await expect(page.getByText("running", { exact: true })).toBeVisible({ timeout: 10000 });
  expect(await page.evaluate(() => window.orvia!.cancelRun("wrong-id"))).toBe(false);
  await button("Cancel run").click();
  await expect(page.getByText("cancelled", { exact: true })).toBeVisible({ timeout: 10000 });
  await page.reload();
  await expect(page.getByText("cancelled", { exact: true })).toBeVisible();
  await expect(button("Cancel run")).toHaveCount(0);
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("verifies a saved Node patch against its recorded commit", async ({ desktop }, info) => {
  const { sampleRepo, git } = await import("../../../tests/repository");
  const home = info.outputPath();
  const repo = sampleRepo(home);
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), info.outputPath("codex"));
  writeFileSync(info.outputPath("scenario"), "ok");
  writeFileSync(join(repo, "package.json"), JSON.stringify({ scripts: { test: "node check.mjs" } }));
  writeFileSync(join(repo, "check.mjs"), [
    'import { readFileSync } from "node:fs";',
    'if (readFileSync("value.txt", "utf8").trim() !== "updated") process.exit(1);',
  ].join("\n"));
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qsm", "test: add script");
  execFileSync(process.execPath, ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, "Update value"],
    { env: { HOME: home, PATH: home } });
  // Later commits must not supply the script used for the saved run.
  writeFileSync(join(repo, "check.mjs"), "process.exit(1);");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-aqsm", "test: change script");
  const page = await desktop.firstWindow();
  await page.getByRole("link", { name: "Runs", exact: true }).click();
  await page.getByRole("button", { name: "Review patch" }).click();
  const review = page.getByRole("region", { name: "Saved patch" });
  await expect(review).toContainText("Only verify trusted code");
  const verify = review.getByRole("button", { name: "Verify repository" });
  await verify.click();
  const apply = review.getByRole("button", { name: "Apply verified patch" });
  await expect(review).toContainText("test · unavailable");
  await expect(apply).toHaveCount(0);
  if (process.env.ORVIA_TEST_REPOSITORY === "1") {
    symlinkSync("/usr/bin/docker", info.outputPath("docker"));
    await verify.click();
    await expect(review).toContainText("test · passed", { timeout: 15000 });
    await review.getByRole("button", { name: "Reload patch" }).click();
    await expect(review).toContainText("Latest verification · passed");
    const branch = git(repo, "branch", "--show-current").trim();
    const base = git(repo, "rev-parse", "HEAD^").trim();
    await desktop.evaluate(({ dialog }, expected) => {
      let prompts = 0;
      dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
        const options = second ?? ("detail" in first ? first : undefined);
        if (options?.defaultId !== 0 || !expected.every(value => options.detail?.includes(value))) {
          throw new Error("Missing checkout details or unsafe default");
        }
        return { response: prompts++ === 0 ? 0 : 1, checkboxChecked: false };
      };
    }, [repo, branch, base]);
    await apply.click();
    await expect(review).toContainText("Cancelled. No changes applied.");
    await apply.click();
    await expect(review).toContainText("Couldn’t complete the change");
    expect(git(repo, "status", "--porcelain")).toBe("");
    // Move the disposable fixture branch back to the exact recorded commit.
    git(repo, "switch", "--detach", base);
    git(repo, "branch", "-f", branch, base);
    git(repo, "switch", branch);
    await apply.click();
    await expect(review).toContainText("Patch staged");
    expect(git(repo, "show", ":value.txt")).toBe("updated\n");
    await review.getByRole("button", { name: "Reload patch" }).click();
    const undo = review.getByRole("button", { name: "Roll back patch" });
    writeFileSync(join(repo, "value.txt"), "local edit");
    await undo.click();
    await expect(review).toContainText("Couldn’t complete the change");
    expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("local edit");
    git(repo, "restore", "value.txt");
    await undo.click();
    await expect(review).toContainText("Patch rolled back");
    expect(git(repo, "status", "--porcelain")).toBe("");
  }
  const result = process.env.ORVIA_TEST_REPOSITORY === "1" ? "passed" : "unavailable";
  const [run] = await page.evaluate(async () => (await window.orvia!.recentRuns()).runs);
  const patch = run!.patch!;
  const saved = readFileSync(patch, "utf8");
  expect(saved).toContain("+updated");
  writeFileSync(patch, saved.replace("+updated", "+different"));
  const reload = review.getByRole("button", { name: "Reload patch" });
  await reload.click();
  await expect(review).toContainText("Patch or source changed");
  await expect(apply).toHaveCount(0);
  await expect(review).toContainText("Previous result · " + result);
  await expect(review).not.toContainText("Latest verification · passed");
  await verify.click();
  await expect(review).toContainText("Latest verification · " +
    (process.env.ORVIA_TEST_REPOSITORY === "1" ? "failed" : "unavailable"));
  await review.getByText(/Earlier checks/).click();
  await expect(review).toContainText("Different patch or source");
  expect(git(repo, "status", "--porcelain")).toBe("");
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("old\n");
  expect(readFileSync(info.outputPath("calls"), "utf8").trim().split("\n")).toHaveLength(1);
});

test("exports only the reviewed patch to a new file outside the source", async ({ desktop }, info) => {
  const { sampleRepo, git } = await import("../../../tests/repository");
  const home = info.outputPath();
  const repo = sampleRepo(home);
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), info.outputPath("codex"));
  writeFileSync(info.outputPath("scenario"), "ok");
  execFileSync(process.execPath, ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, "Update value"],
    { env: { HOME: home, PATH: home } });
  const page = await desktop.firstWindow();
  await page.getByRole("link", { name: "Runs", exact: true }).click();
  await page.getByRole("button", { name: "Review patch" }).click();
  const review = page.getByRole("region", { name: "Saved patch" });
  const save = review.getByRole("button", { name: "Export patch" });
  await expect(save).toBeVisible();
  const [run] = await page.evaluate(async () => (await window.orvia!.recentRuns()).runs);
  const patch = run!.patch!;
  const original = readFileSync(patch);
  const output = join(home, "reviewed change.patch");
  const inside = join(repo, "inside.patch");
  await desktop.evaluate(({ dialog }, paths) => {
    dialog.showSaveDialog = async () => {
      const filePath = paths.shift() ?? "";
      return { canceled: !filePath, filePath };
    };
  }, ["", inside, output, output, output]);
  await save.click();
  await expect(review).toContainText("Export cancelled");
  expect(existsSync(output)).toBe(false);
  await save.click();
  await expect(review).toContainText("outside the source repository");
  expect(existsSync(inside)).toBe(false);
  writeFileSync(patch, "changed");
  await save.click();
  await expect(review).toContainText("Reload and review before exporting");
  expect(existsSync(output)).toBe(false);
  writeFileSync(patch, original);
  await save.click();
  await expect(review).toContainText("Patch exported");
  expect(readFileSync(output)).toEqual(original);
  git(repo, "apply", "--check", output);
  writeFileSync(output, "existing file");
  await save.click();
  await expect(review).toContainText("File already exists");
  expect(readFileSync(output, "utf8")).toBe("existing file");
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("publishes only after native approval and keeps the local staged tree", async ({ desktop }, info) => {
  test.skip(process.env.ORVIA_TEST_REPOSITORY !== "1", "Requires the Node Docker image");
  test.setTimeout(90000);
  const { sampleRepo, git } = await import("../../../tests/repository");
  const { publishingFixture } = await import("../../../tests/publishing");
  const home = info.outputPath();
  const repo = sampleRepo(home);
  writeFileSync(join(repo, "package.json"), JSON.stringify({ scripts: { test: "node check.mjs" } }));
  writeFileSync(join(repo, "check.mjs"), 'import { readFileSync } from "node:fs";\n' +
    'if (readFileSync("value.txt", "utf8").trim() !== "updated") process.exit(1);');
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qsm", "test: add script");
  const remote = publishingFixture(home, repo);
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/docker", info.outputPath("docker"));
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), info.outputPath("codex"));
  writeFileSync(info.outputPath("scenario"), "ok");
  const branch = git(repo, "branch", "--show-current").trim();
  const base = git(repo, "rev-parse", "HEAD").trim();
  execFileSync(process.execPath, ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, "Update value"],
    { env: { HOME: home, PATH: home } });
  const page = await desktop.firstWindow();
  await page.getByRole("link", { name: "Runs", exact: true }).click();
  await page.getByRole("button", { name: "Review patch" }).click();
  const review = page.getByRole("region", { name: "Saved patch" });
  const button = (name: string) => review.getByRole("button", { name });
  await button("Verify repository").click();
  await expect(review).toContainText("test · passed", { timeout: 15000 });
  const title = "fix: persist updated value";
  await desktop.evaluate(({ dialog }, title) => {
    let count = 0;
    dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
      const options = second ?? ("message" in first ? first : undefined);
      if (options?.defaultId !== 0) throw new Error("Expected cancellation by default");
      if (options.message.includes("Publish")) {
        if (!options.message.includes("example/project (private)") ||
          ![title, "@fixture", "Signed-off-by: Fixture <fixture@example.invalid>"].every(s => options.detail?.includes(s))) {
          throw new Error("Missing publication details");
        }
        if (!count++) return { response: 0, checkboxChecked: false };
      }
      return { response: 1, checkboxChecked: false };
    };
  }, title);
  await expect(button("Review publication")).toHaveCount(0);
  await button("Apply verified patch").click();
  await review.getByLabel("Commit and PR title").fill(title);
  const tree = git(repo, "write-tree");
  const publish = button("Review publication");
  await publish.click();
  await expect(review).toContainText("Publication cancelled", { timeout: 15000 });
  expect(git(remote, "branch", "--list", "orvia/*")).toBe("");
  expect(existsSync(join(home, "request.json"))).toBe(false);
  await publish.click();
  await expect(review).toContainText("https://github.com/example/project/pull/42", { timeout: 20000 });
  const request = JSON.parse(readFileSync(join(home, "request.json"), "utf8"));
  expect(request).toEqual({ title, base: branch, head: expect.stringMatching(/^orvia\//), draft: true });
  expect(git(remote, "rev-parse", request.head + "^{tree}")).toBe(tree);
  expect(git(remote, "rev-parse", request.head + "^").trim()).toBe(base);
  expect(git(remote, "log", "-1", "--format=%B", request.head)).toContain("Signed-off-by: Fixture <fixture@example.invalid>");
  expect(git(repo, "write-tree")).toBe(tree);
  expect(git(repo, "rev-parse", "HEAD").trim()).toBe(base);
  await button("Reload patch").click();
  await expect(review).toContainText("Draft PR created");
  await expect(publish).toHaveCount(0);
});

test("Auto requires a new preview if the selected provider changes during approval", async ({ desktop }, info) => {
  const { cartRepo, git } = await import("../../../tests/repository");
  const repo = cartRepo(info.outputPath());
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  symlinkSync(resolve("tests/helpers/fake-provider.ts"), info.outputPath("claude"));
  writeFileSync(info.outputPath("scenario"), "patch");
  const prompt = await desktop.evaluateHandle(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    const state = { detail: "", answer: (_response: number) => {} };
    dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
      state.detail = second?.detail ?? ("detail" in first ? first.detail ?? "" : "");
      return new Promise(resolve => {
        state.answer = response => {
          state.detail = "";
          resolve({ response, checkboxChecked: false });
        };
      });
    };
    return state;
  }, repo);
  const page = await desktop.firstWindow();
  await page.getByRole("button", { name: "New task", exact: true }).click();
  const auto = page.getByRole("button", { name: "Auto", exact: true });
  await expect(auto).toHaveCount(0);
  await page.getByLabel("Task mode").selectOption("live");
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Task title").fill("Update cart storage");
  const choose = page.getByRole("button", { name: "Choose repository" });
  const status = page.getByRole("status");
  const detail = () => prompt.evaluate(state => state.detail);
  await choose.click();
  await expect.poll(detail).toContain("Selected: codex (logic, first eligible in configured order)");
  expect(await detail()).not.toContain("Plan ID:");
  writeFileSync(info.outputPath(".orvia/config.json"), JSON.stringify({ order: ["claude", "codex"] }));
  await prompt.evaluate(state => state.answer(1));
  await expect(status).toContainText("run plan changed");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  await choose.click();
  await expect.poll(detail).toContain("Selected: claude");
  await prompt.evaluate(state => state.answer(0));
  await expect(status).toContainText("Run canceled.");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  await choose.click();
  await expect.poll(detail).toContain("Selected: claude");
  await prompt.evaluate(state => state.answer(1));
  await expect(status).toContainText("Provider: claude", { timeout: 15000 });
  expect(readFileSync(info.outputPath("calls"), "utf8").trim().split("\n")).toHaveLength(1);
  expect(git(repo, "status", "--porcelain")).toBe("");
});

for (const [feed, first, older] of [
  ["all pull requests", "Fix login", "Add sessions"],
  ["open issues", "Login regression", "Missing avatar"],
] as const) {
  test(`retries the failed GitHub page for ${feed} without losing rows`, async ({ desktop }, info) => {
    symlinkSync(process.execPath, info.outputPath("node"));
    symlinkSync(resolve("tests/helpers/fake-gh.ts"), info.outputPath("gh"));
    const page = await desktop.firstWindow();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("link", { name: "GitHub", exact: true }).click();
    await button("Connect GitHub").click();
    await button("Load more repositories").click();
    await page.getByRole("button", { name: /river\/two/ }).click();
    if (feed === "open issues") {
      await button("Issues").click();
      await page.getByLabel("Open only").check();
    }
    await expect(button(first)).toBeVisible();
    const failure = info.outputPath("fail-activity-page");
    writeFileSync(failure, "");
    await button("Load more").click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("GitHub request failed");
    await expect(button(first)).toBeVisible();
    await expect(button(older)).toHaveCount(0);
    await expect(button("Retry")).toBeVisible();
    await expect(button("Load more")).toHaveCount(0);
    unlinkSync(failure);
    await button("Retry").click();
    await expect(button(older)).toBeVisible();
    await expect(page.getByText(/river\/two #/)).toHaveCount(2);
    await expect(button(first)).toHaveCount(1);
    await expect(alert).toHaveCount(0);
    await expect(button("Retry")).toHaveCount(0);
    await expect(button("Load more")).toHaveCount(0);
  });
}

test("analytics uses all local live attempts and keeps missing values separate from zero", async ({ desktop }, info) => {
  const { seed } = await import("../../../tests/helpers/routing-history");
  const page = await desktop.firstWindow();
  const dbPath = info.outputPath(".orvia/history.sqlite");
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByText(/No live attempts yet/)).toBeVisible();
  expect(existsSync(dbPath)).toBe(false);

  execFileSync(process.execPath, ["src/cli/index.ts", "run", "--fixture", "reference", "Sample only"],
    { env: { ...process.env, HOME: info.outputPath() } });
  const db = new DatabaseSync(dbPath, { timeout: 3000 });
  try {
    seed(db, "first", { input: 12 });
    db.exec("INSERT INTO attempts VALUES ('first', 2, 'captured', 'private.patch', 300, NULL, 0)");
    for (let i = 0; i < 20; i++) {
      seed(db, "ui-" + i, { category: "ui", provider: "claude", input: 0, verdict: "failed" });
    }
    seed(db, "unknown", { category: "docs", provider: "gemini", input: null });
    db.exec("UPDATE attempts SET output_tokens = NULL, elapsed_ms = NULL WHERE run_id = 'unknown'");
  } finally {
    db.close();
  }

  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(page.getByRole("progressbar")).toHaveAttribute("max", "22");
  await expect(page.getByText("Includes 1 repair")).toBeVisible();
  await expect(page.getByText("Incomplete reporting")).toBeVisible();
  const rows = await page.evaluate(() => window.orvia!.usage());
  expect(JSON.stringify(rows)).not.toContain("private");
  expect(rows).toContainEqual(expect.objectContaining({
    provider: "codex", runs: 1, attempts: 2, repairs: 1, passed: 1, elapsed: 400, inputs: 12, missing_input: 1, outputs: 0,
  }));

  const filter = page.getByLabel("Filter by task type");
  await filter.selectOption("logic");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByText("1 missing")).toBeVisible();
  await expect(page.getByText("12*", { exact: true })).toBeVisible();
  await expect(table.getByText("400 ms")).toBeVisible();
  await filter.selectOption("ui");
  await expect(table.getByRole("cell", { name: "0", exact: true })).toHaveCount(3);
  await expect(page.getByText("Incomplete reporting")).toHaveCount(0);
  await filter.selectOption("docs");
  await expect(table.getByText("Unknown", { exact: true })).toHaveCount(3);
  await expect(page.getByText("Unknown", { exact: true })).toHaveCount(4);
});

test("analytics can retry after a local history read error", async ({ desktop }, info) => {
  const page = await desktop.firstWindow();
  const path = info.outputPath(".orvia/history.sqlite");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "invalid database");
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t load usage");
  unlinkSync(path);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText(/No live attempts yet/)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("checks local setup and reopens a recent repository through native approval", async ({ desktop }, info) => {
  const { cartRepo, git } = await import("../../../tests/repository");
  const repo = cartRepo(info.outputPath());
  symlinkSync(process.execPath, info.outputPath("node"));
  writeFileSync(info.outputPath("scenario"), "patch");
  const page = await desktop.firstWindow();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const setup = page.getByRole("region", { name: "Local setup" });
  const prompts = await desktop.evaluateHandle(({ dialog }, path) => {
    const seen = { picker: 0, plans: [] as string[] };
    dialog.showOpenDialog = async () => {
      seen.picker++;
      return { canceled: false, filePaths: [path] };
    };
    dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
      seen.plans.push(second?.detail ?? ("detail" in first ? first.detail ?? "" : ""));
      return { response: seen.plans.length === 1 ? 1 : 0, checkboxChecked: false };
    };
    return seen;
  }, repo);

  await button("New task").click();
  await expect(button("Check setup")).toHaveCount(0);
  await page.getByLabel("Task mode").selectOption("live");
  await button("Claude").click();
  await button("Check setup").click();
  await expect(setup).toContainText("Install Git, then reopen Orvia.");
  await expect(setup).toContainText("Install Docker");
  await expect(setup).toContainText("claude auth login");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  symlinkSync("/usr/bin/git", info.outputPath("git"));
  writeFileSync(info.outputPath("docker"), '#!/bin/sh\n[ "$1" = "--version" ] && echo "Docker version 29.1.0"\n', { mode: 0o755 });
  await button("Codex").click();
  await button("Check setup").click();
  await expect(setup).toContainText("Git · Ready");
  await expect(setup).toContainText("Start Docker");
  await expect(setup).toContainText("ChatGPT login detected");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  await page.getByLabel("Task title").fill("Update cart storage");
  await button("Choose repository").click();
  await expect(page.getByRole("status")).toContainText("Verification: not run", { timeout: 15000 });
  await page.reload();
  await button("New task").click();
  await page.getByLabel("Task mode").selectOption("live");
  await page.getByLabel("Task title").fill("Update cart storage again");
  const recent = page.getByLabel("Recent repository");
  await expect(recent.locator("option")).toHaveCount(2);
  await recent.selectOption({ label: repo });

  writeFileSync(info.outputPath("sample repo", "untracked.txt"), "local work");
  await button("Review task plan").click();
  await expect(page.getByRole("status")).toContainText("The source must be clean");
  unlinkSync(info.outputPath("sample repo", "untracked.txt"));

  await button("Review task plan").click();
  await expect(page.getByRole("status")).toContainText("Run canceled.");
  const seen = await prompts.jsonValue();
  expect(seen.picker).toBe(1);
  expect(seen.plans).toHaveLength(2);
  expect(seen.plans[1]).toContain(repo);
  expect(readFileSync(info.outputPath("calls"), "utf8").trim().split("\n")).toHaveLength(1);
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("starts an editable task from a GitHub issue and checks the local origin at launch", async ({ desktop }, info) => {
  const { cartRepo, git } = await import("../../../tests/repository");
  const repo = cartRepo(info.outputPath());
  git(repo, "branch", "-M", "issue-test");
  git(repo, "remote", "add", "origin", "https://github.com/river/one.git");
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  symlinkSync(resolve("tests/helpers/fake-gh.ts"), info.outputPath("gh"));
  writeFileSync(info.outputPath("scenario"), "patch");
  const prompt = await desktop.evaluateHandle(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    const state = { detail: "", answer: (_response: number) => {} };
    dialog.showMessageBox = async (first, second?: Electron.MessageBoxOptions) => {
      state.detail = second?.detail ?? ("detail" in first ? first.detail ?? "" : "");
      return new Promise(resolve => {
        state.answer = response => {
          state.detail = "";
          resolve({ response, checkboxChecked: false });
        };
      });
    };
    return state;
  }, repo);

  const page = await desktop.firstWindow();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("link", { name: "GitHub", exact: true }).click();
  await button("Connect GitHub").click();
  await button("Load more repositories").click();
  await page.getByRole("button", { name: /river\/two/ }).click();
  await button("Issues").click();
  await button("Start task for issue #9").click();
  const form = page.getByRole("dialog", { name: "New task" });
  await expect(form).toContainText("river/two #9");
  await expect(form.getByLabel("Task title")).toHaveValue("Login regression");
  await expect(form.getByLabel("Instructions")).toHaveValue("Fix the login flow for river/two.");
  await form.getByLabel("Instructions").fill("Update cart storage while checking this login regression.");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  const choose = form.getByRole("button", { name: "Choose repository" });
  const status = form.getByRole("status");
  await choose.click();
  await expect(status).toContainText("Choose a checkout of river/two");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  git(repo, "remote", "set-url", "origin", "git@github.com:River/Two.git");
  await choose.click();
  const detail = () => prompt.evaluate(state => state.detail);
  await expect.poll(detail).toContain("Branch: issue-test");
  expect(await detail()).toContain("https://github.com/river/two/issues/9");
  await prompt.evaluate(state => state.answer(0));
  await expect(status).toContainText("Run canceled.");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  await choose.click();
  await expect.poll(detail).toContain("Branch: issue-test");
  git(repo, "remote", "set-url", "origin", "https://github.com/river/one.git");
  await prompt.evaluate(state => state.answer(1));
  await expect(status).toContainText("Choose a checkout of river/two");
  expect(existsSync(info.outputPath("calls"))).toBe(false);

  git(repo, "remote", "set-url", "origin", "https://github.com/river/two.git");
  await choose.click();
  await expect.poll(detail).toContain("GitHub repository: river/two");
  await prompt.evaluate(state => state.answer(1));
  await expect(status).toContainText("Verification: not run", { timeout: 15000 });
  const calls = readFileSync(info.outputPath("calls"), "utf8").trim().split("\n");
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0]!).input).toContain("https://github.com/river/two/issues/9");
  expect(JSON.parse(calls[0]!).input).toContain("Update cart storage while checking this login regression.");
  expect(git(repo, "status", "--porcelain")).toBe("");
});

test("runs a repository browser suite against the saved patch and shows its evidence", async ({ desktop }, info) => {
  test.skip(process.env.ORVIA_TEST_REPOSITORY_E2E !== "1", "Requires the prepared Orvia browser image");
  test.setTimeout(120000);
  const { sampleRepo, git } = await import("../../../tests/repository");
  const repo = sampleRepo(info.outputPath());
  symlinkSync(process.execPath, info.outputPath("node"));
  symlinkSync("/usr/bin/git", info.outputPath("git"));
  symlinkSync("/usr/bin/docker", info.outputPath("docker"));
  symlinkSync(resolve("tests/helpers/fake-codex.ts"), info.outputPath("codex"));
  writeFileSync(info.outputPath("scenario"), "ok");

  const files = {
    ".gitignore": "ignored.txt\nnode_modules/\n.e2e/\n",
    "package.json": JSON.stringify({ type: "module", scripts: {
      test: "node --test smoke.mjs", "test:e2e": "e2e run --trace on --no-cache",
    } }),
    "smoke.mjs": `
      import assert from "node:assert/strict";
      import { readFileSync } from "node:fs";
      assert.match(readFileSync("value.txt", "utf8"), /^(updated|fixed)$/m);
    `,
    "server.mjs": `
      import { createServer } from "node:http";
      import { readFileSync } from "node:fs";
      const persist = readFileSync("value.txt", "utf8").trim() === "fixed";
      createServer((_, res) => {
        res.setHeader("Content-Type", "text/html");
        res.end('<title>Preferences</title><button>Enable dark mode</button><p id="status">Light mode</p><script>' +
          'const status = document.querySelector("#status");' +
          'if (localStorage.mode === "dark") status.textContent = "Dark mode";' +
          'document.querySelector("button").onclick = () => {' +
          'status.textContent = "Dark mode";' +
          (persist ? 'localStorage.mode = "dark";' : '') +
          '};</script>');
      }).listen(4272, "127.0.0.1");
    `,
    "e2e.config.mjs": `
      import { web } from "@e2e-dev/web";
      export default {
        projectId: "preferences", tests: ["preferences.e2e.mjs"], workers: 1, retries: 0,
        actionTimeout: 4000, assertionTimeout: 1500,
        targets: [{ name: "chromium", engine: web(), app: {
          url: "http://127.0.0.1:4272", command: { executable: "node", args: ["server.mjs"] },
        } }],
      };
    `,
    "preferences.e2e.mjs": `
      import { test } from "@e2e-dev/web";
      import { expect } from "e2e";
      test("retains dark mode after reload", async ({ app, browser, screen }) => {
        await app.open("/");
        await screen.getByRole("button", "Enable dark mode").tap();
        await expect(screen.getByText("Dark mode")).toBeVisible();
        await browser.reload();
        await screen.getByRole("button", "Enable dark mode").waitFor();
        await app.screenshot("preferences-after-reload");
        await expect(screen.getByText("Dark mode")).toBeVisible();
      });
    `,
  };
  for (const [name, contents] of Object.entries(files)) writeFileSync(join(repo, name), contents);
  git(repo, "add", ".");
  git(repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qsm", "test: add preferences app");
  const container = execFileSync("/usr/bin/docker", ["create", "--pull", "never", "orvia-cart:1"], { encoding: "utf8" }).trim();
  try {
    execFileSync("/usr/bin/docker", ["cp", container + ":/opt/evaluators/cart/node_modules", join(repo, "node_modules")]);
  } finally {
    execFileSync("/usr/bin/docker", ["rm", container]);
  }
  execFileSync(process.execPath, ["src/cli/index.ts", "run", "--provider", "codex", "--repo", repo, "Persist dark mode"],
    { env: { HOME: info.outputPath(), PATH: info.outputPath() } });

  const page = await desktop.firstWindow();
  await page.getByRole("link", { name: "Runs", exact: true }).click();
  await page.getByRole("button", { name: "Review patch" }).click();
  const review = page.getByRole("region", { name: "Saved patch" });
  const verify = review.getByRole("button", { name: "Verify repository" });
  const apply = review.getByRole("button", { name: "Apply verified patch" });
  await verify.click();
  await expect(review).toContainText("test · passed", { timeout: 30000 });
  await expect(review).toContainText("browser · failed");
  await expect(review).toContainText("Dark mode");
  await expect(apply).toHaveCount(0);
  await review.getByText(/Browser screenshots/).click();
  const image = review.getByRole("img", { name: "Browser screenshot 1" });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  const [run] = await page.evaluate(async () => (await window.orvia!.recentRuns()).runs);
  const patch = run!.patch!;
  const saved = readFileSync(patch, "utf8");
  expect(saved).toContain("+updated");
  writeFileSync(patch, saved.replace("+updated", "+fixed"));
  await review.getByRole("button", { name: "Reload patch" }).click();
  await expect(review).toContainText("Patch or source changed");
  await expect(apply).toHaveCount(0);
  await verify.click();
  await expect(review).toContainText("browser · passed", { timeout: 30000 });
  await expect(apply).toBeVisible();
  await expect(review.getByText(/Browser screenshots/)).toBeVisible();
  expect(git(repo, "status", "--porcelain")).toBe("");
  expect(readFileSync(join(repo, "value.txt"), "utf8")).toBe("old\n");
  expect(readFileSync(info.outputPath("calls"), "utf8").trim().split("\n")).toHaveLength(1);
});
