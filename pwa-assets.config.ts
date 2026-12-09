import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Generates the install icons (192, 512, maskable, Apple touch) from one SVG at build time.
export default defineConfig({
  headLinkOptions: { preset: "2023" },
  preset: minimal2023Preset,
  images: ["public/icon.svg"],
});
