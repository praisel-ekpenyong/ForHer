import type { Profile } from "../account/account.ts";
import type { CircleMember } from "../circle/circleMembers.ts";
import {
  loadComfortPreferences,
  loadLastKnownPosition,
  type ComfortPreferences,
} from "../comfort/preferences.ts";
import type { Position } from "../location/location.ts";
import type { CustomSymptom } from "../logs/customSymptoms.ts";
import { loadCustomSymptoms } from "../logs/customSymptoms.ts";
import { loadLogs, normaliseLogDetails, type Log } from "../logs/logs.ts";
import { loadCircleMembers } from "../circle/circleMembers.ts";
import { loadList } from "../preferences/lists.ts";
import { loadAcknowledgements, type AcknowledgementRecord } from "../support-requests/acknowledgements.ts";
import { loadSupportRequests, type SupportRequestRecord } from "../support-requests/supportRequests.ts";

/**
 * All of her data, as one JSON file she can keep (issue #17 — NDPA data
 * portability). Read from this phone's database, so it works offline and
 * can only ever contain her own records: other people's are never on this
 * phone, and hers are wiped here when she signs in as someone else
 * (src/sync per-domain account claims).
 *
 * Inclusion is deliberate:
 * - included: her Profile as loaded (display name, cycle answers and her
 *   Period Prep setting — never her PIN, which this phone does not hold), every Log (normalised, so a
 *   pre-full-Log row gains its empty fields), her custom symptoms, her
 *   preference lists and Comfort Mode preferences, the last place this
 *   phone remembered (it is her data, however local), her Support Circle,
 *   her Support Requests and their Acknowledgements;
 * - excluded: sync bookkeeping (outboxes and cursors are copies of the
 *   records above, mid-journey, plus the account id they serve), and every
 *   hash: a Support Request's token hash leaves the file out entirely, as
 *   do PIN hashes, which never reach this phone. Deleted things are gone —
 *   a removed Log or Circle Member is not resurrected from an outbox.
 */

/** A Support Request as exported: everything but its token hash. */
export interface ExportedSupportRequest {
  id: string;
  kind: SupportRequestRecord["kind"];
  recipientMemberIds: string[];
  locationAttached: boolean;
  createdOffline: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface RawExport {
  app: "ForHer";
  version: 1;
  exportedAt: string;
  profile: Profile | null;
  logs: Log[];
  customSymptoms: CustomSymptom[];
  preferences: {
    likedMeals: string[];
    essentials: string[];
    comfort: ComfortPreferences;
    lastKnownPosition: Position | null;
  };
  circleMembers: CircleMember[];
  supportRequests: ExportedSupportRequest[];
  acknowledgements: AcknowledgementRecord[];
}

function exportedSupportRequest(record: SupportRequestRecord): ExportedSupportRequest {
  return {
    id: record.id,
    kind: record.kind,
    recipientMemberIds: [...record.recipientMemberIds],
    locationAttached: record.locationAttached,
    createdOffline: record.createdOffline,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

/** Her export file's contents, ordered so it reads the same every time. */
export function buildRawExport(input: {
  exportedAt: string;
  profile: Profile | null;
  logs: readonly Log[];
  customSymptoms: readonly CustomSymptom[];
  likedMeals: readonly string[];
  essentials: readonly string[];
  comfortPreferences: ComfortPreferences;
  lastKnownPosition: Position | null;
  circleMembers: readonly CircleMember[];
  supportRequests: readonly SupportRequestRecord[];
  acknowledgements: readonly AcknowledgementRecord[];
}): RawExport {
  const byDate = (a: Log, b: Log) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    app: "ForHer",
    version: 1,
    exportedAt: input.exportedAt,
    profile: input.profile
      ? {
          displayName: input.profile.displayName,
          cycleInfo: {
            lastPeriodStart: input.profile.cycleInfo.lastPeriodStart,
            typicalCycleLength: input.profile.cycleInfo.typicalCycleLength,
          },
          periodPrepOn: input.profile.periodPrepOn,
        }
      : null,
    logs: input.logs
      .map((log) => ({ id: log.id, date: log.date, ...normaliseLogDetails(log), updatedAt: log.updatedAt }))
      .sort(byDate),
    customSymptoms: [...input.customSymptoms].sort(byName),
    preferences: {
      likedMeals: [...input.likedMeals],
      essentials: [...input.essentials],
      comfort: input.comfortPreferences,
      lastKnownPosition: input.lastKnownPosition,
    },
    circleMembers: [...input.circleMembers].sort(byName),
    supportRequests: [...input.supportRequests]
      .map(exportedSupportRequest)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    acknowledgements: [...input.acknowledgements].sort(
      (a, b) => a.acknowledgedAt.localeCompare(b.acknowledgedAt) || a.id.localeCompare(b.id),
    ),
  };
}

/** Her export, read from this phone. `profile` is what AccountSettings loaded. */
export async function loadRawExport(profile: Profile | null, exportedAt: string): Promise<RawExport> {
  const [logs, customSymptoms, likedMeals, essentials, comfortPreferences, lastKnownPosition, circleMembers, supportRequests, acknowledgements] =
    await Promise.all([
      loadLogs(),
      loadCustomSymptoms(),
      loadList("liked-meals"),
      loadList("essentials"),
      loadComfortPreferences(),
      loadLastKnownPosition(),
      loadCircleMembers(),
      loadSupportRequests(),
      loadAcknowledgements(),
    ]);
  return buildRawExport({
    exportedAt,
    profile,
    logs,
    customSymptoms,
    likedMeals,
    essentials,
    comfortPreferences,
    lastKnownPosition,
    circleMembers,
    supportRequests,
    acknowledgements,
  });
}

/** The export file's text: pretty JSON she (or another app) can read back. */
export function rawExportJson(exported: RawExport): string {
  return `${JSON.stringify(exported, null, 2)}\n`;
}
