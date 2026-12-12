import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers,
 * acting as the signed-in user (RLS applies). Reads cookies, so callers in
 * Server Components must sit behind a <Suspense> boundary.
 */
export async function createSupabaseServer() {
  // Read cookies first: it marks the caller as per-request, so pages are never
  // prerendered at build time, even when the Supabase settings are missing.
  const cookieStore = await cookies();
  const env = supabaseEnv();
  if (!env) return null;
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are read-only there.
          // proxy.ts refreshes the session cookie on every request instead.
        }
      },
    },
  });
}

/** The signed-in user's id and phone, or null. Verifies the JWT. */
export async function getSessionUser() {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, phone: (claims.phone as string | undefined) ?? null };
}
