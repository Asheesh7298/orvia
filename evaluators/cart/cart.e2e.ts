import { test } from "@e2e-dev/web";
import { expect } from "e2e";

test.describe("Cart persistence", () => {
  test.beforeEach(async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "Remove Ink pen").waitFor();
    const remove = screen.getByRole("button", "Remove Notebook");
    await remove.tap();
    await remove.waitFor({ state: "hidden" });
  });

  test("reload keeps the notebook removed and preserves the pens", async ({ app, browser, screen }) => {
    await browser.reload();
    await screen.getByRole("button", "Remove Ink pen").waitFor();
    await app.screenshot("after-reload");

    await expect(screen.getByRole("button", "Remove Notebook")).toHaveCount(0);
    await expect(screen.getByRole("listitem")).toHaveCount(1);
    await expect(screen.getByText("Qty 2")).toBeVisible();
    await expect(screen.getByTestId("total")).toHaveText("$2.00");
  });

  test("removing the final item leaves an empty cart after reload", async ({ app, browser, screen }) => {
    await browser.reload();
    const remove = screen.getByRole("button", "Remove Ink pen");
    await remove.tap();
    await remove.waitFor({ state: "hidden" });
    await browser.reload();
    await app.screenshot("last-item");

    await expect(screen.getByText("Your cart is empty.")).toBeVisible();
    await expect(screen.getByRole("listitem")).toHaveCount(0);
    await expect(screen.getByTestId("total")).toHaveText("$0.00");
  });
});
