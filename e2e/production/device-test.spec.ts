import { expect, test } from "../fixtures.ts";
import { DEVICE_TEST_COPY } from "../../src/device-test/copy.ts";
import { ON_IT_LINK } from "../../src/device-test/links.ts";
import { productionBundle } from "./bundle.ts";

// The production build must not serve the hidden device-test page (#33), even
// while the PR preview that hosts it is live.
test("production does not serve the hidden device test", async ({ page }) => {
  await page.goto("/device-test");

  await expect(page.getByRole("heading", { name: "Device test" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /SMS to one person/ })).toHaveCount(0);
});

test("no device-test code is in the production build", () => {
  const { files, code } = productionBundle();
  expect(files.some((file) => file.endsWith(".js"))).toBe(true);

  for (const marker of [DEVICE_TEST_COPY.documentTitle, DEVICE_TEST_COPY.pdfSubtitle, ON_IT_LINK]) {
    expect(code.includes(marker), `"${marker}" is in the production build`).toBe(false);
  }
});
