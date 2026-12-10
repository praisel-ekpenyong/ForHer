import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../fixtures.ts";

// Red Flag guidance (issue #8) in what main deploys: the Red Flag list and
// the hospital list are placeholder content awaiting clinician sign-off
// (ADR-0002), so a production build ships neither — guidance cannot fire
// from hard-coded UI logic, because there is none. When a clinician signs
// the lists off, this spec is updated with that sign-off.

test("logging a Red Flag symptom shows no guidance in a production build", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();

  const fainting = page.getByRole("group", { name: "Symptoms" }).getByRole("button", { name: "Fainting", exact: true });
  await expect(fainting).toBeVisible();
  await fainting.click();
  await expect(fainting).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByRole("region", { name: "Get medical help now" })).toHaveCount(0);
  await expect(page.getByText("You faint or feel like you are about to faint")).toHaveCount(0);
  await expect(page.getByText("Placeholder Hospital")).toHaveCount(0);
});

// The production build the server above serves (playwright.config.ts).
const BUILD = "dist-production-e2e";

test("the production build contains no unreviewed Red Flag or hospital content", () => {
  const files = readdirSync(BUILD, { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|html|json|webmanifest)$/.test(file));
  const code = files.map((file) => readFileSync(join(BUILD, file), "utf8")).join("\n");
  expect(files.some((file) => file.endsWith(".js"))).toBe(true);

  for (const unreviewed of [
    "You faint or feel like you are about to faint",
    "You soak through a pad every hour for more than two hours",
    "Placeholder Hospital",
    "+2340000",
  ]) {
    expect(code.includes(unreviewed), `"${unreviewed}" is in the production build`).toBe(false);
  }
});
