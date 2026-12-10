import { describe, expect, it } from "vitest";
import { createControllableClock } from "../clock/clock.ts";
import {
  RELOCK_TIMEOUT_MS,
  createAppLockManager,
  type AppLockServer,
  type AppLockOutcome,
} from "./appLock.ts";

/** Stands in for the server RPCs: the manager must trust its answers, not guess. */
function fakeServer(initial: { pin: string | null }) {
  let pin: string | null = initial.pin;
  let attemptsRemaining = 5;
  let lockedUntil: string | null = null;
  const calls: string[] = [];

  const check = (candidate: string): AppLockOutcome => {
    if (lockedUntil !== null) return { ok: false, failure: "locked", attemptsRemaining: 0, lockedUntil };
    if (candidate !== pin) {
      attemptsRemaining -= 1;
      if (attemptsRemaining <= 0) {
        lockedUntil = "2026-12-10T12:15:00.000Z";
        return { ok: false, failure: "locked", attemptsRemaining: 0, lockedUntil };
      }
      return { ok: false, failure: "wrong-pin", attemptsRemaining };
    }
    attemptsRemaining = 5;
    return { ok: true };
  };

  const server: AppLockServer = {
    status: () => {
      calls.push("status");
      return Promise.resolve({
        hasPin: pin !== null,
        deviceKnown: false,
        unlocked: false,
        locked: lockedUntil !== null,
        lockedUntil,
        attemptsRemaining,
      });
    },
    verify: (_deviceId, candidate) => {
      calls.push("verify");
      return Promise.resolve(check(candidate));
    },
    setPin: (_deviceId, candidate) => {
      calls.push("setPin");
      if (pin !== null) return Promise.resolve({ ok: false, failure: "pin-already-set" } as const);
      pin = candidate;
      return Promise.resolve({ ok: true } as const);
    },
    changePin: (_deviceId, current, next) => {
      calls.push("changePin");
      const checked = check(current);
      if (!checked.ok) return Promise.resolve(checked);
      pin = next;
      return Promise.resolve({ ok: true } as const);
    },
    removePin: (_deviceId, current) => {
      calls.push("removePin");
      const checked = check(current);
      if (!checked.ok) return Promise.resolve(checked);
      pin = null;
      return Promise.resolve({ ok: true } as const);
    },
  };

  return { server, calls, storedPin: () => pin };
}

const start = new Date("2026-12-10T12:00:00.000Z");

function managerWith(pin: string | null) {
  const clock = createControllableClock(start);
  const fake = fakeServer({ pin });
  const manager = createAppLockManager({ clock, server: fake.server, deviceId: "device-1" });
  return { clock, fake, manager };
}

describe("App Lock manager", () => {
  it("leaves every route open when no PIN is set", async () => {
    const { manager } = managerWith(null);
    await manager.refresh();

    expect(manager.getState().hasPin).toBe(false);
    expect(manager.needsPin("/")).toBe(false);
    expect(manager.needsPin("/account")).toBe(false);
  });

  it("locks protected routes when a PIN is set, but never Comfort Mode or onboarding", async () => {
    const { manager } = managerWith("1234");
    await manager.refresh();

    expect(manager.needsPin("/")).toBe(true);
    expect(manager.needsPin("/comfort")).toBe(false);
    expect(manager.needsPin("/signup")).toBe(false);
  });

  it("unlocks with the correct PIN and stays locked on a wrong one, counting attempts down", async () => {
    const { manager } = managerWith("1234");
    await manager.refresh();

    const wrong = await manager.unlock("9999");
    expect(wrong).toMatchObject({ ok: false, failure: "wrong-pin", attemptsRemaining: 4 });
    expect(manager.needsPin("/")).toBe(true);

    expect(await manager.unlock("1234")).toEqual({ ok: true });
    expect(manager.needsPin("/")).toBe(false);
    expect(manager.getState().attemptsRemaining).toBe(5);
  });

  it("surfaces the server's lockout and refuses even the correct PIN while locked out", async () => {
    const { manager } = managerWith("1234");
    await manager.refresh();
    for (let i = 0; i < 4; i++) await manager.unlock("9999");

    const fifth = await manager.unlock("9999");
    expect(fifth).toMatchObject({ ok: false, failure: "locked", attemptsRemaining: 0 });
    expect(manager.getState().lockedUntil).toBe("2026-12-10T12:15:00.000Z");

    expect(await manager.unlock("1234")).toMatchObject({ ok: false, failure: "locked" });
    expect(manager.needsPin("/")).toBe(true);
  });

  it("does not ask the server about a PIN that cannot be a PIN", async () => {
    const { manager, fake } = managerWith("1234");
    await manager.refresh();
    fake.calls.length = 0;

    expect(await manager.unlock("12")).toMatchObject({ ok: false, failure: "invalid-pin" });
    expect(fake.calls).toEqual([]);
  });

  it("re-locks after a short time in the background, by the controllable clock", async () => {
    const { manager, clock } = managerWith("1234");
    await manager.refresh();
    await manager.unlock("1234");

    manager.backgrounded();
    clock.advanceBy({ minutes: 1 });
    manager.foregrounded();
    expect(manager.needsPin("/")).toBe(false);

    manager.backgrounded();
    clock.advanceBy({ minutes: RELOCK_TIMEOUT_MS / 60_000 });
    manager.foregrounded();
    expect(manager.needsPin("/")).toBe(true);
  });

  it("sets a PIN and is immediately usable on that session, then changes and removes it", async () => {
    const { manager, fake } = managerWith(null);
    await manager.refresh();

    expect(await manager.setPin("2468")).toEqual({ ok: true });
    expect(manager.getState().hasPin).toBe(true);
    expect(manager.needsPin("/")).toBe(false);
    expect(fake.storedPin()).toBe("2468");

    expect(await manager.changePin("0000", "1357")).toMatchObject({ ok: false, failure: "wrong-pin" });
    expect(fake.storedPin()).toBe("2468");
    expect(await manager.changePin("2468", "1357")).toEqual({ ok: true });
    expect(fake.storedPin()).toBe("1357");

    expect(await manager.removePin("1357")).toEqual({ ok: true });
    expect(manager.getState().hasPin).toBe(false);
    expect(manager.needsPin("/")).toBe(false);
  });

  it("forgets the unlock when she signs out", async () => {
    const { manager } = managerWith("1234");
    await manager.refresh();
    await manager.unlock("1234");
    expect(manager.needsPin("/")).toBe(false);

    manager.signedOut();
    expect(manager.needsPin("/")).toBe(false);
    await manager.refresh();
    expect(manager.needsPin("/")).toBe(true);
  });
});
