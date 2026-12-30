import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173";
export default defineConfig({
  testDir: ".",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 3,
  reporter: "list",
  webServer: {
    command: "python3 -m http.server 4173 --bind 127.0.0.1 --directory ../../_site",
    url: baseURL + "/labs/",
    reuseExistingServer: !process.env.CI,
  },
  use: { baseURL, viewport: { width: 1280, height: 900 } },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        launchOptions: {
          executablePath: process.env.CHROMIUM_PATH || undefined,
        },
      },
    },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
});
