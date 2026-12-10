// @ts-check
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// Dispatch is the only place that opens outbound links (spec, module 4).
const outboundLinks = [
  { object: "window", property: "open", message: "Open links through Dispatch (useDispatch)." },
  { object: "location", property: "assign", message: "Open links through Dispatch (useDispatch)." },
  { object: "location", property: "replace", message: "Open links through Dispatch (useDispatch)." },
  { object: "location", property: "href", message: "Open links through Dispatch (useDispatch)." },
];

// Reading location can show a permission prompt, which must never come up in
// Comfort Mode (spec, story 69). Only src/location/location.ts reads it.
const geolocation = {
  object: "navigator",
  property: "geolocation",
  message: "Read location through src/location/location.ts.",
};

export default defineConfig([
  globalIgnores(["dist", "dist-e2e", "test-results", "playwright-report", "supabase", "eslint.config.js"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
    ],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: globals.browser,
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/dispatch/dispatch.ts"],
    rules: {
      "no-restricted-properties": ["error", ...outboundLinks, geolocation],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='href'] Literal[value=/^(sms|tel):|wa\\.me|maps/]",
          message: "Open outbound links through Dispatch (useDispatch), not an <a href>.",
        },
      ],
    },
  },
  {
    files: ["src/dispatch/dispatch.ts"],
    rules: { "no-restricted-properties": ["error", geolocation] },
  },
  {
    files: ["src/location/location.ts"],
    rules: { "no-restricted-properties": ["error", ...outboundLinks] },
  },
  {
    files: ["*.config.ts", "scripts/**/*.ts", "e2e/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
]);
