import { expect, test } from "./fixtures.ts";

test("ForHer is installable: a valid manifest, its icons and a service worker", async ({
  page,
  request,
}) => {
  await page.goto("/");

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifestHref).toBeTruthy();
  const manifestResponse = await request.get(manifestHref ?? "");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = (await manifestResponse.json()) as {
    name: string;
    start_url: string;
    display: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({ name: "ForHer", start_url: "/", display: "standalone" });

  // Android Chrome needs a 192px and a 512px PNG to offer installation.
  for (const size of ["192x192", "512x512"]) {
    const icon = manifest.icons.find((i) => i.sizes === size && i.purpose !== "maskable");
    expect(icon, `${size} icon`).toMatchObject({ type: "image/png" });
    const iconResponse = await request.get(`/${icon?.src ?? ""}`);
    expect(iconResponse.headers()["content-type"]).toBe("image/png");
  }

  const swScope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(swScope).pathname).toBe("/");
});
