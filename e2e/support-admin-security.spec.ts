import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { makeStaff, newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// Support admin on the server (issue #19): these talk to local Supabase the
// way a modified app could, with only the public anon key (plus the local
// service role to grant staff, as the dashboard SQL would). Staff are
// checked in the database, never by the UI: normal Users and signed-out
// visitors are refused by every admin function, staff can select no Logs
// at all, and every staff action leaves an audit record.

test.describe.configure({ mode: "serial" });

const DEVICE = "test-device-admin";

async function addLog(account: TestAccount) {
  return account.client.from("logs").insert({
    id: randomUUID(), date: "2020-01-06", flow: "medium", updated_at: "2026-12-10T09:00:00Z",
  });
}

async function addCircleMember(account: TestAccount) {
  const id = randomUUID();
  const { error } = await account.client.from("circle_members").insert({
    id, name: "Mum", phone: "+2348031234567", channel: "sms", wording: {}, heads_up: false,
    removed: false, updated_at: "2026-12-10T09:00:00Z",
  });
  expect(error).toBeNull();
  return id;
}

interface LookupAnswer {
  user_id: string;
  email: string;
  display_name: string | null;
  has_profile: boolean;
  has_app_lock_pin: boolean;
}

test("staff cannot select any Logs, even their own, and the staff table itself is sealed", async () => {
  const staff = await signedUp("admin-logs-staff", "Staff");
  const target = await signedUp("admin-logs-target", "Target");
  // Both accounts have a Log before the staff role is granted.
  expect((await addLog(staff)).error).toBeNull();
  expect((await addLog(target)).error).toBeNull();
  expect((await staff.client.from("logs").select("date")).data).toEqual([{ date: "2020-01-06" }]);

  await makeStaff(staff);

  // The staff account now reads no Logs at all: not its own, not anyone's.
  const own = await staff.client.from("logs").select("*");
  expect(own.data).toEqual([]);
  const theirs = await staff.client.from("logs").select("*").eq("user_id", target.userId);
  expect(theirs.data).toEqual([]);
  // Writing Logs is refused for staff too.
  expect((await addLog(staff)).error?.code).toBe("42501");
  // And staff cannot read the target's Profile directly — only via the lookup RPC.
  expect((await staff.client.from("profiles").select("*").eq("user_id", target.userId)).data).toEqual([]);
  // The staff table answers nobody through the API.
  const sealed = await staff.client.from("support_staff").select("*");
  expect(sealed.error?.code).toBe("42501");
  expect(sealed.data).toBeNull();
});

test("normal Users and signed-out visitors cannot use any admin function", async () => {
  const user = await signedUp("admin-refused-user", "User");
  const target = await signedUp("admin-refused-target", "Target");

  expect((await user.client.rpc("admin_is_staff")).data).toBe(false);
  for (const [fn, args] of [
    ["admin_lookup_account", { p_email: target.email }],
    ["admin_reset_pin", { p_target_user_id: target.userId }],
    ["admin_circle_members", { p_target_user_id: target.userId }],
    ["admin_remove_circle_member", { p_target_user_id: target.userId, p_circle_member_id: randomUUID() }],
  ] as const) {
    const result = await user.client.rpc(fn, args);
    expect(result.error?.code, fn).toBe("42501");
  }

  const outsider = newClient();
  const anonLookup = await outsider.rpc("admin_lookup_account", { p_email: target.email });
  expect(anonLookup.error?.code).toBe("42501");
});

test("staff look up an account by email, case-insensitively, and the lookup is audited", async () => {
  const staff = await signedUp("admin-lookup-staff", "Staff");
  const target = await signedUp("admin-lookup-target", "Ada");
  await makeStaff(staff);

  const found = await staff.client.rpc("admin_lookup_account", { p_email: ` ${target.email.toUpperCase()} ` });
  expect(found.error).toBeNull();
  expect(found.data as LookupAnswer).toMatchObject({
    user_id: target.userId, email: target.email, display_name: "Ada", has_profile: true, has_app_lock_pin: false,
  });

  const missing = await staff.client.rpc("admin_lookup_account", { p_email: "nobody-admin@example.com" });
  expect(missing.error).toBeNull();
  expect(missing.data).toBeNull();

  const audit = await staff.client
    .from("staff_audit")
    .select("staff_user_id, action, target_user_id, circle_member_id, created_at")
    .order("created_at")
    .overrideTypes<Array<{
      staff_user_id: string;
      action: string;
      target_user_id: string | null;
      circle_member_id: string | null;
      created_at: string;
    }>, { merge: false }>();
  expect(audit.error).toBeNull();
  expect(audit.data?.map((row) => row.action)).toEqual(["lookup", "lookup"]);
  expect(audit.data?.[0]).toMatchObject({ staff_user_id: staff.userId, target_user_id: target.userId });
  expect(audit.data?.[0]?.created_at).toBeTruthy();
  // A lookup of nobody is recorded too, with no account attached.
  expect(audit.data?.[1]?.target_user_id).toBeNull();
});

test("a staff PIN reset clears the PIN and its lockout, and is audited", async () => {
  const staff = await signedUp("admin-pin-staff", "Staff");
  const target = await signedUp("admin-pin-target", "Bisi");
  await makeStaff(staff);

  const set = await target.client.rpc("set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE });
  expect(set.error).toBeNull();
  for (let attempt = 0; attempt < 5; attempt++) {
    await target.client.rpc("verify_app_lock_pin", { p_pin: "9999", p_device_id: DEVICE });
  }
  const locked = await target.client.rpc("app_lock_status", { p_device_id: DEVICE });
  expect(locked.data).toMatchObject({ has_pin: true, locked: true });

  const reset = await staff.client.rpc("admin_reset_pin", { p_target_user_id: target.userId });
  expect(reset.error).toBeNull();
  expect(reset.data).toMatchObject({ ok: true, had_pin: true });

  const cleared = await target.client.rpc("app_lock_status", { p_device_id: DEVICE });
  expect(cleared.data).toMatchObject({ has_pin: false, locked: false, attempts_remaining: 5 });

  // She can set a fresh PIN herself afterwards.
  const again = await target.client.rpc("set_app_lock_pin", { p_pin: "2468", p_device_id: DEVICE });
  expect(again.error).toBeNull();

  const audit = await staff.client.from("staff_audit").select("action, target_user_id").eq("action", "pin_reset");
  expect(audit.data).toEqual([{ action: "pin_reset", target_user_id: target.userId }]);
});

test("staff remove a Circle Member's number, the User sees it gone, and it is audited", async () => {
  const staff = await signedUp("admin-circle-staff", "Staff");
  const target = await signedUp("admin-circle-target", "Chi");
  await makeStaff(staff);
  const memberId = await addCircleMember(target);

  const listed = await staff.client.rpc("admin_circle_members", { p_target_user_id: target.userId });
  expect(listed.error).toBeNull();
  expect(listed.data).toEqual([{
    circle_member_id: memberId, member_name: "Mum", member_channel: "sms", member_removed: false, has_phone: true,
  }]);
  // No phone number value ever comes back to staff.
  expect(JSON.stringify(listed.data)).not.toContain("+2348031234567");

  const removed = await staff.client.rpc("admin_remove_circle_member", {
    p_target_user_id: target.userId, p_circle_member_id: memberId,
  });
  expect(removed.error).toBeNull();
  expect(removed.data).toMatchObject({ ok: true, already_removed: false });

  const stored = await target.client
    .from("circle_members")
    .select("name, phone, channel, removed")
    .eq("id", memberId)
    .single();
  expect(stored.data).toEqual({ name: null, phone: null, channel: null, removed: true });

  const relisted = await staff.client.rpc("admin_circle_members", { p_target_user_id: target.userId });
  expect(relisted.data).toEqual([{
    circle_member_id: memberId, member_name: null, member_channel: null, member_removed: true, has_phone: false,
  }]);

  const audit = await staff.client
    .from("staff_audit")
    .select("action, target_user_id, circle_member_id")
    .eq("action", "circle_member_remove");
  expect(audit.data).toEqual([{ action: "circle_member_remove", target_user_id: target.userId, circle_member_id: memberId }]);
});

test("a Circle Member of another account cannot be removed through staff", async () => {
  const staff = await signedUp("admin-circle2-staff", "Staff");
  const target = await signedUp("admin-circle2-target", "Dayo");
  await makeStaff(staff);
  const memberId = await addCircleMember(target);

  // Right member, wrong account: there is no such Circle Member for that User.
  const wrong = await staff.client.rpc("admin_remove_circle_member", {
    p_target_user_id: staff.userId, p_circle_member_id: memberId,
  });
  expect(wrong.error?.hint).toBe("circle_member_not_found");

  const stored = await target.client.from("circle_members").select("phone").eq("id", memberId).single();
  expect(stored.data).toEqual({ phone: "+2348031234567" });
});

test("audit records are each staff member's own, and nobody can write them directly", async () => {
  const staffA = await signedUp("admin-audit-a", "Staff A");
  const staffB = await signedUp("admin-audit-b", "Staff B");
  const target = await signedUp("admin-audit-target", "Efe");
  await makeStaff(staffA);
  await makeStaff(staffB);

  await staffA.client.rpc("admin_lookup_account", { p_email: target.email });

  const mine = await staffA.client.from("staff_audit").select("action");
  expect(mine.data).toEqual([{ action: "lookup" }]);
  // Another staff member does not see staff A's record.
  expect((await staffB.client.from("staff_audit").select("*")).data).toEqual([]);
  // Nor does a normal User.
  expect((await target.client.from("staff_audit").select("*")).data).toEqual([]);

  const forged = await staffA.client.from("staff_audit").insert({
    staff_user_id: staffA.userId, action: "lookup", target_user_id: target.userId,
  });
  expect(forged.error?.code).toBe("42501");
  const erased = await staffA.client.from("staff_audit").delete().eq("staff_user_id", staffA.userId);
  expect(erased.error?.code).toBe("42501");
});
