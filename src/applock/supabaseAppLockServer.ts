import { z } from "zod";
import { backend } from "../backend/backend.ts";
import type { AppLockFailure, AppLockOutcome, AppLockServer } from "./appLock.ts";

/**
 * App Lock's view of Supabase (supabase/migrations/…_app_lock.sql): the PIN
 * is checked there, against a slow hash, with lockout after a few tries.
 * A modified app gets the same answers and the same lockout.
 */

export interface RpcReply {
  data: unknown;
  error: { hint?: string | null; message: string } | null;
}

export type RpcFn = (name: string, args: Record<string, unknown>) => Promise<RpcReply>;

const StatusAnswer = z.object({
  has_pin: z.boolean(),
  device_known: z.boolean(),
  unlocked: z.boolean(),
  locked: z.boolean(),
  attempts_remaining: z.number(),
  locked_until: z.string().nullable(),
});

const VerifyAnswer = z.object({
  ok: z.boolean(),
  has_pin: z.boolean(),
  locked: z.boolean(),
  attempts_remaining: z.number(),
  locked_until: z.string().nullable(),
});

function failureFromHint(hint: string | null | undefined): AppLockFailure {
  switch (hint) {
    case "invalid_pin": return "invalid-pin";
    case "pin_already_set": return "pin-already-set";
    case "no_pin_set": return "no-pin";
    case "wrong_pin": return "wrong-pin";
    case "pin_locked": return "locked";
    default: return "unknown";
  }
}

const offline = (): AppLockOutcome => ({ ok: false, failure: "offline" });

export function createAppLockServer(rpc: RpcFn): AppLockServer {
  /** Runs one RPC; a thrown fetch is offline, an error reply keeps its hint. */
  async function call(
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ reply: RpcReply } | { outcome: AppLockOutcome }> {
    try {
      const reply = await rpc(name, args);
      if (reply.error) return { outcome: { ok: false, failure: failureFromHint(reply.error.hint) } };
      return { reply };
    } catch {
      return { outcome: offline() };
    }
  }

  return {
    async status(deviceId) {
      // A status that cannot be read throws, so the manager can fall back
      // to its on-phone cache rather than claim an answer it never got.
      const { data, error } = await rpc("app_lock_status", { p_device_id: deviceId });
      if (error) throw new Error(error.message);
      const status = StatusAnswer.parse(data);
      return {
        hasPin: status.has_pin,
        deviceKnown: status.device_known,
        unlocked: status.unlocked,
        locked: status.locked,
        attemptsRemaining: status.attempts_remaining,
        lockedUntil: status.locked_until,
      };
    },

    async verify(deviceId, pin) {
      const called = await call("verify_app_lock_pin", { p_pin: pin, p_device_id: deviceId });
      if ("outcome" in called) return called.outcome;
      const answer = VerifyAnswer.parse(called.reply.data);
      if (answer.ok) return { ok: true };
      if (!answer.has_pin) return { ok: false, failure: "no-pin", attemptsRemaining: answer.attempts_remaining };
      return {
        ok: false,
        failure: answer.locked ? "locked" : "wrong-pin",
        attemptsRemaining: answer.attempts_remaining,
        lockedUntil: answer.locked_until,
      };
    },

    async setPin(deviceId, pin) {
      const called = await call("set_app_lock_pin", { p_pin: pin, p_device_id: deviceId });
      return "outcome" in called ? called.outcome : { ok: true };
    },

    async changePin(deviceId, currentPin, newPin) {
      const called = await call("change_app_lock_pin", {
        p_current_pin: currentPin, p_new_pin: newPin, p_device_id: deviceId,
      });
      return "outcome" in called ? called.outcome : { ok: true };
    },

    async removePin(deviceId, currentPin) {
      const called = await call("remove_app_lock_pin", { p_current_pin: currentPin, p_device_id: deviceId });
      return "outcome" in called ? called.outcome : { ok: true };
    },
  };
}

export const supabaseAppLockServer: AppLockServer = createAppLockServer(async (name, args) => {
  const reply = (await backend().rpc(name, args)) as RpcReply;
  return reply;
});
