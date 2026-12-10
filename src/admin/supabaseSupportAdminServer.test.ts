import { describe, expect, it } from "vitest";
import { createSupportAdminServer, type RpcFn } from "./supabaseSupportAdminServer.ts";

function serverReplying(reply: {
  data?: unknown;
  error?: { code?: string | null; hint?: string | null; message: string } | null;
}): RpcFn {
  return () => Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null });
}

const account = {
  user_id: "target-user-id",
  email: "ada@example.com",
  display_name: "Ada",
  has_profile: true,
  has_app_lock_pin: true,
};

describe("Supabase support admin server mapping", () => {
  it("reads a looked-up account the server found by email", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const rpc: RpcFn = (name, args) => {
      calls.push({ name, args });
      return Promise.resolve({ data: account, error: null });
    };
    const server = createSupportAdminServer(rpc);

    await expect(server.lookup("  Ada@Example.COM ")).resolves.toEqual({
      ok: true,
      account: {
        userId: "target-user-id",
        email: "ada@example.com",
        displayName: "Ada",
        hasProfile: true,
        hasAppLockPin: true,
      },
    });
    expect(calls).toEqual([{ name: "admin_lookup_account", args: { p_email: "ada@example.com" } }]);
  });

  it("says there is no account when the server finds none by that email", async () => {
    const server = createSupportAdminServer(serverReplying({ data: null }));

    await expect(server.lookup("nobody@example.com")).resolves.toEqual({ ok: true, account: null });
  });

  it("answers is-staff from the server, and false when it cannot be asked", async () => {
    await expect(createSupportAdminServer(serverReplying({ data: true })).isStaff()).resolves.toBe(true);
    await expect(createSupportAdminServer(serverReplying({ data: false })).isStaff()).resolves.toBe(false);

    const refused = createSupportAdminServer(serverReplying({
      error: { code: "42501", hint: "not_support_staff", message: "Support staff only" },
    }));
    await expect(refused.isStaff()).resolves.toBe(false);

    const dropped: RpcFn = () => Promise.reject(new Error("Failed to fetch"));
    await expect(createSupportAdminServer(dropped).isStaff()).resolves.toBe(false);
  });

  it("turns a staff refusal into not-staff, and a dropped connection into offline", async () => {
    const refused = createSupportAdminServer(serverReplying({
      error: { code: "42501", hint: "not_support_staff", message: "Support staff only" },
    }));
    await expect(refused.lookup("ada@example.com")).resolves.toEqual({ ok: false, failure: "not-staff" });

    const dropped: RpcFn = () => Promise.reject(new Error("Failed to fetch"));
    await expect(droppedReset(createSupportAdminServer(dropped))).resolves.toEqual({ ok: false, failure: "offline" });

    async function droppedReset(server: ReturnType<typeof createSupportAdminServer>) {
      return server.resetPin("target-user-id");
    }
  });

  it("reads the Circle Members the server lists for an account, with no numbers in them", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const rpc: RpcFn = (name, args) => {
      calls.push({ name, args });
      return Promise.resolve({
        data: [
          { circle_member_id: "member-1", member_name: "Mum", member_channel: "sms", member_removed: false, has_phone: true },
          { circle_member_id: "member-2", member_name: null, member_channel: null, member_removed: true, has_phone: false },
        ],
        error: null,
      });
    };
    const server = createSupportAdminServer(rpc);

    await expect(server.circleMembers("target-user-id")).resolves.toEqual({
      ok: true,
      members: [
        { id: "member-1", name: "Mum", channel: "sms", removed: false, hasPhone: true },
        { id: "member-2", name: null, channel: null, removed: true, hasPhone: false },
      ],
    });
    expect(calls).toEqual([{ name: "admin_circle_members", args: { p_target_user_id: "target-user-id" } }]);
  });

  it("reports whether a PIN reset removed a PIN that was set", async () => {
    const hadPin = createSupportAdminServer(serverReplying({ data: { ok: true, had_pin: true } }));
    await expect(hadPin.resetPin("target-user-id")).resolves.toEqual({ ok: true, hadPin: true });

    const noPin = createSupportAdminServer(serverReplying({ data: { ok: true, had_pin: false } }));
    await expect(noPin.resetPin("target-user-id")).resolves.toEqual({ ok: true, hadPin: false });

    const missing = createSupportAdminServer(serverReplying({
      error: { code: "22023", hint: "account_not_found", message: "No such account" },
    }));
    await expect(missing.resetPin("target-user-id")).resolves.toEqual({ ok: false, failure: "not-found" });
  });

  it("removes a Circle Member's number for a named account and member", async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const rpc: RpcFn = (name, args) => {
      calls.push({ name, args });
      return Promise.resolve({ data: { ok: true, removed: true, already_removed: false }, error: null });
    };
    const server = createSupportAdminServer(rpc);

    await expect(server.removeCircleMember("target-user-id", "member-1")).resolves.toEqual({
      ok: true,
      alreadyRemoved: false,
    });
    expect(calls).toEqual([{
      name: "admin_remove_circle_member",
      args: { p_target_user_id: "target-user-id", p_circle_member_id: "member-1" },
    }]);

    const missing = createSupportAdminServer(serverReplying({
      error: { code: "22023", hint: "circle_member_not_found", message: "No such Circle Member" },
    }));
    await expect(missing.removeCircleMember("target-user-id", "member-1")).resolves.toEqual({
      ok: false,
      failure: "not-found",
    });
  });
});
