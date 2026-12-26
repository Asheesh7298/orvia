import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: process.env.ORVIA_TEST_LOCAL_AUTH === "1" ? "**/*.local-auth.ts" : "**/*.electron.ts",
  outputDir: "../../.e2e/electron",
});
