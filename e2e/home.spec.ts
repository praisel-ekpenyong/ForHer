import { expect, test } from "./fixtures.ts";

test("she opens ForHer and sees the home screen", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-03-02T08:00:00Z"));

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "ForHer" })).toBeVisible();
  await expect(page.getByText("Today is Monday, 2 March")).toBeVisible();
});

test("tapping Call 112 opens the phone dialler through Dispatch", async ({ page, seams }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Call 112" }).click();

  expect(await seams.openedLinks()).toEqual(["tel:112"]);
  await expect(page).toHaveURL("/");
});
