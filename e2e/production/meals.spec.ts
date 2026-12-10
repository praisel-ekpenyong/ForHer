import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../fixtures.ts";
import { expectStoredList } from "../support/storage.ts";

// What main deploys (#15): no meal reaches production until a nutritionist
// signs it off (ADR-0002), but she can still list her essentials.

test("before nutritionist sign-off, she is told meal ideas are coming, and can list her essentials", async ({ page }) => {
  await page.goto("/meals");

  await expect(page.getByText("Meal ideas are on their way.")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.getByText("Placeholder content")).toHaveCount(0);

  await page.getByRole("group", { name: "What you use" }).getByLabel("Pads").check();
  await expectStoredList(page, "essentials", ["pads"]);
  await page.reload();
  await expect(page.getByRole("group", { name: "What you use" }).getByLabel("Pads")).toBeChecked();
});

test("the production build contains no unreviewed meals", () => {
  const BUILD = "dist-production-e2e";
  const files = readdirSync(BUILD, { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|html|json|webmanifest)$/.test(file));
  const code = files.map((file) => readFileSync(join(BUILD, file), "utf8")).join("\n");
  expect(code.includes("Meal ideas are on their way."), "the meals screen is in the build").toBe(true);

  for (const unreviewed of ["Pepper soup", "Moi moi", "Efo riro with fish", "Steamed beans: filling without being heavy."]) {
    expect(code.includes(unreviewed), `"${unreviewed}" is in the production build`).toBe(false);
  }
});
