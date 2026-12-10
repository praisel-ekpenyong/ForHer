import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadCircleMembers, removeCircleMember, saveCircleMember, type CircleMemberDetails } from "../circle/circleMembers.ts";
import { db } from "../store/db.ts";
import { syncCircle, type CircleServer, type PushedCircleMember, type ServerCircleMember } from "./circleSync.ts";

/**
 * Stands in for Supabase: one account's Circle Members, with the same rules as
 * supabase/migrations (…_circle_members.sql): an older edit never overwrites a
 * newer one, an edit time ahead of the server's clock counts as now, a removed
 * Circle Member keeps no details, and every accepted write gets a new server
 * time to pull by.
 */
function fakeServer(options: { now: () => Date; duringPush?: (() => Promise<void>) | undefined }) {
  const rows = new Map<string, ServerCircleMember>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const write = (member: PushedCircleMember) => {
    const now = options.now().toISOString();
    const updatedAt = member.updatedAt > now ? now : member.updatedAt;
    const current = rows.get(member.id);
    if (current && current.updatedAt >= updatedAt) return;
    tick += 1;
    rows.set(member.id, { ...member, updatedAt, syncedAt: `${now}#${String(tick).padStart(6, "0")}` });
  };

  const server: CircleServer = {
    userId: () => Promise.resolve(signedInAs),
    push: async (members) => {
      if (!online) throw new Error("Failed to fetch");
      members.forEach(write);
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
    /** Another phone of hers writes straight to the server. */
    fromOtherPhone: write,
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    signInAs: (userId: string | null) => { signedInAs = userId; },
  };
}

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

const mum: CircleMemberDetails = { name: "Mum", phone: "+2348031234567", channel: "sms", wording: {}, headsUp: false };
const ada: CircleMemberDetails = { name: "Ada", phone: "+2347031234567", channel: "whatsapp", wording: {}, headsUp: true };

const names = async () => (await loadCircleMembers()).map((member) => member.name);

describe("Circle Member sync (ADR-0005)", () => {
  let serverNow = at("12:00");
  const remote = (duringPush?: () => Promise<void>) => fakeServer({ now: () => serverNow, duringPush });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a Circle Member she adds on this phone reaches the server", async () => {
    const { server, rows } = remote();

    const id = await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(server);

    expect(rows.get(id)?.details).toEqual(mum);
  });

  it("a Circle Member she added on her other phone arrives here", async () => {
    const { server, fromOtherPhone } = remote();
    fromOtherPhone({ id: "m-1", details: ada, updatedAt: at("10:00").toISOString() });

    await syncCircle(server);

    expect(await loadCircleMembers()).toEqual([{ id: "m-1", ...ada, updatedAt: at("10:00").toISOString() }]);
  });

  it("removing a Circle Member removes her details from the server too", async () => {
    const { server, rows } = remote();
    const id = await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(server);

    await removeCircleMember(id, at("09:30"));
    await syncCircle(server);

    expect(await names()).toEqual([]);
    expect(rows.get(id)?.details).toBeNull();
  });

  it("a Circle Member she removed on her other phone disappears here", async () => {
    const { server, fromOtherPhone } = remote();
    const id = await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(server);

    fromOtherPhone({ id, details: null, updatedAt: at("10:00").toISOString() });
    await syncCircle(server);

    expect(await names()).toEqual([]);
  });

  it("the most recent edit wins, whichever phone made it", async () => {
    const { server, rows, fromOtherPhone } = remote();
    const id = await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(server);
    await saveCircleMember(id, { ...mum, channel: "whatsapp" }, at("09:10"));
    fromOtherPhone({ id, details: { ...mum, name: "Mummy" }, updatedAt: at("10:00").toISOString() });

    await syncCircle(server);

    expect(await loadCircleMembers()).toMatchObject([{ id, name: "Mummy", channel: "sms" }]);
    expect(rows.get(id)?.details?.name).toBe("Mummy");
  });

  it("changes made offline wait and sync once she is back online", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();
    const id = await saveCircleMember(null, ada, at("09:00"));

    expect(await syncCircle(server)).toBe("failed");
    goOnline();
    expect(await syncCircle(server)).toBe("synced");

    expect(rows.get(id)?.details).toEqual(ada);
  });

  it("keeps her Circle Members on this phone until she signs in, then pushes them", async () => {
    const { server, rows, signInAs } = remote();
    signInAs(null);
    const id = await saveCircleMember(null, mum, at("09:00"));

    expect(await syncCircle(server)).toBe("signed-out");
    expect(await names()).toEqual(["Mum"]);
    signInAs("ada");
    await syncCircle(server);

    expect(rows.get(id)?.details).toEqual(mum);
  });

  it("never shows one account's Circle Members to another account that signs in on this phone", async () => {
    const adas = remote();
    await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncCircle(bisis.server);

    expect(await names()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("keeps one account's unsent Circle Members out of the next account, when none of them ever reached the server", async () => {
    const adas = remote();
    adas.goOffline();
    await saveCircleMember(null, mum, at("09:00"));
    await syncCircle(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncCircle(bisis.server);

    expect(await names()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("forgets one account's Circle Members when its first sync pushed them but could not pull", async () => {
    const adas = remote(() => {
      adas.goOffline();
      return Promise.resolve();
    });
    await saveCircleMember(null, mum, at("09:00"));
    expect(await syncCircle(adas.server)).toBe("failed");

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncCircle(bisis.server);

    expect(await names()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("a change she makes while a sync is under way is kept and pushed next time", async () => {
    let id = "";
    const { server, rows } = remote(async () => {
      await saveCircleMember(id, { ...mum, name: "Mummy" }, at("09:05"));
    });
    id = await saveCircleMember(null, mum, at("09:00"));

    await syncCircle(server);
    expect(await names()).toEqual(["Mummy"]);
    await syncCircle(server);

    expect(rows.get(id)?.details?.name).toBe("Mummy");
  });

  it("a change made on a phone whose clock runs behind still beats what that phone last pulled", async () => {
    const { server, rows, fromOtherPhone } = remote();
    fromOtherPhone({ id: "m-1", details: mum, updatedAt: at("11:00").toISOString() });
    await syncCircle(server);

    await saveCircleMember("m-1", { ...mum, channel: "whatsapp" }, at("08:00"));
    await syncCircle(server);

    expect(rows.get("m-1")?.details?.channel).toBe("whatsapp");
  });
});
