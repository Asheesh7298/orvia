import { _electron, expect, test as base, type ElectronApplication } from "@playwright/test";
import { existsSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const test = base.extend<{ desktop: ElectronApplication }>({
  desktop: async ({}, use, info) => {
    const home = info.outputPath();
    const desktop = await _electron.launch({
      args: [".", "--user-data-dir=" + join(home, "profile")],
      chromiumSandbox: true,
      env: { ...process.env, HOME: home, PATH: home, ORVIA_AUTH_URL: "", ORVIA_PUBLISHABLE_KEY: "" },
    });
    try {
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
    "account", "checkProviders", "chooseFolder", "github", "onSignedOut",
  ]);
  await expect(page.evaluate(() => window.orvia!.account({
    action: "social", provider: "file:///tmp" as "github",
  }))).rejects.toThrow("Invalid account request");
  await expect(page.evaluate(() => window.orvia!.github({
    action: "open", id: "unknown", number: 1, destination: "file:///tmp" as "pull",
  }))).rejects.toThrow("Invalid GitHub request");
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
