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
