import { z } from "zod";
import { backend } from "../backend/backend.ts";
import type { ServerLockStatus } from "./decision.ts";

/**
 * App Lock on the server (supabase/migrations/…_app_lock.sql; ADR-0009).
 * Her PIN is only ever checked there. Screens go through these, never to
 * Supabase directly. A PIN is sent once, as the call's argument, and never
 * logged, stored or put into an error.
 */

const Status = z.object({
  pin_set: z.boolean(),
  session_trusted: z.boolean(),
  retry_after_seconds: z.number().int().min(0),
});

const Answer = z.discriminatedUnion("result", [
  z.object({ result: z.literal("ok") }),
  z.object({ result: z.literal("wrong"), retry_after_seconds: z.number().int().min(0) }),
  z.object({ result: z.literal("locked"), retry_after_seconds: z.number().int().min(0) }),
  z.object({ result: z.literal("invalid") }),
  z.object({ result: z.literal("no-pin") }),
]);

export type PinOutcome =
  | { ok: true }
  | { ok: false; failure: "wrong" | "locked"; retryAfterSeconds: number }
  | { ok: false; failure: "invalid" | "no-pin" | "offline" | "unknown" };

/** This session's lock status, or "unreachable" if the server can't be asked. */
export async function fetchLockStatus(): Promise<ServerLockStatus | "unreachable"> {
  try {
    const result = await backend().rpc("app_lock_status");
    if (result.error) return "unreachable";
    const data: unknown = result.data;
    const status = Status.parse(data);
    return { pinSet: status.pin_set, sessionTrusted: status.session_trusted, retryAfterSeconds: status.retry_after_seconds };
  } catch {
    return "unreachable";
  }
}

async function call(fn: "verify_pin" | "set_pin" | "remove_pin", args: Record<string, string | null>): Promise<PinOutcome> {
  try {
    const result = await backend().rpc(fn, args);
    // The error is dropped, not shown or logged: it is about the call, which carried her PIN.
    if (result.error) return { ok: false, failure: result.error.message.includes("Failed to fetch") ? "offline" : "unknown" };
    const data: unknown = result.data;
    const answer = Answer.safeParse(data);
    if (!answer.success) return { ok: false, failure: "unknown" };
    switch (answer.data.result) {
      case "ok":
        return { ok: true };
      case "wrong":
      case "locked":
        return { ok: false, failure: answer.data.result, retryAfterSeconds: answer.data.retry_after_seconds };
      default:
        return { ok: false, failure: answer.data.result };
    }
  } catch {
    return { ok: false, failure: "offline" };
  }
}

/** Unlocks this session with her PIN. */
export function verifyPin(pin: string): Promise<PinOutcome> {
  return call("verify_pin", { pin });
}

/** Sets her first PIN (`currentPin` null), or changes it. */
export function setPin(newPin: string, currentPin: string | null): Promise<PinOutcome> {
  return call("set_pin", { new_pin: newPin, current_pin: currentPin });
}

/** Removes her PIN, after checking it. */
export function removePin(currentPin: string): Promise<PinOutcome> {
  return call("remove_pin", { current_pin: currentPin });
}
