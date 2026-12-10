import { backend, backendConfigured } from "../backend/backend.ts";
import type { PeriodPrepStore } from "./pushSubscription.ts";

/**
 * Period Prep's view of Supabase (issue #16): her row in
 * `push_subscriptions` and `period_prep_on` on her Profile, both protected
 * by row-level security to her own rows
 * (supabase/migrations/20261213000000_period_prep.sql). Every method
 * answers whether it worked; screens never talk to Supabase directly.
 * Kept apart from pushSubscription.ts so the e2e seams can fake the
 * registrar without pulling the backend client into their module graph.
 */
export const supabasePeriodPrepStore: PeriodPrepStore = {
  async saveSubscription(subscription) {
    if (!backendConfigured) return false;
    const { error } = await backend()
      .from("push_subscriptions")
      .upsert(
        { endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
        { onConflict: "user_id,endpoint" },
      );
    return !error;
  },

  async deleteSubscription(endpoint) {
    if (!backendConfigured) return false;
    const { error } = await backend().from("push_subscriptions").delete().eq("endpoint", endpoint);
    return !error;
  },

  async setPeriodPrepOn(on) {
    if (!backendConfigured) return false;
    const session = (await backend().auth.getSession()).data.session;
    if (!session) return false;
    const { data, error } = await backend()
      .from("profiles")
      .update({ period_prep_on: on })
      .eq("user_id", session.user.id)
      .select("user_id");
    return !error && data.length === 1;
  },
};
