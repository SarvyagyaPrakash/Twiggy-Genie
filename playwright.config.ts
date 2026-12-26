import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:3115",
    headless: true,
  },
  webServer: {
    command: "E2E_LOCAL_HARNESS=1 GENIE_MOCK_LLM=1 npx next start -p 3115",
    url: "http://127.0.0.1:3115/api/health",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
