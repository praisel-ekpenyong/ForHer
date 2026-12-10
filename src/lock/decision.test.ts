import { describe, expect, it } from "vitest";
import { RELOCK_AFTER_MS, decideLock, historySyncAllowed, shouldRelock, type LockInputs } from "./decision.ts";

const ADA = "ada";
const noPin = { pinSet: false, sessionTrusted: false, retryAfterSeconds: 0 };
const trusted = { pinSet: true, sessionTrusted: true, retryAfterSeconds: 0 };
const untrusted = { pinSet: true, sessionTrusted: false, retryAfterSeconds: 0 };

const signedIn: LockInputs = {
  backendConfigured: true,
  userId: ADA,
  dataOwners: [ADA],
  server: noPin,
  unlockedWithPin: false,
};

describe("decideLock: only a fresh server answer opens ForHer for someone signed in", () => {
  it("is open in a build without a server, which has no accounts", () => {
    expect(decideLock({ ...signedIn, backendConfigured: false, userId: undefined, server: undefined })).toEqual({ kind: "open" });
  });

  it("stays locked while it is still finding out who is signed in or whose data is here", () => {
    expect(decideLock({ ...signedIn, userId: undefined })).toEqual({ kind: "checking" });
    expect(decideLock({ ...signedIn, dataOwners: undefined })).toEqual({ kind: "checking" });
  });

  it("stays locked while the server hasn't answered, even for someone with no PIN", () => {
    expect(decideLock({ ...signedIn, server: undefined })).toEqual({ kind: "checking" });
  });

  it("stays locked offline, PIN or not: nothing remembered on the phone opens it", () => {
    expect(decideLock({ ...signedIn, server: "unreachable" })).toEqual({ kind: "offline" });
    expect(decideLock({ ...signedIn, server: "unreachable", unlockedWithPin: true })).toEqual({ kind: "offline" });
  });

  it("opens when the server says she has no PIN", () => {
    expect(decideLock(signedIn)).toEqual({ kind: "open" });
  });

  it("asks for the PIN in a session the server doesn't trust", () => {
    expect(decideLock({ ...signedIn, server: untrusted })).toEqual({ kind: "pin", newSession: true, retryAfterSeconds: 0 });
    // Even if this phone thinks it was unlocked: the server decides.
    expect(decideLock({ ...signedIn, server: untrusted, unlockedWithPin: true }).kind).toBe("pin");
  });

  it("asks for the PIN in a trusted session until she enters it since the app started or locked", () => {
    expect(decideLock({ ...signedIn, server: trusted })).toEqual({ kind: "pin", newSession: false, retryAfterSeconds: 0 });
    expect(decideLock({ ...signedIn, server: trusted, unlockedWithPin: true })).toEqual({ kind: "open" });
  });

  it("passes on how long until another PIN attempt is checked", () => {
    expect(decideLock({ ...signedIn, server: { ...trusted, retryAfterSeconds: 300 } })).toEqual({
      kind: "pin",
      newSession: false,
      retryAfterSeconds: 300,
    });
  });

  it("keeps data an account left on this phone locked when no one is signed in", () => {
    expect(decideLock({ ...signedIn, userId: null, server: undefined })).toEqual({ kind: "signed-out" });
  });

  it("is open when no one is signed in and no account's data is on this phone", () => {
    expect(decideLock({ ...signedIn, userId: null, dataOwners: [], server: undefined })).toEqual({ kind: "open" });
  });

  it("stays locked while another account's data is still on this phone", () => {
    expect(decideLock({ ...signedIn, dataOwners: ["bisi"] })).toEqual({ kind: "checking" });
    expect(decideLock({ ...signedIn, dataOwners: [ADA, "bisi"] })).toEqual({ kind: "checking" });
  });
});

describe("shouldRelock: a minute in the background locks ForHer again", () => {
  const hiddenAt = Date.parse("2026-12-10T12:00:00Z");

  it("does nothing if the app was never in the background", () => {
    expect(shouldRelock(null, hiddenAt)).toBe(false);
  });

  it("doesn't lock just under a minute", () => {
    expect(shouldRelock(hiddenAt, hiddenAt + RELOCK_AFTER_MS - 1_000)).toBe(false);
  });

  it("locks at a minute and after", () => {
    expect(RELOCK_AFTER_MS).toBe(60_000);
    expect(shouldRelock(hiddenAt, hiddenAt + RELOCK_AFTER_MS)).toBe(true);
    expect(shouldRelock(hiddenAt, hiddenAt + RELOCK_AFTER_MS + 1_000)).toBe(true);
  });

  it("locks if the clock went backwards", () => {
    expect(shouldRelock(hiddenAt, hiddenAt - 1)).toBe(true);
  });
});

describe("historySyncAllowed: her history moves only in an unlocked session", () => {
  it("allows it when the server says she has no PIN, or trusts this session", () => {
    expect(historySyncAllowed(noPin)).toBe(true);
    expect(historySyncAllowed(trusted)).toBe(true);
  });

  it("holds it back in an untrusted session, offline, or before the server answers", () => {
    expect(historySyncAllowed(untrusted)).toBe(false);
    expect(historySyncAllowed("unreachable")).toBe(false);
    expect(historySyncAllowed(undefined)).toBe(false);
  });
});
