import { z } from "zod";
import { backend } from "../backend/backend.ts";
import {
  FLOW_LEVELS,
  MOODS,
  PAIN_LOCATIONS,
  isEmptyLogDetails,
} from "../logs/logs.ts";
import type { LogServer, ServerLog } from "./logSync.ts";
import { PULL_OVERLAP_MS, userIdToSync } from "./supabaseServer.ts";

const Row = z.object({
  id: z.string(),
  date: z.string(),
  flow: z.enum(FLOW_LEVELS).nullable(),
  pain_score: z.number().int().min(0).max(10).nullable(),
  pain_locations: z.array(z.enum(PAIN_LOCATIONS)),
  symptom_ids: z.array(z.string()),
  mood: z.enum(MOODS).nullable(),
  pain_relief_taken: z.boolean().nullable(),
  notes: z.string().nullable(),
  removed: z.boolean(),
  updated_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS =
  "id, date, flow, pain_score, pain_locations, symptom_ids, mood, pain_relief_taken, notes, removed, updated_at, synced_at";

function fromRow(row: Row): ServerLog {
  const details = {
    flow: row.flow,
    painScore: row.pain_score,
    painLocations: row.pain_locations,
    symptomIds: row.symptom_ids,
    mood: row.mood,
    painReliefTaken: row.pain_relief_taken,
    notes: row.notes,
  };
  return {
    id: row.id,
    date: row.date,
    ...(row.removed ? { flow: null, painScore: null, painLocations: [], symptomIds: [], mood: null, painReliefTaken: null, notes: null } : details),
    updatedAt: row.updated_at,
    syncedAt: row.synced_at,
  };
}

/**
 * Log sync's view of Supabase: her rows in `logs`
 * (supabase/migrations/…_logs_and_cycle_info.sql as extended by
 * …_custom_symptoms_and_log_fields.sql), which keeps the most recent edit
 * and holds one row per day. The upsert conflicts on the day, so the same
 * day logged on two phones becomes one row, under the newer edit's id.
 * Pain relief travels as a yes/no only: there is no drug or dose column.
 */
export const supabaseLogServer: LogServer = {
  userId: userIdToSync,

  async push(logs) {
    const rows = logs.map((log) => ({
      id: log.id,
      date: log.date,
      flow: log.flow,
      pain_score: log.painScore,
      pain_locations: log.painLocations,
      symptom_ids: log.symptomIds,
      mood: log.mood,
      pain_relief_taken: log.painReliefTaken,
      notes: log.notes,
      removed: isEmptyLogDetails(log),
      updated_at: log.updatedAt,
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
