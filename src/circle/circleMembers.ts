import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { db } from "../store/db.ts";
import { editTime, localChanges } from "../store/localChanges.ts";
import type { Channel } from "./links.ts";
import type { NigerianMobile } from "./phone.ts";
import type { Wording } from "./wording.ts";

/**
 * Her Support Circle on this phone (spec, module 2; issue #10). Written here
 * first; every change also goes to the Circle Member outbox for src/sync to
 * push, so her Support Circle follows her to a new phone. Removing a Circle
 * Member is silent: nothing is sent to them.
 */
export interface CircleMemberDetails {
  name: string;
  phone: NigerianMobile;
  channel: Channel;
  /** Her own wording for some message kinds; the usual wording for the rest. */
  wording: Wording;
  /** Whether they get a Circle Heads-up before her Period Window. Off unless she turns it on. */
  headsUp: boolean;
}

export interface CircleMember extends CircleMemberDetails {
  /** Made on the phone that added them, so it is the same on every phone. */
  id: string;
  updatedAt: string;
}

const byName = (a: CircleMember, b: CircleMember) => a.name.localeCompare(b.name);

export async function loadCircleMembers(): Promise<CircleMember[]> {
  return (await db.circleMembers.toArray()).sort(byName);
}

/**
 * Adds a Circle Member (`id` null) or changes one, and returns their id.
 * `now` is when she made the change.
 */
export async function saveCircleMember(id: string | null, details: CircleMemberDetails, now: Date): Promise<string> {
  const memberId = id ?? crypto.randomUUID();
  await db.transaction("rw", db.circleMembers, db.circleOutbox, db.eventOutbox, async () => {
    const stored = await db.circleMembers.get(memberId);
    const updatedAt = editTime(now, stored?.updatedAt);
    await db.circleMembers.put({ id: memberId, ...details, updatedAt });
    await db.circleOutbox.put({ id: memberId, details, updatedAt });
    // Pilot event (issue #20), in the same transaction: added, not changed.
    if (id === null) {
      await db.eventOutbox.put({ id: crypto.randomUUID(), eventName: "circle-member-added", occurredAt: updatedAt });
    }
  });
  localChanges.dispatchEvent(new Event("change"));
  return memberId;
}

/** Takes a Circle Member out of her Support Circle, silently. `now` is when she did it. */
export async function removeCircleMember(id: string, now: Date): Promise<void> {
  await db.transaction("rw", db.circleMembers, db.circleOutbox, async () => {
    const stored = await db.circleMembers.get(id);
    await db.circleMembers.delete(id);
    await db.circleOutbox.put({ id, details: null, updatedAt: editTime(now, stored?.updatedAt) });
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Her Circle Members, kept current as she or sync changes them; undefined until storage answers. */
export function useCircleMembers(): CircleMember[] | undefined {
  const [members, setMembers] = useState<CircleMember[]>();
  useEffect(() => {
    const subscription = liveQuery(loadCircleMembers).subscribe({
      next: setMembers,
      error: () => { setMembers([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);
  return members;
}
