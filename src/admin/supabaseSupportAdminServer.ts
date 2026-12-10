import { z } from "zod";
import { backend } from "../backend/backend.ts";
import { supportEmail, type SupportAdminFailure, type SupportAdminServer } from "./supportAdmin.ts";

/**
 * The support admin's view of Supabase (supabase/migrations/…_support_admin.sql):
 * dedicated staff accounts only, every action audited there. A modified app
 * gets the same refusals — "not-staff" reaches the screen, never the data.
 */

export interface RpcReply {
  data: unknown;
  error: { code?: string | null; hint?: string | null; message: string } | null;
}

export type RpcFn = (name: string, args: Record<string, unknown>) => Promise<RpcReply>;

const LookupAnswer = z.object({
  user_id: z.string(),
  email: z.string(),
  display_name: z.string().nullable(),
  has_profile: z.boolean(),
  has_app_lock_pin: z.boolean(),
});

const CircleMemberAnswer = z.object({
  circle_member_id: z.string(),
  member_name: z.string().nullable(),
  member_channel: z.string().nullable(),
  member_removed: z.boolean(),
  has_phone: z.boolean(),
});

const PinResetAnswer = z.object({ ok: z.boolean(), had_pin: z.boolean() });

const RemoveAnswer = z.object({ ok: z.boolean(), removed: z.boolean(), already_removed: z.boolean() });

function failureFromError(error: { code?: string | null; hint?: string | null }): SupportAdminFailure {
  if (error.code === "42501" || error.hint === "not_support_staff") return "not-staff";
  if (error.hint === "account_not_found" || error.hint === "circle_member_not_found") return "not-found";
  return "unknown";
}

export function createSupportAdminServer(rpc: RpcFn): SupportAdminServer {
  /** Runs one RPC; a thrown fetch is offline, an error reply keeps its hint. */
  async function call(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ reply: RpcReply } | { failure: SupportAdminFailure }> {
    try {
      const reply = await rpc(name, args);
      if (reply.error) return { failure: failureFromError(reply.error) };
      return { reply };
    } catch {
      return { failure: "offline" };
    }
  }

  return {
    async isStaff() {
      const called = await call("admin_is_staff", {});
      return "reply" in called && called.reply.data === true;
    },

    async lookup(email) {
      const called = await call("admin_lookup_account", { p_email: supportEmail(email) });
      if ("failure" in called) return { ok: false, failure: called.failure };
      if (called.reply.data === null) return { ok: true, account: null };
      const answer = LookupAnswer.parse(called.reply.data);
      return {
        ok: true,
        account: {
          userId: answer.user_id,
          email: answer.email,
          displayName: answer.display_name,
          hasProfile: answer.has_profile,
          hasAppLockPin: answer.has_app_lock_pin,
        },
      };
    },

    async circleMembers(targetUserId) {
      const called = await call("admin_circle_members", { p_target_user_id: targetUserId });
      if ("failure" in called) return { ok: false, failure: called.failure };
      const members = z.array(CircleMemberAnswer).parse(called.reply.data);
      return {
        ok: true,
        members: members.map((member) => ({
          id: member.circle_member_id,
          name: member.member_name,
          channel: member.member_channel,
          removed: member.member_removed,
          hasPhone: member.has_phone,
        })),
      };
    },

    async resetPin(targetUserId) {
      const called = await call("admin_reset_pin", { p_target_user_id: targetUserId });
      if ("failure" in called) return { ok: false, failure: called.failure };
      const answer = PinResetAnswer.parse(called.reply.data);
      return { ok: true, hadPin: answer.had_pin };
    },

    async removeCircleMember(targetUserId, circleMemberId) {
      const called = await call("admin_remove_circle_member", {
        p_target_user_id: targetUserId,
        p_circle_member_id: circleMemberId,
      });
      if ("failure" in called) return { ok: false, failure: called.failure };
      const answer = RemoveAnswer.parse(called.reply.data);
      return { ok: true, alreadyRemoved: answer.already_removed };
    },
  };
}

export const supabaseSupportAdminServer: SupportAdminServer = createSupportAdminServer(async (name, args) => {
  return (await backend().rpc(name, args)) as RpcReply;
});
