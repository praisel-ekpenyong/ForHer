import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const CI = Boolean(process.env["CI"]);

// Drives the built PWA (the e2e build, with test seams) in a mobile Chrome
// viewport against the local Supabase stack.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "en-NG",
    timezoneId: "Africa/Lagos",
    serviceWorkers: "allow",
    trace: "on-first-retry",
  },
  projects: [{ name: "android-chrome", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: `pnpm build:e2e && pnpm exec vite preview --mode e2e --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
