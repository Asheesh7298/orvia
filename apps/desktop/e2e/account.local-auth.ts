import { expect, test } from "@playwright/test";
import { openAccount } from "./account";

test("uses a local inbox code, isolates the session and clears the workspace on logout", async ({ request }, info) => {
  const app = await openAccount(info, "local");
  try {
    const page = await app.firstWindow();
    expect(await page.evaluate(() => window.orvia!.github({ action: "connect" }))).toEqual({ type: "disconnected" });
    const email = "river" + Date.now() + "@example.test";
    await page.getByLabel("Email address").fill(email);
    await page.getByText("Continue with email").click();
    const input = page.getByLabel("Verification code");
    await expect(input).toBeVisible();
    const inbox = "http://127.0.0.1:57825/api/v1";
    const search = await request.get(inbox + "/search", { params: { query: "to:" + email } });
    const id = (await search.json()).messages[0].ID;
    const mail = await request.get(inbox + "/message/" + id);
    const token = (await mail.json()).Text.match(/\d{6,10}/)[0];
    await input.fill(token === "000000" ? "111111" : "000000");
    await page.getByText("Verify code").click();
    await expect(page.getByRole("alert")).toContainText("invalid or expired");
    await input.fill(token);
    await page.getByText("Verify code").click();
    await expect(page.getByRole("button", { name: "Connect GitHub" })).toBeVisible();
    await page.getByText("Continue to workspace").click();
    await page.reload();
    await expect(page.getByRole("heading", { name: /Good .*river/ })).toBeVisible();
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.getByText(email)).toBeVisible();
    await page.getByRole("button", { name: "Check access" }).click();
    await expect(page.getByText("Antigravity (agy) missing")).toBeVisible();
    const state = await page.evaluate(() => window.orvia!.account({ action: "status" }));
    expect(Object.keys(state.profile!).sort()).toEqual(["email", "id", "name"]);
    await page.getByLabel("Display name").fill("Private name");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Sign out").click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("Private name");
    await page.reload();
    await expect(page.getByLabel("Email address")).toBeVisible();
    expect(await page.pageErrors()).toEqual([]);
  } finally {
    await app.close();
  }
});
