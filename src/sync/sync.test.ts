import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadList, setListed } from "../preferences/lists.ts";
import { db } from "../store/db.ts";
import { sync, type PreferenceServer, type PushedList, type ServerList } from "./sync.ts";

/**
 * Stands in for Supabase: one account's rows, with the same rules as
 * supabase/migrations (…_preferences.sql): an older edit never overwrites a
 * newer one, an edit time ahead of the server's clock counts as now, and
 * every accepted write gets a new server time to pull by.
 */
function fakeServer(options: { now: () => Date; duringPush?: (() => Promise<void>) | undefined }) {
  const rows = new Map<string, ServerList>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const write = (list: PushedList) => {
    const now = options.now().toISOString();
    const updatedAt = list.updatedAt > now ? now : list.updatedAt;
    const current = rows.get(list.key);
    if (current && current.updatedAt >= updatedAt) return;
    tick += 1;
    rows.set(list.key, { ...list, updatedAt, syncedAt: `${now}#${String(tick).padStart(6, "0")}` });
  };

  const server: PreferenceServer = {
    userId: () => Promise.resolve(signedInAs),
    push: async (lists) => {
      if (!online) throw new Error("Failed to fetch");
      lists.forEach(write);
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

describe("Preference sync (ADR-0005)", () => {
  let serverNow = at("12:00");
  const remote = (duringPush?: () => Promise<void>) => fakeServer({ now: () => serverNow, duringPush });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a meal she likes on this phone reaches the server", async () => {
    const { server, rows } = remote();

    await setListed("liked-meals", "moi-moi", true, at("09:00"));
    await sync(server);

    expect(rows.get("liked-meals")?.ids).toEqual(["moi-moi"]);
  });

  it("what she liked on her other phone arrives here", async () => {
    const { server, fromOtherPhone } = remote();
    fromOtherPhone({ key: "liked-meals", ids: ["pepper-soup"], updatedAt: at("10:00").toISOString() });

    await sync(server);

    expect(await loadList("liked-meals")).toEqual(["pepper-soup"]);
  });

  it("the most recent edit wins, whichever phone made it", async () => {
    const { server, rows, fromOtherPhone } = remote();
    await setListed("essentials", "pads", true, at("09:00"));
    fromOtherPhone({ key: "essentials", ids: ["cup"], updatedAt: at("10:00").toISOString() });

    await sync(server);

    expect(await loadList("essentials")).toEqual(["cup"]);
    expect(rows.get("essentials")?.ids).toEqual(["cup"]);

    await setListed("essentials", "tampons", true, at("11:00"));
    await sync(server);

    expect(rows.get("essentials")?.ids).toEqual(["cup", "tampons"]);
  });

  it("changes made offline wait in the outbox and sync once she is back online", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();

    await setListed("essentials", "pain-relief", true, at("09:00"));
    expect(await sync(server)).toBe("failed");
    expect(await loadList("essentials")).toEqual(["pain-relief"]);

    goOnline();
    expect(await sync(server)).toBe("synced");
    expect(rows.get("essentials")?.ids).toEqual(["pain-relief"]);
  });

  it("keeps her changes on this phone until she signs in, then pushes them", async () => {
    const { server, rows, signInAs } = remote();
    signInAs(null);

    await setListed("liked-meals", "fruit", true, at("09:00"));
    expect(await sync(server)).toBe("signed-out");
    expect(rows.size).toBe(0);

    signInAs("ada");
    await sync(server);
    expect(rows.get("liked-meals")?.ids).toEqual(["fruit"]);
  });

  it("pulls everything again when another account signs in on this phone", async () => {
    const first = remote();
    first.fromOtherPhone({ key: "liked-meals", ids: ["moi-moi"], updatedAt: at("09:00").toISOString() });
    await sync(first.server);

    const second = remote();
    second.signInAs("bisi");
    second.fromOtherPhone({ key: "liked-meals", ids: ["efo-riro"], updatedAt: at("08:00").toISOString() });
    await sync(second.server);

    expect(await loadList("liked-meals")).toEqual(["efo-riro"]);
  });

  it("a change she makes while a sync is under way is kept and pushed next time", async () => {
    await setListed("essentials", "pads", true, at("09:00"));
    const { server, rows } = remote(() => setListed("essentials", "cup", true, at("09:01")));

    await sync(server);

    expect(await loadList("essentials")).toEqual(["pads", "cup"]);
    expect(rows.get("essentials")?.ids).toEqual(["pads"]);

    await sync(server);
    expect(rows.get("essentials")?.ids).toEqual(["pads", "cup"]);
  });

  it("a change made on a phone whose clock runs behind still beats what that phone last pulled", async () => {
    const { server, rows, fromOtherPhone } = remote();
    fromOtherPhone({ key: "liked-meals", ids: ["moi-moi"], updatedAt: at("10:00").toISOString() });
    await sync(server);

    await setListed("liked-meals", "fruit", true, at("09:30"));
    await sync(server);

    expect(rows.get("liked-meals")?.ids).toEqual(["moi-moi", "fruit"]);
    expect(await loadList("liked-meals")).toEqual(["moi-moi", "fruit"]);
  });

  it("never hands one account's lists to another account that signs in on the same phone", async () => {
    const shared = remote();
    shared.fromOtherPhone({ key: "liked-meals", ids: ["moi-moi"], updatedAt: at("08:00").toISOString() });
    await sync(shared.server);
    shared.goOffline();
    await setListed("essentials", "pads", true, at("09:00"));

    const bisis = remote();
    bisis.signInAs("bisi");
    await sync(bisis.server);

    expect(bisis.rows.size).toBe(0);
    expect(await loadList("liked-meals")).toEqual([]);
    expect(await loadList("essentials")).toEqual([]);
  });

  it("never hands one account's unsent changes to the next account, even when her first sync failed (#58)", async () => {
    const adas = remote();
    adas.goOffline();
    await setListed("essentials", "pads", true, at("09:00"));
    expect(await sync(adas.server)).toBe("failed");

    const bisis = remote();
    bisis.signInAs("bisi");
    await sync(bisis.server);

    expect(bisis.rows.size).toBe(0);
    expect(await loadList("essentials")).toEqual([]);
  });

  it("forgets one account's lists when its first sync pushed them but could not pull (#43)", async () => {
    const adas = remote(() => {
      adas.goOffline();
      return Promise.resolve();
    });
    await setListed("essentials", "pads", true, at("09:00"));
    expect(await sync(adas.server)).toBe("failed");
    // The push reached Ada's server before the pull failed.
    expect(adas.rows.get("essentials")?.ids).toEqual(["pads"]);

    // Ada keeps using this phone before Bisi signs in: this change is unsent.
    await setListed("essentials", "tampons", true, at("09:30"));

    const bisis = remote();
    bisis.signInAs("bisi");
    await sync(bisis.server);

    expect(bisis.rows.size).toBe(0);
    expect(await loadList("essentials")).toEqual([]);
  });
});
