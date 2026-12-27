import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: process.env.ORVIA_TEST_LOCAL_AUTH === "1" ? "**/*.local-auth.ts" : "**/*.electron.ts",
  outputDir: process.env.ORVIA_TEST_BINARY ? "../../.e2e/package" : "../../.e2e/electron",
});
