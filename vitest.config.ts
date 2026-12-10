import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
    // Unit tests see the placeholder content, as dev and e2e builds do.
    env: { VITE_ALLOW_PLACEHOLDERS: "true" },
  },
});
