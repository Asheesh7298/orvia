import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.electron.ts",
  outputDir: "../../.e2e/electron",
});
