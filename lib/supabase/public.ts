import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * Anonymous, cookie-free Supabase client for public data. Safe to use inside
 * "use cache" functions because it never reads the request.
 */
export function createSupabasePublic() {
  const env = supabaseEnv();
  if (!env) return null;
  return createClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
