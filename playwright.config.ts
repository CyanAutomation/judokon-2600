import { defineConfig, devices } from "@playwright/test";
import { env } from "node:process";

export default defineConfig({
  testDir: "./e2e",
  timeout: 20_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }]
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [
    {
      name: "chromium",
      testMatch: "game-flow.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
          ? { executablePath: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
          : undefined
      }
    },
    {
      name: "iphone-compact",
      testMatch: ["iphone-game-flow.spec.ts", "iphone-setup-flow.spec.ts"],
      use: { ...devices["iPhone SE (3rd gen)"], browserName: "webkit", serviceWorkers: "block" }
    },
    {
      name: "iphone-modern",
      testMatch: ["iphone-game-flow.spec.ts", "iphone-setup-flow.spec.ts"],
      use: { ...devices["iPhone 15"], browserName: "webkit", serviceWorkers: "block" }
    },
    {
      name: "iphone-short",
      testMatch: "iphone-setup-flow.spec.ts",
      use: { ...devices["iPhone SE (3rd gen)"], viewport: { width: 375, height: 570 }, browserName: "webkit", serviceWorkers: "block" }
    },
    {
      name: "pocket-preview",
      testMatch: "pocket-arena-preview.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://127.0.0.1:4174",
        hasTouch: true,
        deviceScaleFactor: 1,
        launchOptions: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
          ? { executablePath: env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
          : undefined
      }
    },
    {
      name: "pocket-preview-webkit",
      testMatch: "pocket-arena-preview.spec.ts",
      use: {
        ...devices["iPhone 15"],
        baseURL: "http://127.0.0.1:4174",
        browserName: "webkit",
        serviceWorkers: "block"
      }
    }
  ],
  webServer: [
    {
      name: "Production build smoke",
      command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --bypass-lock",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: !env.CI,
      timeout: 30_000
    },
    {
      name: "Isolated Pocket Arena developer preview",
      command: "npm run dev -- --host 127.0.0.1 --port 4174 --bypass-lock",
      url: "http://127.0.0.1:4174/pocket-preview.html",
      reuseExistingServer: !env.CI,
      timeout: 30_000
    }
  ]
});
