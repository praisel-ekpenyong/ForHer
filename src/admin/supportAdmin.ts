/**
 * Support admin (issue #19): the few things pilot staff may do for a User who
 * asked for help — find her account by email, reset her App Lock PIN after
 * identity checks, and remove a Circle Member's phone number when that person
 * asks. Staff can never read her Logs: the server enforces that (see
 * supabase/migrations/…_support_admin.sql), and no answer here carries any.
 * Every action is written to the staff audit log on the server.
 */

export type SupportAdminFailure = "not-staff" | "not-found" | "offline" | "unknown";

export interface AccountLookup {
  userId: string;
  email: string;
  /** Null for an account that never finished signing up. */
  displayName: string | null;
  hasProfile: boolean;
  hasAppLockPin: boolean;
}

export type LookupOutcome =
  | { ok: true; account: AccountLookup | null }
  | { ok: false; failure: SupportAdminFailure };

export interface CircleMemberSummary {
  id: string;
  /** Null once removed: a removed Circle Member keeps nothing (issue #10). */
  name: string | null;
  channel: string | null;
  removed: boolean;
  /** Whether a phone number is still on file. The number itself never comes here. */
  hasPhone: boolean;
}

export type CircleMembersOutcome =
  | { ok: true; members: CircleMemberSummary[] }
  | { ok: false; failure: SupportAdminFailure };

export type PinResetOutcome =
  | { ok: true; hadPin: boolean }
  | { ok: false; failure: SupportAdminFailure };

export type RemoveCircleMemberOutcome =
  | { ok: true; alreadyRemoved: boolean }
  | { ok: false; failure: SupportAdminFailure };

/** The server, as the support admin screens see it: Supabase in the app. */
export interface SupportAdminServer {
  isStaff(): Promise<boolean>;
  lookup(email: string): Promise<LookupOutcome>;
  circleMembers(targetUserId: string): Promise<CircleMembersOutcome>;
  resetPin(targetUserId: string): Promise<PinResetOutcome>;
  removeCircleMember(targetUserId: string, circleMemberId: string): Promise<RemoveCircleMemberOutcome>;
}

/** The email a lookup asks about: trimmed and lower-cased, as accounts are stored. */
export function supportEmail(email: string): string {
  return email.trim().toLowerCase();
}
