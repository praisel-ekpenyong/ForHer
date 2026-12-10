import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const BackendConfig = z.object({
  url: z.url(),
  anonKey: z.string().min(1),
});

const config = BackendConfig.safeParse({
  url: import.meta.env.VITE_SUPABASE_URL,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
});

/**
 * Whether this build talks to a server. PR previews deliberately don't
 * (.github/workflows/deploy.yml), so screens that need one say so instead of
 * failing.
 */
export const backendConfigured = config.success;

let client: SupabaseClient | undefined;

/**
 * The Supabase client (ADR-0006). Created on first use, so screens that never
 * talk to the server, such as Comfort Mode offline, never need it configured.
 * Check `backendConfigured` first: this throws in a build without a backend.
 */
export function backend(): SupabaseClient {
  if (!client) {
    const { url, anonKey } = BackendConfig.parse(config.success ? config.data : {});
    client = createClient(url, anonKey);
  }
  return client;
}

const REACH_TIMEOUT_MS = 8_000;

/** Whether the server answers right now. */
export async function serverReachable(): Promise<boolean> {
  if (!config.success) return false;
  try {
    const response = await fetch(`${config.data.url}/auth/v1/health`, {
      headers: { apikey: config.data.anonKey },
      signal: AbortSignal.timeout(REACH_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
