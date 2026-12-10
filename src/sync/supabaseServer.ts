import { z } from "zod";
import { backend } from "../backend/backend.ts";
import { isListKey } from "../preferences/lists.ts";
import type { PreferenceServer, ServerList } from "./sync.ts";

/**
 * How far back each pull reaches before the cursor. The server stamps a row
 * when its transaction starts, so a write that commits late can land just
 * behind a cursor already handed out; pulling a little earlier catches it.
 * Rows pulled twice change nothing.
 */
export const PULL_OVERLAP_MS = 60_000;

const Row = z.object({
  key: z.string(),
  ids: z.array(z.string()),
  updated_at: z.string(),
  synced_at: z.string(),
});

/**
 * Sync's view of Supabase: her rows in `preferences`
 * (supabase/migrations/…_preferences.sql), which keeps the most recent edit.
 */
export const supabaseServer: PreferenceServer = {
  async userId() {
    const { data } = await backend().auth.getSession();
    return data.session?.user.id ?? null;
  },

  async push(lists) {
    const rows = lists.map((list) => ({ key: list.key, ids: list.ids, updated_at: list.updatedAt }));
    const { error } = await backend().from("preferences").upsert(rows, { onConflict: "user_id,key" });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    let query = backend().from("preferences").select("key, ids, updated_at, synced_at").order("synced_at");
    if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return z.array(Row).parse(data).flatMap((row): ServerList[] =>
      isListKey(row.key) ? [{ key: row.key, ids: row.ids, updatedAt: row.updated_at, syncedAt: row.synced_at }] : [],
    );
  },
};
