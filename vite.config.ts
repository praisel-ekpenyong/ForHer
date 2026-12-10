import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// ForHer's paper ground (src/index.css).
const CANVAS = "#f7f3ee";

export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      pwaAssets: { config: true },
      manifest: {
        id: "/",
        name: "ForHer",
        short_name: "ForHer",
        description: "Your care, ready for when you need it.",
        lang: "en",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: CANVAS,
        theme_color: CANVAS,
        // Long-pressing the home-screen icon offers Comfort Mode (route in src/app/router.tsx).
        shortcuts: [
          {
            name: "Comfort Mode",
            short_name: "Comfort",
            url: "/comfort",
            icons: [{ src: "pwa-192x192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
      },
      injectManifest: {
        // woff2: the self-hosted faces, so text looks the same offline.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
      },
    }),
  ],
});
