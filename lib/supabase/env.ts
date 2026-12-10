/**
 * Public Supabase settings. Returns null when not configured so pages still
 * render (with sign-in disabled) before a Supabase project is connected.
 */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}
