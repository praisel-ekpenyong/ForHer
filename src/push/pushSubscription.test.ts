import { describe, expect, it } from "vitest";
import {
  disablePeriodPrep,
  enablePeriodPrep,
  urlBase64ToUint8Array,
  type PeriodPrepStore,
  type PushRegistrar,
} from "./pushSubscription.ts";

// Enabling Period Prep (issue #16): ask permission, subscribe this browser,
// store the subscription (RLS-protected server-side), then turn Period Prep
// on. Turning it off flips the setting first, so the daily job stops even
// if tidying this phone's subscription fails. Both boundaries are injected,
// so these tests use fakes that record the order of calls.

const phoneSubscription = {
  endpoint: "https://push.example/phone-one",
  keys: { p256dh: "p256dh-key", auth: "auth-key" },
};

interface FakeCalls {
  log: string[];
}

function fakeRegistrar(calls: FakeCalls, granted = true): PushRegistrar {
  return {
    requestPermission: () => { calls.log.push("permission"); return Promise.resolve(granted); },
    subscribe: () => { calls.log.push("subscribe"); return Promise.resolve(phoneSubscription); },
    unsubscribe: () => { calls.log.push("unsubscribe"); return Promise.resolve(); },
    currentEndpoint: () => { calls.log.push("current"); return Promise.resolve(phoneSubscription.endpoint); },
  };
}

function fakeStore(calls: FakeCalls, failAt?: "save" | "setOn" | "setOff"): PeriodPrepStore {
  return {
    saveSubscription: () => { calls.log.push("save"); return Promise.resolve(failAt !== "save"); },
    deleteSubscription: () => { calls.log.push("delete"); return Promise.resolve(true); },
    setPeriodPrepOn: (on) => {
      calls.log.push(on ? "on" : "off");
      return Promise.resolve(on ? failAt !== "setOn" : failAt !== "setOff");
    },
  };
}

describe("enable and disable Period Prep (issue #16)", () => {
  it("turning it on asks permission, subscribes, stores the subscription, then turns it on", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await enablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls),
      vapidPublicKey: "vapid-public-key",
    });

    expect(outcome).toEqual({ ok: true });
    expect(calls.log).toEqual(["permission", "subscribe", "save", "on"]);
  });

  it("turning it on needs a VAPID public key configured, and asks nothing without one", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await enablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls),
      vapidPublicKey: undefined,
    });

    expect(outcome).toEqual({ ok: false, failure: "unsupported" });
    expect(calls.log).toEqual([]);
  });

  it("refused notification permission turns nothing on and stores nothing", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await enablePeriodPrep({
      registrar: fakeRegistrar(calls, false),
      store: fakeStore(calls),
      vapidPublicKey: "vapid-public-key",
    });

    expect(outcome).toEqual({ ok: false, failure: "permission-denied" });
    expect(calls.log).toEqual(["permission"]);
  });

  it("a subscription that cannot be stored is unsubscribed again, and Period Prep stays off", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await enablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls, "save"),
      vapidPublicKey: "vapid-public-key",
    });

    expect(outcome.ok).toBe(false);
    expect(calls.log).toEqual(["permission", "subscribe", "save", "unsubscribe"]);
  });

  it("a setting that cannot be saved removes the stored subscription again", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await enablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls, "setOn"),
      vapidPublicKey: "vapid-public-key",
    });

    expect(outcome.ok).toBe(false);
    expect(calls.log).toEqual(["permission", "subscribe", "save", "on", "delete", "unsubscribe"]);
  });

  it("turning it off turns the setting off first, then removes this phone's subscription", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await disablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls),
    });

    expect(outcome).toEqual({ ok: true });
    expect(calls.log).toEqual(["off", "current", "delete", "unsubscribe"]);
  });

  it("turning it off keeps everything in place when the setting cannot be saved", async () => {
    const calls: FakeCalls = { log: [] };

    const outcome = await disablePeriodPrep({
      registrar: fakeRegistrar(calls),
      store: fakeStore(calls, "setOff"),
    });

    expect(outcome.ok).toBe(false);
    expect(calls.log).toEqual(["off"]);
  });

  it("converts a base64url VAPID key to the bytes subscribe() expects", () => {
    expect([...urlBase64ToUint8Array("AQID")]).toEqual([1, 2, 3]);
    expect([...urlBase64ToUint8Array("-_8")]).toEqual([251, 255]);
  });
});
