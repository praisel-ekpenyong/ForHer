import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
// A production build: what main deploys, with no test seams and no placeholders.
const PRODUCTION_PORT = 4174;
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
  projects: [
    { name: "android-chrome", testIgnore: /production\//, use: { ...devices["Pixel 7"] } },
    {
      name: "production",
      testMatch: /production\/.*\.spec\.ts/,
      use: { ...devices["Pixel 7"], baseURL: `http://localhost:${PRODUCTION_PORT}` },
    },
  ],
  webServer: [
    {
      command: `pnpm build:e2e && pnpm exec vite preview --mode e2e --outDir dist-e2e --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      command: `pnpm exec vite build --outDir dist-production-e2e && pnpm exec vite preview --outDir dist-production-e2e --port ${PRODUCTION_PORT} --strictPort`,
      url: `http://localhost:${PRODUCTION_PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
