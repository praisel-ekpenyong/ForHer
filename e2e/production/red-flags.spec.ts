import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../fixtures.ts";

// Red Flag guidance (issue #8) in what main deploys: version 1 of the Red
// Flag list was signed off by Dr James Smith (Gynaecologist) on
// 2026-12-10, so a production build ships those five texts and guidance
// fires from the shipped content. The hospital list is still placeholder
// content awaiting the real list from him (ADR-0002), so production ships
// no hospital names or numbers at all.

test("logging a Red Flag symptom shows the signed-off guidance in a production build", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();

  const fainting = page.getByRole("group", { name: "Symptoms" }).getByRole("button", { name: "Fainting", exact: true });
  await expect(fainting).toBeVisible();
  await fainting.click();
  await expect(fainting).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByRole("region", { name: "Get medical help now" })).toBeVisible();
  await expect(page.getByText("You faint or feel like you are about to faint")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call 112" })).toBeVisible();
  // No placeholder hospital content, and no placeholder notice: everything
  // shown is signed off.
  await expect(page.getByText("Placeholder Hospital")).toHaveCount(0);
  await expect(page.getByText(/not yet reviewed by a clinician/)).toHaveCount(0);
});

// The production build the server above serves (playwright.config.ts).
const BUILD = "dist-production-e2e";

test("the production build contains the signed-off Red Flag texts and no placeholder hospital content", () => {
  const files = readdirSync(BUILD, { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|html|json|webmanifest)$/.test(file));
  const code = files.map((file) => readFileSync(join(BUILD, file), "utf8")).join("\n");
  expect(files.some((file) => file.endsWith(".js"))).toBe(true);

  for (const signedOff of [
    "You faint or feel like you are about to faint",
    "You soak through a pad every hour for more than two hours",
  ]) {
    expect(code.includes(signedOff), `"${signedOff}" is not in the production build`).toBe(true);
  }
  for (const placeholder of ["Placeholder Hospital", "+2340000"]) {
    expect(code.includes(placeholder), `"${placeholder}" is in the production build`).toBe(false);
  }
});
