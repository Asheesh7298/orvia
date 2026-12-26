import { _electron, type TestInfo } from "@playwright/test";

export function openAccount(info: TestInfo, mode: "local" | "hosted") {
  const home = info.outputPath();
  return _electron.launch({
    args: [".", "--user-data-dir=" + info.outputPath("profile")],
    chromiumSandbox: true,
    env: {
      ...process.env, HOME: home, PATH: home,
      ORVIA_AUTH_URL: mode === "local" ? "http://127.0.0.1:57821" : "https://fixture.supabase.co/auth/v1",
      ORVIA_PUBLISHABLE_KEY: mode === "local" ? "" : "sb_publishable_fixture",
    },
  });
}
