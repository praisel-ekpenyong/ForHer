import { z } from "zod";
import { backend } from "../backend/backend.ts";
import type { CustomSymptomServer, ServerCustomSymptom } from "./customSymptomSync.ts";
import { PULL_OVERLAP_MS, userIdToSync } from "./supabaseServer.ts";

const Row = z.object({
  id: z.string(),
  name: z.string().nullable(),
  removed: z.boolean(),
  updated_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS = "id, name, removed, updated_at, synced_at";

function fromRow(row: Row): ServerCustomSymptom {
  return {
    id: row.id,
    name: row.removed ? null : row.name,
    updatedAt: row.updated_at,
    syncedAt: row.synced_at,
  };
}

/**
 * Custom symptom sync's view of Supabase: her rows in `custom_symptoms`
 * (supabase/migrations/…_custom_symptoms_and_log_fields.sql), which keeps
 * the most recent edit and holds no name for a removed custom symptom.
 */
export const supabaseCustomSymptomServer: CustomSymptomServer = {
  userId: userIdToSync,

  async push(symptoms) {
    const rows = symptoms.map(({ id, name, updatedAt }) => ({
      id,
      name,
      removed: name === null,
      updated_at: updatedAt,
    }));
    const { error } = await backend().from("custom_symptoms").upsert(rows, { onConflict: "user_id,id" });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    let query = backend().from("custom_symptoms").select(COLUMNS).order("synced_at");
    if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return z.array(Row).parse(data).map(fromRow);
  },
};
