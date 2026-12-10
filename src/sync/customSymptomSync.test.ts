import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createCustomSymptom, loadCustomSymptoms, removeCustomSymptom, renameCustomSymptom } from "../logs/customSymptoms.ts";
import { db } from "../store/db.ts";
import {
  syncCustomSymptoms,
  type CustomSymptomServer,
  type PushedCustomSymptom,
  type ServerCustomSymptom,
} from "./customSymptomSync.ts";

/**
 * Stands in for Supabase: one account's custom symptoms, with the same
 * rules as supabase/migrations (…_custom_symptoms_and_log_fields.sql): an
 * older edit never overwrites a newer one, an edit time ahead of the
 * server's clock counts as now, a removed symptom keeps no name, and every
 * accepted write gets a new server time to pull by.
 */
function fakeServer(options: { now: () => Date; duringPush?: (() => Promise<void>) | undefined }) {
  const rows = new Map<string, ServerCustomSymptom>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const write = (symptom: PushedCustomSymptom) => {
    const now = options.now().toISOString();
    const updatedAt = symptom.updatedAt > now ? now : symptom.updatedAt;
    const current = rows.get(symptom.id);
    if (current && current.updatedAt >= updatedAt) return;
    tick += 1;
    rows.set(symptom.id, { ...symptom, updatedAt, syncedAt: `${now}#${String(tick).padStart(6, "0")}` });
  };

  const server: CustomSymptomServer = {
    userId: () => Promise.resolve(signedInAs),
    push: async (symptoms) => {
      if (!online) throw new Error("Failed to fetch");
      symptoms.forEach(write);
      await options.duringPush?.();
    },
    pullSince: (cursor) => {
      if (!online) return Promise.reject(new Error("Failed to fetch"));
      return Promise.resolve([...rows.values()].filter((row) => cursor === null || row.syncedAt > cursor));
    },
  };

  return {
    server,
    rows,
    fromOtherPhone: write,
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    signInAs: (userId: string | null) => { signedInAs = userId; },
  };
}

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);
const names = async () => (await loadCustomSymptoms()).map((symptom) => symptom.name);

describe("custom symptom sync (ADR-0005)", () => {
  let serverNow = at("12:00");
  const remote = (duringPush?: () => Promise<void>) => fakeServer({ now: () => serverNow, duringPush });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a custom symptom she creates on this phone reaches the server", async () => {
    const { server, rows } = remote();

    const id = await createCustomSymptom("Zobo cravings", at("09:00"));
    await syncCustomSymptoms(server);

    expect(rows.get(id)?.name).toBe("Zobo cravings");
  });

  it("a custom symptom from her other phone arrives here, and a rename follows", async () => {
    const { server, fromOtherPhone } = remote();
    fromOtherPhone({ id: "s-1", name: "Abuja heat", updatedAt: at("10:00").toISOString() });

    await syncCustomSymptoms(server);
    expect(await names()).toEqual(["Abuja heat"]);

    fromOtherPhone({ id: "s-1", name: "Heat flushes", updatedAt: at("10:05").toISOString() });
    await syncCustomSymptoms(server);
    expect(await names()).toEqual(["Heat flushes"]);
  });

  it("removing a custom symptom removes its name from the server too", async () => {
    const { server, rows } = remote();
    const id = await createCustomSymptom("Zobo cravings", at("09:00"));
    await syncCustomSymptoms(server);

    await removeCustomSymptom(id, at("09:30"));
    await syncCustomSymptoms(server);

    expect(await names()).toEqual([]);
    expect(rows.get(id)?.name).toBeNull();
  });

  it("a custom symptom removed on her other phone disappears here", async () => {
    const { server, fromOtherPhone } = remote();
    const id = await createCustomSymptom("Zobo cravings", at("09:00"));
    await syncCustomSymptoms(server);

    fromOtherPhone({ id, name: null, updatedAt: at("10:00").toISOString() });
    await syncCustomSymptoms(server);

    expect(await names()).toEqual([]);
  });

  it("the most recent rename wins, whichever phone made it", async () => {
    const { server, rows, fromOtherPhone } = remote();
    const id = await createCustomSymptom("Zobo cravings", at("09:00"));
    await syncCustomSymptoms(server);
    await renameCustomSymptom(id, "Zobo days", at("09:10"));

    fromOtherPhone({ id, name: "Zobo time", updatedAt: at("10:00").toISOString() });
    await syncCustomSymptoms(server);

    expect(await names()).toEqual(["Zobo time"]);
    expect(rows.get(id)?.name).toBe("Zobo time");
  });

  it("changes made offline wait and sync once she is back online", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();
    const id = await createCustomSymptom("Abuja heat", at("09:00"));

    expect(await syncCustomSymptoms(server)).toBe("failed");
    expect(await names()).toEqual(["Abuja heat"]);
    goOnline();
    expect(await syncCustomSymptoms(server)).toBe("synced");

    expect(rows.get(id)?.name).toBe("Abuja heat");
  });

  it("keeps her custom symptoms on this phone until she signs in, then pushes them", async () => {
    const { server, rows, signInAs } = remote();
    signInAs(null);
    await createCustomSymptom("Abuja heat", at("09:00"));

    expect(await syncCustomSymptoms(server)).toBe("signed-out");
    expect(await names()).toEqual(["Abuja heat"]);
    signInAs("ada");
    await syncCustomSymptoms(server);

    expect([...rows.values()].map((row) => row.name)).toEqual(["Abuja heat"]);
  });

  it("never shows one account's custom symptoms to another account on this phone", async () => {
    const adas = remote();
    await createCustomSymptom("Abuja heat", at("09:00"));
    await syncCustomSymptoms(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncCustomSymptoms(bisis.server);

    expect(await names()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("forgets one account's custom symptoms when its first sync pushed them but could not pull", async () => {
    const adas = remote(() => {
      adas.goOffline();
      return Promise.resolve();
    });
    await createCustomSymptom("Abuja heat", at("09:00"));
    expect(await syncCustomSymptoms(adas.server)).toBe("failed");

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncCustomSymptoms(bisis.server);

    expect(await names()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("a rename she makes while a sync is under way is kept and pushed next time", async () => {
    let id = "";
    const { server, rows } = remote(async () => {
      await renameCustomSymptom(id, "Heat flushes", at("09:05"));
    });
    id = await createCustomSymptom("Abuja heat", at("09:00"));

    await syncCustomSymptoms(server);
    expect(await names()).toEqual(["Heat flushes"]);
    await syncCustomSymptoms(server);

    expect(rows.get(id)?.name).toBe("Heat flushes");
  });

  it("a change made on a phone whose clock runs behind still beats what that phone last pulled", async () => {
    const { server, rows, fromOtherPhone } = remote();
    fromOtherPhone({ id: "s-1", name: "Abuja heat", updatedAt: at("11:00").toISOString() });
    await syncCustomSymptoms(server);

    await renameCustomSymptom("s-1", "Heat flushes", at("08:00"));
    await syncCustomSymptoms(server);

    expect(rows.get("s-1")?.name).toBe("Heat flushes");
  });
});
