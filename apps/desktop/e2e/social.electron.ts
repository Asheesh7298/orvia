import { expect, test } from "@playwright/test";
import { openAccount } from "./account";

test("opens a scoped browser login, cancels, retries and exchanges only a loopback code", async ({}, info) => {
  const app = await openAccount(info, "hosted");
  try {
    const page = await app.firstWindow();
    const signIn = await app.evaluateHandle(({ shell }) => {
      // Exercise the real PKCE client and loopback listener without opening an external account.
      const browser = { url: "" };
      shell.openExternal = async url => { browser.url = url; };
      globalThis.fetch = async (input, init) => {
        const url = new URL(String(input));
        const body = JSON.parse(String(init?.body));
        if (url.href !== "https://fixture.supabase.co/auth/v1/token?grant_type=pkce" ||
            body.auth_code !== "fixture-code" || !body.code_verifier) throw new Error("Unexpected exchange");
        return Response.json({
          access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600, token_type: "bearer",
          user: { id: "test-id", email: "test@example.test", user_metadata: { full_name: "River" } },
        });
      };
      return browser;
    });
    const opened = () => signIn.evaluate(browser => browser.url);
    await page.getByRole("button", { name: "GitHub" }).click();
    await expect.poll(opened).toContain("provider=github");
    const url = new URL(await opened());
    expect(url.origin + url.pathname).toBe("https://fixture.supabase.co/auth/v1/authorize");
    expect(url.searchParams.get("scopes")).toBeNull();
    expect(url.searchParams.get("code_challenge_method")?.toLowerCase()).toBe("s256");
    const callback = url.searchParams.get("redirect_to");
    expect(callback).toBe("http://127.0.0.1:57831/callback");
    await page.getByText("Cancel").click();
    await page.getByRole("button", { name: "Google" }).click();
    await expect.poll(opened).toContain("provider=google");
    expect((await fetch(new URL("/wrong", callback!))).status).toBe(404);
    expect((await fetch(callback + "?code=fixture-code")).status).toBe(200);
    await page.getByText("Continue to workspace").click();
    await expect(page.getByRole("heading", { name: /Good .*River/ })).toBeVisible();
    const stored = await page.evaluate(() => JSON.stringify([sessionStorage, localStorage]));
    expect(stored).not.toMatch(/test-access|test-refresh|fixture-code/);
    expect(await page.pageErrors()).toEqual([]);
  } finally {
    await app.close();
  }
});
