import { describe, expect, it } from "vitest";
import { combineSyncOutcomes } from "./background.ts";

/**
 * How the domains' outcomes aggregate (issue #61): signed-out from any
 * domain wins over failed/ok, failed wins over ok — the last domain must
 * never mask an earlier signed-out.
 */
describe("combineSyncOutcomes", () => {
  it("is synced only when every domain synced", () => {
    expect(combineSyncOutcomes(["synced", "synced"])).toBe("synced");
    expect(combineSyncOutcomes([])).toBe("synced");
  });

  it("failed wins over synced, wherever it happens", () => {
    expect(combineSyncOutcomes(["failed", "synced"])).toBe("failed");
    expect(combineSyncOutcomes(["synced", "failed"])).toBe("failed");
  });

  it("signed-out wins over failed and synced, wherever it happens", () => {
    expect(combineSyncOutcomes(["signed-out", "failed", "synced"])).toBe("signed-out");
    expect(combineSyncOutcomes(["failed", "synced", "signed-out"])).toBe("signed-out");
    expect(combineSyncOutcomes(["synced", "synced", "signed-out"])).toBe("signed-out");
  });
});
