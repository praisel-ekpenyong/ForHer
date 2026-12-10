import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

interface Manifest {
  shortcuts?: { name: string; url: string }[];
}

test("long-pressing the icon offers Comfort Mode, which opens straight to help", async ({ page, request }) => {
  await page.goto("/");
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = (await (await request.get(manifestHref ?? "")).json()) as Manifest;
  const shortcut = manifest.shortcuts?.find((s) => s.name === "Comfort Mode");
  expect(shortcut, "Comfort Mode shortcut").toBeDefined();

  await page.goto(shortcut?.url ?? "");

  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Warmth on your belly" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Breathe with me" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Have some water" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Get medical help if…" })).toBeVisible();
  await expect(page.getByText("You faint or feel like you are about to faint")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call 112" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Hospitals with 24-hour emergency care" })).toBeVisible();
});

test("each relief card shows a drawn illustration instead of an emoji", async ({ page }) => {
  await page.goto("/comfort");
  const cards = page.getByRole("article");
  await expect(page.getByRole("heading", { name: "Warmth on your belly" })).toBeVisible();
  await expect(cards).toHaveCount(5);

  // Exactly one decorative illustration per card: hidden from assistive tech
  // (the card title carries the meaning), and different for each card.
  const artwork: string[] = [];
  for (const card of await cards.all()) {
    const illustration = card.locator('[aria-hidden="true"]');
    await expect(illustration).toHaveCount(1);
    await expect(illustration.first()).toBeVisible();
    artwork.push(await illustration.first().innerHTML());
  }
  expect(new Set(artwork).size).toBe(5);

  const cardText = (await cards.allTextContents()).join("\n");
  expect(cardText).not.toMatch(/\p{Extended_Pictographic}/u);
});

test("Comfort Mode asks her nothing: no questions, forms or dialogs", async ({ page }) => {
  await page.goto("/comfort");
  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("form, input, select, textarea")).toHaveCount(0);
});

test("she reaches Comfort Mode in one tap from the home screen", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "Comfort Mode", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
});

test("112 and hospital calls leave through Dispatch as tel: links", async ({ page, seams }) => {
  await page.goto("/comfort");

  await page.getByRole("button", { name: "Call 112" }).click();
  await page.getByRole("button", { name: "Call Placeholder Hospital Garki" }).click();

  expect(await seams.openedLinks()).toEqual(["tel:112", "tel:+2340000000001"]);
});

test("a technique she marks helpful comes first the next time she opens Comfort Mode", async ({ page }) => {
  const cardTitles = page.getByRole("article").getByRole("heading");
  await page.goto("/comfort");
  await expect(cardTitles.first()).toHaveText("Warmth on your belly");

  const movement = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Gentle movement" }) });
  await movement.getByRole("button", { name: "This helps me" }).click();

  await expect(movement.getByRole("button", { name: "This helps me" })).toHaveAttribute("aria-pressed", "true");
  await expect(cardTitles.first()).toHaveText("Warmth on your belly");

  await page.reload();

  await expect(cardTitles.first()).toHaveText("Gentle movement");
});

/** Counts every time the page reads the phone's location, which can show a permission prompt. */
async function countLocationRequests(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { locationRequests: number };
    w.locationRequests = 0;
    const geolocation = Geolocation.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const method of ["getCurrentPosition", "watchPosition"]) {
      const original = geolocation[method];
      if (!original) continue;
      Object.defineProperty(geolocation, method, {
        value: function (this: Geolocation, ...args: unknown[]) {
          w.locationRequests += 1;
          return original.apply(this, args);
        },
      });
    }
  });
  return () => page.evaluate(() => (window as unknown as { locationRequests: number }).locationRequests);
}

const hospitalNames = (page: Page) =>
  page.getByRole("region", { name: "Hospitals with 24-hour emergency care" }).getByRole("listitem");

test("Comfort Mode never asks for her location; only setup does", async ({ page }) => {
  const locationRequests = await countLocationRequests(page);
  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "This helps me" }).first()).toBeVisible();

  expect(await locationRequests()).toBe(0);

  await page.goto("/");
  await page.getByRole("link", { name: "Set up Comfort Mode" }).click();
  await page.getByRole("button", { name: "Allow location" }).click();

  expect(await locationRequests()).toBe(1);
});

test("once she allowed location in setup, the nearest hospitals come first", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 9.155, longitude: 7.325 }); // Kubwa
  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location allowed")).toBeVisible();

  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Kubwa");

  await context.setGeolocation({ latitude: 9.043, longitude: 7.53 }); // Asokoro
  await page.reload();
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Asokoro");
});

/** Allows location in setup, at Kubwa, as she would when calm. */
async function allowLocationAtKubwa(page: Page, context: BrowserContext): Promise<() => Promise<number>> {
  const locationRequests = await countLocationRequests(page);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 9.155, longitude: 7.325 }); // Kubwa
  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location allowed")).toBeVisible();
  return locationRequests;
}

test("when the browser forgets she allowed location, Comfort Mode still sorts by the place from setup, without asking again", async ({ page, context }) => {
  // On iPhone Safari the grant can lapse back to "prompt" between visits.
  // Reading the position then would prompt her mid-crisis, so Comfort Mode
  // must sort by the position she allowed in setup — and not read at all.
  const locationRequests = await allowLocationAtKubwa(page, context);

  await context.clearPermissions();
  await context.setGeolocation({ latitude: 9.043, longitude: 7.53 }); // Asokoro, if it were asked now

  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Kubwa");
  await expect(page.getByText("Not sorted by distance.")).toHaveCount(0);
  expect(await locationRequests()).toBe(0);
});

test("on a browser with no Permissions API, Comfort Mode still sorts by the place from setup, without asking again", async ({ page, context }) => {
  // Safari before 16 has no navigator.permissions to ask, so Comfort Mode
  // cannot tell whether she allowed location; the remembered place is used
  // and the position is never read.
  const locationRequests = await allowLocationAtKubwa(page, context);

  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, "permissions", { value: undefined, configurable: true });
  });
  await context.setGeolocation({ latitude: 9.043, longitude: 7.53 }); // Asokoro, if it were asked now

  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Kubwa");
  await expect(page.getByText("Not sorted by distance.")).toHaveCount(0);
  expect(await locationRequests()).toBe(0);
});

test("when she refuses location in setup, the remembered place is forgotten", async ({ page, context }) => {
  const locationRequests = await allowLocationAtKubwa(page, context);

  await context.clearPermissions();
  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location is off. Comfort Mode will still list every hospital.")).toBeVisible();

  await page.goto("/comfort");
  await expect(page.getByText("Not sorted by distance.")).toBeVisible();
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Garki");
  expect(await locationRequests()).toBe(0);
});

test("a late location answer never reorders the hospitals she is looking at", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await page.addInitScript(() => {
    // Her phone takes 2.5 s to answer, past Comfort Mode's patience.
    const w = window as unknown as { locationAnswered: boolean };
    w.locationAnswered = false;
    Object.defineProperty(Geolocation.prototype, "getCurrentPosition", {
      value: (success: PositionCallback) => {
        setTimeout(() => {
          success({ coords: { latitude: 9.043, longitude: 7.53 } } as GeolocationPosition); // Asokoro
          // Flag it only once any re-render the answer caused has had time to land.
          setTimeout(() => { w.locationAnswered = true; }, 200);
        }, 2_500);
      },
    });
  });
  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toContainText("Placeholder Hospital Garki");
  const shown = await hospitalNames(page).allTextContents();

  await page.waitForFunction(() => (window as unknown as { locationAnswered: boolean }).locationAnswered);

  expect(await hospitalNames(page).allTextContents()).toEqual(shown);
});

test("her saved clinic is shown first, ready to call", async ({ page, seams }) => {
  await page.goto("/comfort/setup");
  await page.getByLabel("Clinic name").fill("Mama's Clinic");
  await page.getByLabel("Phone number").fill("0803 123 4567");
  await page.getByRole("button", { name: "Save clinic" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/comfort");
  await expect(hospitalNames(page).first()).toContainText("Your clinic");
  await hospitalNames(page).first().getByRole("button", { name: "Call Mama's Clinic" }).click();

  expect(await seams.openedLinks()).toEqual(["tel:08031234567"]);
});
