import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4198";
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: "../../.e2e/desktop",
  use: { baseURL, trace: "retain-on-failure", locale: "en-US" },
  webServer: {
    command: "pnpm --dir ../.. preview --host 127.0.0.1 --port 4198 --strictPort",
    url: baseURL,
  },
});
