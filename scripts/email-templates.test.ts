import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findIndiscreetWords } from "../src/privacy/discreet.ts";

// The sign-in emails her inbox shows (issue #3; spec, story 3).
const config = readFileSync("supabase/config.jsonc", "utf8")
  .split("\n")
  .filter((line) => !line.trim().startsWith("//"))
  .join("\n");

const subjects = [...config.matchAll(/"subject":\s*"([^"]*)"/g)].map((match) => match[1] ?? "");
const templatePaths = [...new Set([...config.matchAll(/"content_path":\s*"\.\/([^"]*)"/g)].map((match) => match[1] ?? ""))];

describe("sign-in emails are discreet", () => {
  it("sets the subject and body of both one-time code emails", () => {
    for (const kind of ["confirmation", "magic_link"]) {
      expect(config, `"${kind}" template`).toMatch(new RegExp(`"${kind}":\\s*\\{[^}]*"content_path"`));
    }
    expect(templatePaths.length).toBeGreaterThan(0);
    for (const path of templatePaths) expect(existsSync(path), path).toBe(true);
  });

  it("carries the one-time code, not a link", () => {
    for (const path of templatePaths) {
      const body = readFileSync(path, "utf8");
      expect(body, path).toContain("{{ .Token }}");
      expect(body, path).not.toContain("ConfirmationURL");
    }
  });

  it("never mentions periods in a subject or body", () => {
    expect(subjects.flatMap(findIndiscreetWords)).toEqual([]);
    for (const path of templatePaths) {
      const visibleText = readFileSync(path, "utf8").replace(/<!--[\s\S]*?-->/g, "");
      expect(findIndiscreetWords(visibleText), path).toEqual([]);
    }
  });
});
