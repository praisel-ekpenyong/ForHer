import { loadEnv } from "vite";

// The e2e build talks to the local Supabase stack. Fail early, with the fix,
// when it isn't running.
export default async function globalSetup(): Promise<void> {
  const env = loadEnv("e2e", process.cwd(), "VITE_");
  const url = env["VITE_SUPABASE_URL"];
  const anonKey = env["VITE_SUPABASE_ANON_KEY"];
  if (!url || !anonKey) throw new Error(".env.e2e must set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY");

  const healthy = await fetch(`${url}/auth/v1/health`, { headers: { apikey: anonKey } })
    .then((response) => response.ok)
    .catch(() => false);
  if (!healthy) throw new Error(`Local Supabase is not reachable at ${url}. Start it with: pnpm db:start`);
}
