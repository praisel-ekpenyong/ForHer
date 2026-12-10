import { z } from "zod";
import { pullRowsSince, userIdToSync } from "./supabaseServer.ts";
import type { AcknowledgementServer, ServerAcknowledgement } from "./acknowledgementSync.ts";

const Row = z.object({
  id: z.string(),
  request_id: z.string(),
  member_id: z.string().nullable(),
  member_name: z.string().nullable(),
  acknowledged_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS = "id, request_id, member_id, member_name, acknowledged_at, synced_at";

function fromRow(row: Row): ServerAcknowledgement {
  return {
    id: row.id,
    requestId: row.request_id,
    memberId: row.member_id,
    memberName: row.member_name,
    acknowledgedAt: row.acknowledged_at,
    syncedAt: row.synced_at,
  };
}

/**
 * Acknowledgement sync's view of Supabase: her rows in `acknowledgements`
 * (supabase/migrations/…_acknowledgements.sql), which only the "On it" page
 * writes to (through its token RPCs). She reads only her own, and only
 * ever pulls: a phone never sends an Acknowledgement.
 */
export const supabaseAcknowledgementServer: AcknowledgementServer = {
  userId: userIdToSync,

  async pullSince(cursor) {
    return z.array(Row).parse(await pullRowsSince("acknowledgements", COLUMNS, cursor)).map(fromRow);
  },
};
