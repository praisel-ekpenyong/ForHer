import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The production build the production Playwright server serves (playwright.config.ts).
export const PRODUCTION_BUILD = "dist-production-e2e";

export interface ProductionBundle {
  files: string[];
  code: string;
}

export function productionBundle(): ProductionBundle {
  const files = readdirSync(PRODUCTION_BUILD, { recursive: true, encoding: "utf8" }).filter((file) =>
    /\.(js|html|json|webmanifest)$/.test(file),
  );
  return {
    files,
    code: files.map((file) => readFileSync(join(PRODUCTION_BUILD, file), "utf8")).join("\n"),
  };
}
