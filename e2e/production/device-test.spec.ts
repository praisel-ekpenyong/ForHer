import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../fixtures.ts";

// The production build must not serve the hidden device-test page (#33), even
// while the PR preview that hosts it is live.
const BUILD = "dist-production-e2e";

test("production does not serve the hidden device test", async ({ page }) => {
  await page.goto("/device-test");

  await expect(page.getByRole("heading", { name: "Device test" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /SMS to one person/ })).toHaveCount(0);
});

test("no device-test code is in the production build", () => {
  const files = readdirSync(BUILD, { recursive: true, encoding: "utf8" }).filter((file) =>
    /\.(js|html|json|webmanifest)$/.test(file),
  );
  const code = files.map((file) => readFileSync(join(BUILD, file), "utf8")).join("\n");
  expect(files.some((file) => file.endsWith(".js"))).toBe(true);

  for (const marker of ["ForHer device test", "device-test-token", "Sample Support Request attachment"]) {
    expect(code.includes(marker), `"${marker}" is in the production build`).toBe(false);
  }
});
