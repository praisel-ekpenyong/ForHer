interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** "true" lets placeholder health content into this build (dev, e2e, PR previews). */
  readonly VITE_ALLOW_PLACEHOLDERS?: string;
  /** "true" offers "Continue with Google": set once the server has Google turned on. */
  readonly VITE_GOOGLE_SIGN_IN?: string;
  /** The VAPID public key for Web Push (issue #16): a public key, safe to ship; the matching private key lives only in the Edge Function's secrets. Absent means Period Prep notifications are unavailable in this build. */
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}
