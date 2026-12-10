import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import { en } from "../i18n/en.ts";
import {
  QUICK_WIPE_STORAGE_KEY,
  clearAllStorageExcept,
  ensureDeletionCredential,
  forgetDeletionCredential,
  isWipeInProgress,
  loadQuickWipeRecord,
  prepareSyncForQuickWipe,
  quickWipeNow,
  redeemPendingWipe,
  type QuickWipeDeps,
  type QuickWipeServer,
} from "./quickWipe.ts";

/**
 * Quick Wipe (issue #18): the phone is wiped at once, even offline, and only
 * the small record that finishes the server deletion survives the wipe.
 * The fake server stands in for supabase/migrations/20261216000000_quick_wipe.sql:
 * deletion tokens are registered while signed in, redeemed later by token,
 * and `delete_my_account` deletes only the signed-in account.
 */

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
    map,
  };
  return storage as typeof storage & Storage;
}

function fakeServer() {
  const accounts = new Map([
    ["ada", { deleted: false }],
    ["bola", { deleted: false }],
  ]);
  const tokens = new Map<string, string>();
  let session: { userId: string; refreshToken: string } | null = { userId: "ada", refreshToken: "refresh-ada" };
  let online = true;
  let signOutLocalCalls = 0;
  let pushUnsubscribed = false;

  const dropTokensFor = (userId: string) => {
    for (const [token, owner] of tokens) if (owner === userId) tokens.delete(token);
  };

  const server: QuickWipeServer = {
    currentSession: () => Promise.resolve(session),
    deleteMyAccount: () => {
      if (!online || !session) return Promise.resolve(false);
      const account = accounts.get(session.userId);
      if (!account || account.deleted) return Promise.resolve(false);
      account.deleted = true;
      dropTokensFor(session.userId);
      return Promise.resolve(true);
    },
    registerDeletionToken: (token) => {
      if (!online || !session) return Promise.resolve(false);
      tokens.set(token, session.userId);
      return Promise.resolve(true);
    },
    revokeDeletionToken: (token) => {
      if (!online) return Promise.resolve(false);
      const owner = tokens.get(token);
      if (!owner) return Promise.resolve(false);
      tokens.delete(token);
      return Promise.resolve(true);
    },
    redeemDeletionToken: (token) => {
      if (!online) return Promise.resolve(false);
      const owner = tokens.get(token);
      if (!owner) return Promise.resolve(false);
      const account = accounts.get(owner);
      if (!account) return Promise.resolve(false);
      account.deleted = true;
      dropTokensFor(owner);
      return Promise.resolve(true);
    },
    refreshSession: (refreshToken) => {
      if (!online) return Promise.resolve(null);
      // Like Supabase, a successful refresh makes her the signed-in user.
      if (refreshToken === "refresh-ada") {
        session = { userId: "ada", refreshToken: "refresh-ada-2" };
        return Promise.resolve({ userId: "ada", refreshToken: "refresh-ada-2" });
      }
      if (refreshToken === "refresh-bola") {
        session = { userId: "bola", refreshToken: "refresh-bola-2" };
        return Promise.resolve({ userId: "bola", refreshToken: "refresh-bola-2" });
      }
      return Promise.resolve(null);
    },
  };

  return {
    server,
    tokens,
    get online() {
      return online;
    },
    get session() {
      return session;
    },
    get signOutLocalCalls() {
      return signOutLocalCalls;
    },
    get pushUnsubscribed() {
      return pushUnsubscribed;
    },
    goOffline: () => {
      online = false;
    },
    goOnline: () => {
      online = true;
    },
    signInAs: (userId: string | null) => {
      session = userId === null ? null : { userId, refreshToken: `refresh-${userId}` };
    },
    isDeleted: (userId: string) => accounts.get(userId)?.deleted ?? false,
    noteSignOutLocal: () => {
      signOutLocalCalls += 1;
      session = null;
    },
    notePushUnsubscribed: () => {
      pushUnsubscribed = true;
    },
  };
}

type FakeServer = ReturnType<typeof fakeServer>;

function depsFor(fake: FakeServer, local: Storage, sessionStorage: Storage): QuickWipeDeps {
  let tokenCounter = 0;
  return {
    server: fake.server,
    storage: local,
    sessionStorage,
    wipeLocalData: async () => {
      // The real wipe (supabaseQuickWipeServer.ts) does this with the same
      // helpers: every Dexie table, Cache Storage, and storage sweep.
      await Promise.all(db.tables.map((table) => table.clear()));
      clearAllStorageExcept(local, QUICK_WIPE_STORAGE_KEY);
      sessionStorage.clear();
    },
    unsubscribePush: () => {
      fake.notePushUnsubscribed();
      return Promise.resolve();
    },
    signOutLocal: () => {
      fake.noteSignOutLocal();
      return Promise.resolve();
    },
    randomToken: () => `deletion-token-${++tokenCounter}`,
  };
}

async function seedHerPhone(): Promise<void> {
  await db.preferences.put({ key: "liked-meals", value: { ids: ["moi-moi"] } });
  await db.outbox.put({ key: "liked-meals", ids: ["moi-moi"], updatedAt: "2026-12-10T09:00:00.000Z" });
  await db.syncState.put({ id: "preferences", userId: "ada", cursor: "2026-12-10T09:00:00.000Z" });
  await db.syncState.put({ id: "logs", userId: "ada", cursor: null });
  await db.circleMembers.put({ id: "member-1" } as never);
  await db.circleOutbox.put({ id: "member-1", details: null, updatedAt: "2026-12-10T09:00:00.000Z" });
  await db.logs.put({ id: "log-1", date: "2026-12-10" } as never);
  await db.logOutbox.put({ date: "2026-12-10", updatedAt: "2026-12-10T09:00:00.000Z" } as never);
  await db.customSymptoms.put({ id: "symptom-1", name: "Headache" } as never);
  await db.customSymptomOutbox.put({ id: "symptom-1", name: "Headache", updatedAt: "2026-12-10T09:00:00.000Z" });
  await db.supportRequests.put({ id: "request-1" } as never);
  await db.supportRequestOutbox.put({ id: "request-1" } as never);
  await db.acknowledgements.put({ id: "ack-1" } as never);
  // Her queued pilot events (issue #20) go with everything else.
  await db.eventOutbox.put({ id: "event-1", eventName: "comfort-mode-opened", occurredAt: "2026-12-10T09:00:00.000Z" });
}

async function expectPhoneEmpty(): Promise<void> {
  for (const table of db.tables) {
    expect(await table.count(), `Dexie table ${table.name} should be empty`).toBe(0);
  }
}

describe("Quick Wipe (issue #18)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("offline wipe clears the phone at once and keeps only the pending deletion", async () => {
    const fake = fakeServer();
    const local = fakeStorage({
      "forher.deviceId": "phone-1",
      "forher.appLock.hasPin": "1",
      "sb-127-auth-token": "her-session",
    });
    const sessionStorage = fakeStorage({ "forher.pendingSignup": "{}" });
    const deps = depsFor(fake, local, sessionStorage);
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    fake.goOffline();
    const outcome = await quickWipeNow(deps);

    expect(outcome).toBe("pending");
    await expectPhoneEmpty();
    expect(fake.pushUnsubscribed).toBe(true);
    expect(fake.signOutLocalCalls).toBe(1);
    expect(local.map.get("sb-127-auth-token")).toBeUndefined();
    expect(local.map.get("forher.deviceId")).toBeUndefined();
    expect(local.map.get("forher.appLock.hasPin")).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
    const record = loadQuickWipeRecord(local);
    expect(record?.userId).toBe("ada");
    expect(record?.pending).toBe(true);
    expect(record?.token).toBeTruthy();
    expect(fake.isDeleted("ada")).toBe(false);
  });

  it("records the quick-wipe pilot event before she is deleted or wiped (issue #20), and a failure there never breaks the wipe", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const base = depsFor(fake, local, fakeStorage());
    const order: string[] = [];
    const deps: QuickWipeDeps = {
      ...base,
      server: {
        ...base.server,
        deleteMyAccount: async () => {
          order.push("delete");
          return base.server.deleteMyAccount();
        },
      },
      wipeLocalData: async () => {
        order.push("wipe");
        await base.wipeLocalData();
      },
      recordQuickWipeEvent: () => {
        order.push("event");
        return Promise.reject(new Error("storage gone"));
      },
    };
    await seedHerPhone();

    const outcome = await quickWipeNow(deps);

    expect(outcome).toBe("deleted");
    expect(order).toEqual(["event", "delete", "wipe"]);
    await expectPhoneEmpty();
  });

  it("after reconnect the pending deletion runs and removes her server account", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    fake.goOffline();
    await quickWipeNow(deps);
    fake.goOnline();

    expect(await redeemPendingWipe(deps)).toBe("gone");
    expect(fake.isDeleted("ada")).toBe(true);
    expect(loadQuickWipeRecord(local)).toBeNull();
  });

  it("redeeming her pending deletion never touches a different account signed in on this phone", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    fake.goOffline();
    await quickWipeNow(deps);
    fake.goOnline();
    fake.signInAs("bola");

    expect(await redeemPendingWipe(deps)).toBe("gone");
    expect(fake.isDeleted("ada")).toBe(true);
    expect(fake.isDeleted("bola")).toBe(false);
    // Bola stays signed in: her session was not signed out for Ada's wipe.
    expect(fake.session?.userId).toBe("bola");
    expect(fake.signOutLocalCalls).toBe(1); // only the wipe's own sign-out
  });

  it("sync is blocked for the wiped account until her deletion lands, so her data cannot come back", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    fake.goOffline();
    await quickWipeNow(deps);
    // She signs back in as herself before the deletion has redeemed.
    fake.signInAs("ada");

    expect(await prepareSyncForQuickWipe(deps)).toBe(true);
    await expectPhoneEmpty();
    expect(fake.isDeleted("ada")).toBe(false);
  });

  it("sync is not blocked for a different account on the same phone", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    fake.goOffline();
    await quickWipeNow(deps);
    fake.signInAs("bola");

    expect(await prepareSyncForQuickWipe(deps)).toBe(false);
  });

  it("sync is held off from claiming her account while the wipe runs, but not while her pilot event is pushed", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    // While her pilot event is recorded and pushed she must still look
    // signed in, or the event could not reach the server before deletion.
    let duringEvent: boolean | undefined;
    // From the deletion on, sync (userIdToSync in supabaseServer.ts) must
    // not claim her: the phone is about to be cleared under it.
    let duringDelete: boolean | undefined;
    const deleteMyAccount = fake.server.deleteMyAccount.bind(fake.server);
    fake.server.deleteMyAccount = () => {
      duringDelete = isWipeInProgress();
      return deleteMyAccount();
    };

    expect(isWipeInProgress()).toBe(false);
    await quickWipeNow({
      ...deps,
      recordQuickWipeEvent: () => {
        duringEvent = isWipeInProgress();
        return Promise.resolve();
      },
    });

    expect(duringEvent).toBe(false);
    expect(duringDelete).toBe(true);
    expect(isWipeInProgress()).toBe(false);
  });

  it("online wipe deletes the server account immediately and leaves nothing pending", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();

    const outcome = await quickWipeNow(deps);

    expect(outcome).toBe("deleted");
    expect(fake.isDeleted("ada")).toBe(true);
    expect(loadQuickWipeRecord(local)).toBeNull();
    await expectPhoneEmpty();
  });

  it("without a standing token the refresh token finishes the deletion on reconnect", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await seedHerPhone();

    fake.goOffline();
    const outcome = await quickWipeNow(deps);

    expect(outcome).toBe("pending");
    const record = loadQuickWipeRecord(local);
    expect(record?.token).toBeUndefined();
    expect(record?.refreshToken).toBe("refresh-ada");

    fake.goOnline();
    expect(await redeemPendingWipe(deps)).toBe("gone");
    expect(fake.isDeleted("ada")).toBe(true);
  });

  it("a refresh token for a different account never deletes hers", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await seedHerPhone();
    fake.goOffline();
    await quickWipeNow(deps);
    fake.goOnline();
    // Bola's refresh token in Ada's record (a damaged/hand-edited store):
    // redeeming must refuse rather than delete the wrong account.
    const record = loadQuickWipeRecord(local);
    local.setItem(
      QUICK_WIPE_STORAGE_KEY,
      JSON.stringify({ ...record, token: undefined, refreshToken: "refresh-bola" }),
    );

    expect(await redeemPendingWipe(deps)).toBe("pending");
    expect(fake.isDeleted("ada")).toBe(false);
    expect(fake.isDeleted("bola")).toBe(false);
  });

  it("the deletion credential is minted once per sign-in and revoked at normal sign-out", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());

    await ensureDeletionCredential(deps);
    const first = loadQuickWipeRecord(local)?.token;
    await ensureDeletionCredential(deps);
    expect(loadQuickWipeRecord(local)?.token).toBe(first);
    expect(fake.tokens.size).toBe(1);

    await forgetDeletionCredential(deps);
    expect(loadQuickWipeRecord(local)).toBeNull();
    expect(fake.tokens.size).toBe(0);
  });

  it("normal sign-out forget never revokes a pending deletion", async () => {
    const fake = fakeServer();
    const local = fakeStorage();
    const deps = depsFor(fake, local, fakeStorage());
    await ensureDeletionCredential(deps);
    await seedHerPhone();
    fake.goOffline();
    await quickWipeNow(deps);

    await forgetDeletionCredential(deps);

    expect(loadQuickWipeRecord(local)?.pending).toBe(true);
    expect(fake.tokens.size).toBe(1);
  });

  it("the confirmation wording is honest about backups and sent messages", () => {
    const copy = en.account.quickWipe;
    expect(copy.confirmBackups).toContain("7 days");
    expect(copy.confirmMessages.toLowerCase()).toContain("can't be unsent");
    expect(copy.confirmBody.toLowerCase()).toContain("straight away");
  });
});
