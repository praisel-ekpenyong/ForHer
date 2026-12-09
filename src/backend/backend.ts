import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const BackendConfig = z.object({
  url: z.url(),
  anonKey: z.string().min(1),
});

let client: SupabaseClient | undefined;

/**
 * The Supabase client (ADR-0006). Created on first use, so screens that never
 * talk to the server, such as Comfort Mode offline, never need it configured.
 */
export function backend(): SupabaseClient {
  if (!client) {
    const config = BackendConfig.parse({
      url: import.meta.env.VITE_SUPABASE_URL,
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    });
    client = createClient(config.url, config.anonKey);
  }
  return client;
}
