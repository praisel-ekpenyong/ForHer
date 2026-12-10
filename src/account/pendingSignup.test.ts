import { describe, expect, it } from "vitest";
import { keepPendingSignup, takePendingSignup } from "./pendingSignup.ts";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => { items.clear(); },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => { items.delete(key); },
    setItem: (key, value) => { items.set(key, value); },
  };
}

describe("a sign-up waiting for Google", () => {
  it("gives back her answers once, after she returns", () => {
    const storage = memoryStorage();
    keepPendingSignup(storage, { dateOfBirth: "1998-04-20", displayName: "Ada" });

    expect(takePendingSignup(storage)).toEqual({ dateOfBirth: "1998-04-20", displayName: "Ada" });
    expect(takePendingSignup(storage)).toBeNull();
  });

  it("is nothing when she didn't start a sign-up on this tab", () => {
    expect(takePendingSignup(memoryStorage())).toBeNull();
  });

  it("is nothing, and is removed, when what was kept is damaged", () => {
    const storage = memoryStorage();
    /** Replaces whatever was just kept with `damaged`. */
    const damage = (damaged: string) => {
      keepPendingSignup(storage, { dateOfBirth: "1998-04-20", displayName: "Ada" });
      storage.setItem(storage.key(0) ?? "", damaged);
    };

    damage("{not json");
    expect(takePendingSignup(storage)).toBeNull();
    expect(storage.length).toBe(0);

    damage(JSON.stringify({ dateOfBirth: "20-04-1998", displayName: "Ada" }));
    expect(takePendingSignup(storage)).toBeNull();
  });
});
