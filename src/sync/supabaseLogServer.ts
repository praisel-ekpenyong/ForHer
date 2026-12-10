import { z } from "zod";
import { backend } from "../backend/backend.ts";
import { FLOW_LEVELS } from "../logs/logs.ts";
import type { LogServer, ServerLog } from "./logSync.ts";
import { PULL_OVERLAP_MS, userIdToSync } from "./supabaseServer.ts";

const Row = z.object({
  id: z.string(),
  date: z.string(),
  flow: z.enum(FLOW_LEVELS).nullable(),
  removed: z.boolean(),
  updated_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS = "id, date, flow, removed, updated_at, synced_at";

function fromRow(row: Row): ServerLog {
  return {
    id: row.id,
    date: row.date,
    flow: row.removed ? null : row.flow,
    updatedAt: row.updated_at,
    syncedAt: row.synced_at,
  };
}

/**
 * Log sync's view of Supabase: her rows in `logs`
 * (supabase/migrations/…_logs_and_cycle_info.sql), which keeps the most
 * recent edit, holds no flow for a removed day, and holds one row per day.
 * The upsert conflicts on the day, so the same day logged on two phones
 * becomes one row, under the newer edit's id.
 */
export const supabaseLogServer: LogServer = {
  userId: userIdToSync,

  async push(logs) {
    const rows = logs.map(({ id, date, flow, updatedAt }) => ({
      id,
      date,
      flow,
      removed: flow === null,
      updated_at: updatedAt,
    }));
    const { error } = await backend().from("logs").upsert(rows, { onConflict: "user_id,date" });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    let query = backend().from("logs").select(COLUMNS).order("synced_at");
    if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return z.array(Row).parse(data).map(fromRow);
  },
};
