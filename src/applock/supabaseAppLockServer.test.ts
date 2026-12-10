import { describe, expect, it } from "vitest";
import { getOrCreateDeviceId } from "./device.ts";
import { createAppLockServer, type RpcFn } from "./supabaseAppLockServer.ts";

function serverReplying(reply: { data?: unknown; error?: { hint?: string | null; message: string } | null }): RpcFn {
  return () => Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null });
}

describe("device id", () => {
  it("is made once and kept on this phone, so this phone is not a new device next time", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };

    const first = getOrCreateDeviceId(storage, () => "device-a");
    const second = getOrCreateDeviceId(storage, () => "device-b");

    expect(first).toBe("device-a");
    expect(second).toBe("device-a");
  });

  it("replaces an empty stored id instead of trusting it", () => {
    const store = new Map([["forher.deviceId", ""]]);
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };

    expect(getOrCreateDeviceId(storage, () => "device-a")).toBe("device-a");
  });
});

describe("Supabase App Lock server mapping", () => {
  it("reads the status answer the server gives", async () => {
    const server = createAppLockServer(serverReplying({
      data: { has_pin: true, device_known: false, unlocked: false, locked: false, attempts_remaining: 3, locked_until: null },
    }));

    await expect(server.status("device-1")).resolves.toEqual({
      hasPin: true, deviceKnown: false, unlocked: false, locked: false, attemptsRemaining: 3, lockedUntil: null,
    });
  });

  it("turns a wrong PIN answer into the tries she has left", async () => {
    const server = createAppLockServer(serverReplying({
      data: { ok: false, has_pin: true, locked: false, attempts_remaining: 2, locked_until: null },
    }));

    await expect(server.verify("device-1", "9999")).resolves.toEqual({
      ok: false, failure: "wrong-pin", attemptsRemaining: 2, lockedUntil: null,
    });
  });

  it("turns a lockout answer into a lockout, with when it ends", async () => {
    const server = createAppLockServer(serverReplying({
      data: { ok: false, has_pin: true, locked: true, attempts_remaining: 0, locked_until: "2026-12-10T12:15:00.000Z" },
    }));

    await expect(server.verify("device-1", "9999")).resolves.toMatchObject({
      ok: false, failure: "locked", attemptsRemaining: 0, lockedUntil: "2026-12-10T12:15:00.000Z",
    });
  });

  it("says no-pin when no PIN is set, rather than wrong-pin", async () => {
    const server = createAppLockServer(serverReplying({
      data: { ok: false, has_pin: false, locked: false, attempts_remaining: 5, locked_until: null },
    }));

    await expect(server.verify("device-1", "9999")).resolves.toMatchObject({ ok: false, failure: "no-pin" });
  });

  it.each([
    ["invalid_pin", "invalid-pin"],
    ["pin_already_set", "pin-already-set"],
    ["no_pin_set", "no-pin"],
    ["wrong_pin", "wrong-pin"],
    ["pin_locked", "locked"],
  ] as const)("maps the server hint %s to %s", async (hint, failure) => {
    const server = createAppLockServer(serverReplying({ error: { hint, message: "PIN problem" } }));

    await expect(server.setPin("device-1", "1234")).resolves.toMatchObject({ ok: false, failure });
  });

  it("calls a dropped connection offline, not wrong-pin", async () => {
    const server = createAppLockServer(() => Promise.reject(new Error("Failed to fetch")));

    await expect(server.verify("device-1", "1234")).resolves.toMatchObject({ ok: false, failure: "offline" });
  });
});
