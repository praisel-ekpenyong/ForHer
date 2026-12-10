import { z } from "zod";
import { isWipeInProgress } from "../account/quickWipe.ts";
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

/**
 * The pull every sync domain shares (#61): her rows in `table`, oldest
 * `synced_at` first, everything for a null cursor or only what landed
 * after the cursor (widened by PULL_OVERLAP_MS) otherwise. Throws on a
 * server error, as each domain's pull did before this was shared; the
 * caller parses and maps the rows.
 */
export async function pullRowsSince(table: string, columns: string, cursor: string | null): Promise<unknown> {
  let query = backend().from(table).select(columns).order("synced_at");
  if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

const Row = z.object({
  key: z.string(),
  ids: z.array(z.string()),
  updated_at: z.string(),
  synced_at: z.string(),
});

/**
 * Who sync is for: the signed-in User, once she has a Profile. Nothing of
 * hers goes to the server before then, because she hasn't consented. If that
 * can't be checked, carry on: the push fails and is retried, and the server
 * refuses it without a Profile.
 */
export async function userIdToSync(): Promise<string | null> {
  // A Quick Wipe she started is deleting her account and clearing this
  // phone (quickWipe.ts): claiming her here would recreate her sync-state
  // row after the clear, and App Lock would keep a deleted account's
  // (absent) data locked as signed-out for ever.
  if (isWipeInProgress()) return null;
  const { data } = await backend().auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  const profile = await backend().from("profiles").select("user_id").maybeSingle();
  return !profile.error && !profile.data ? null : userId;
}

/**
 * Sync's view of Supabase: her rows in `preferences`
 * (supabase/migrations/…_preferences.sql), which keeps the most recent edit.
 */
export const supabaseServer: PreferenceServer = {
  userId: userIdToSync,

  async push(lists) {
    const rows = lists.map((list) => ({ key: list.key, ids: list.ids, updated_at: list.updatedAt }));
    const { error } = await backend().from("preferences").upsert(rows, { onConflict: "user_id,key" });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    const data = await pullRowsSince("preferences", "key, ids, updated_at, synced_at", cursor);
    return z.array(Row).parse(data).flatMap((row): ServerList[] =>
      isListKey(row.key) ? [{ key: row.key, ids: row.ids, updatedAt: row.updated_at, syncedAt: row.synced_at }] : [],
    );
  },
};
