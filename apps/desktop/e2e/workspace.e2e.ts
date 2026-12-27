import { expect, test, type Page } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good .*Asheesh/ })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test("creates a project, queues a task, and saves a reversible patch review", async ({ page }) => {
  await button(page, "New project").click();
  expect(await page.evaluate(() => window.orvia)).toBeUndefined();
  await expect(page.getByRole("link", { name: "GitHub", exact: true })).toHaveCount(0);
  await expect(button(page, "Choose folder")).toHaveCount(0);
  const name = page.getByLabel("Project name");
  await name.fill("Orvia");
  await expect(button(page, "Create project")).toBeDisabled();
  await name.fill("Portfolio");
  await button(page, "Create project").click();
  await expect(page.getByRole("heading", { name: "Portfolio" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-4");
  await expect(button(page, "Create task")).toBeDisabled();
  await page.getByLabel("Task title").fill("Add navigation");
  await page.getByLabel(/Instructions/).fill("Include mobile navigation.");
  await button(page, "Gemini").click();
  await button(page, "Create task").click();
  await expect(page.getByText("Include mobile navigation.", { exact: true })).toBeVisible();
  await button(page, "Start preview").click();
  await button(page, "Stop").click();
  await button(page, "Start preview").click();
  await button(page, "Finish preview").click();
  await page.getByLabel("Demo message").fill("Which files?");
  await button(page, "Send message").click();
  await expect(page.getByText(/sample patch covers task.md/)).toBeVisible();
  await button(page, "Accept").click();
  await page.reload();
  await expect(page.getByText("Accepted in preview")).toBeVisible();
  await button(page, "Undo").click();
  await button(page, "Reject").click();
  await expect(page.getByText("Rejected in preview")).toBeVisible();
  await button(page, "Mark done").click();
  await page.getByRole("link", { name: "Portfolio" }).last().click();
  await expect(page.getByRole("link", { name: "Add navigation" })).toBeVisible();
});

test("finds PRs, bookmarks, filters and moves work without changing the review", async ({ page }) => {
  await page.getByRole("link", { name: "Pull requests", exact: true }).click();
  await button(page, "Changes requested").click();
  await button(page, "Bookmark Refactor button variants").click();
  await button(page, "Saved").click();
  await button(page, "Board view").click();
  await page.getByLabel("Move Refactor button variants").selectOption("Done");
  await page.getByRole("link", { name: "Refactor button variants" }).click();
  await expect(button(page, "Checks")).toBeVisible();
  await page.goBack();
  await expect(button(page, "Board view")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Saved")).toHaveAttribute("aria-pressed", "true");
  await button(page, "List view").click();
  await expect(page.getByText("Changes requested", { exact: true }).last()).toBeVisible();
  await page.getByRole("link", { name: "Refactor button variants" }).click();
  await button(page, "Checks").click();
  await expect(page.getByText(/Compact button expected/)).toBeVisible();
  await button(page, "Terminal").click();
  await expect(page.getByText(/git diff --name-only/)).toBeVisible();
  await button(page, "Changes").click();
  await expect(page.getByText("- const size", { exact: false })).toBeVisible();
  await expect(button(page, "Reopen task")).toBeVisible();
});

test("supports keyboard search, shortcuts, theme changes and reset", async ({ page }) => {
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox");
  await search.fill("missing project");
  await expect(page.getByRole("status")).toContainText("No results");
  await search.fill("#128");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Cache provider availability checks" })).toBeVisible();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await search.fill("Settings");
  await search.press("Enter");
  await button(page, "Light").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await button(page, "Reset workspace").click();
  await button(page, "Reset demo").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: /Active tasks/ })).toBeVisible();
});

test("keeps navigation, inbox and agent preferences in sync", async ({ page }) => {
  await button(page, "Collapse sidebar").click();
  await page.getByRole("link", { name: "Notifications" }).click();
  await button(page, "Mark all read").click();
  await button(page, "Unread (0)").click();
  await expect(page.getByText(/all caught up/)).toBeVisible();
  await button(page, "Expand sidebar").click();
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  await expect(button(page, "Refresh access")).toHaveCount(0);
  await button(page, "Set as default").last().click();
  await button(page, "Try Gemini").click();
  await expect(button(page, "Gemini")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await page.getByLabel("Filter analytics by project").selectOption("relay");
  await expect(page.getByText("Unknown", { exact: true })).toBeVisible();
});

test("mobile menu, back navigation and recovery from a missing item", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await button(page, "Open navigation").click();
  await page.getByRole("link", { name: "Orvia", exact: true }).click();
  await button(page, "Issues").click();
  await page.getByRole("link", { name: "Export routing traces" }).click();
  await expect(page.getByRole("heading", { name: "Export routing traces" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Orvia", exact: true })).toBeVisible();
  await page.goto("/#/work/no-such-task");
  await page.getByRole("link", { name: "Back to overview" }).click();
  await expect(page.getByRole("heading", { name: /Active tasks/ })).toBeVisible();
});

test("keyboard review stays scoped when projects use the same branch", async ({ page }) => {
  const review = page.getByRole("group", { name: "Patch review" });
  const urls: string[] = [];
  for (const project of ["Orvia", "Prism UI"]) {
    await button(page, "New task").click();
    await page.getByRole("combobox", { name: "Project" }).selectOption({ label: project });
    await page.getByLabel("Task title").fill("Fix login");
    await button(page, "Create task").click();
    await expect(review).toContainText(project);
    await expect(review).toContainText("task/fix-login");
    urls.push(page.url());
  }

  const accept = button(page, "Accept");
  await expect(accept).toHaveAccessibleDescription(/Prism UI.*task\/fix-login/);
  await button(page, "Reject").focus();
  await page.keyboard.press("Tab");
  await expect(accept).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(review).toContainText("Accepted in preview");

  await page.goto(urls[0]!);
  await expect(accept).toHaveAccessibleDescription(/Orvia.*task\/fix-login/);
  await expect(review).toContainText("Sample patch");
});
