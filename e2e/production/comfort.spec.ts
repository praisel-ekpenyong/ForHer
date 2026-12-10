import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

// What main deploys: the five signed-off pain-relief cards (#35), the
// signed-off Red Flag list v1 (#8, Dr James Smith, 2026-12-10), and no
// placeholder health content (ADR-0002). There are no test seams in this build.

/**
 * Comfort Mode shows nothing until storage answers or 500 ms pass (it never
 * reads location when there are no hospitals); past 1.5 s the screen is
 * settled, so missing sections are missing, not late.
 */
async function openSettledComfortMode(page: Page): Promise<void> {
  await page.goto("/comfort");
  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await page.waitForTimeout(1_500);
}

const reliefTitles = ["Warmth on your belly", "A comfortable position", "Slow breathing", "Gentle movement", "Warm food and drink"];

test("Comfort Mode offers 112, the signed-off relief cards and Red Flags, nothing unreviewed", async ({ page }) => {
  await openSettledComfortMode(page);

  await expect(page.getByRole("button", { name: "Call 112" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Things that can help" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(5);
  for (const title of reliefTitles) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Breathe with me" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Have some water" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Get medical help if…" })).toBeVisible();
  await expect(page.getByText("You faint or feel like you are about to faint")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hospitals with 24-hour emergency care" })).toHaveCount(0);
  await expect(page.getByText("Placeholder content")).toHaveCount(0);
});

test("her saved clinic is the one place listed to call", async ({ page }) => {
  await page.goto("/comfort/setup");
  await page.getByLabel("Clinic name").fill("Mama's Clinic");
  await page.getByLabel("Phone number").fill("0803 123 4567");
  await page.getByRole("button", { name: "Save clinic" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await openSettledComfortMode(page);

  const places = page.getByRole("region", { name: "Hospitals with 24-hour emergency care" }).getByRole("listitem");
  await expect(places).toHaveCount(1);
  await expect(places.getByRole("button", { name: "Call Mama's Clinic" })).toBeVisible();
  await expect(page.getByText("Not sorted by distance.")).toHaveCount(0);
});

test("setup asks for location so a Support Request can attach it, even with no hospitals to sort (issue #11)", async ({ page }) => {
  await page.goto("/comfort/setup");
  await expect(page.getByRole("heading", { name: "Your clinic" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Allow location" })).toBeVisible();
  await expect(page.getByText("attach your location to a Support Request")).toBeVisible();
});

// The production build the server above serves (playwright.config.ts).
const BUILD = "dist-production-e2e";

test("the production build ships the signed-off cards and no unreviewed content", () => {
  const files = readdirSync(BUILD, { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|html|json|webmanifest)$/.test(file));
  const code = files.map((file) => readFileSync(join(BUILD, file), "utf8")).join("\n");
  expect(files.some((file) => file.endsWith(".js"))).toBe(true);

  // The signed-off pain-relief cards (#35): each title and one step, one
  // path signature from each illustration (#27), plus the sign-off marker.
  for (const signedOff of [
    ...reliefTitles,
    "Hold a hot water bottle or a warm cloth on your lower belly or back.",
    "Lie on your side and pull your knees up towards your chest.",
    "Breathe in slowly through your nose.",
    "If you can, take a slow walk around the room.",
    "Have something warm, like pepper soup, pap or tea.",
    "M22 15c-3-4 3-6 0-10",
    "M10 16v36h48",
    "M6 18q9-7 18 0t18 0",
    "M35 18 30 32",
    "M11 29h42",
    "Dr James Smith",
    "2026-12-10",
    // The signed-off Red Flag list v1 (#8).
    "You faint or feel like you are about to faint",
  ]) {
    expect(code.includes(signedOff), `"${signedOff}" is not in the production build`).toBe(true);
  }

  // One line from each remaining placeholder list, and the placeholder phone
  // numbers: everything unreviewed stays behind the guard, so it isn't in
  // the app's code at all.
  for (const unreviewed of [
    "Breathe with me",
    "Have some water",
    "Placeholder Hospital",
    "+2340000",
  ]) {
    expect(code.includes(unreviewed), `"${unreviewed}" is in the production build`).toBe(false);
  }
});
