import { expect, test } from "./fixtures.ts";

test("after her first visit, FORHER opens with no connection", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => { navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }); },
      );
    }
  });

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole("heading", { name: "FORHER" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Call 112" })).toBeVisible();
});
