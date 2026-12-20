import "server-only";
import { notFound } from "next/navigation";
import { createSupabaseServer } from "./supabase/server";

export type StaffRole = "admin" | "moderator" | null;

/** The signed-in user's staff role, asked of the database (it also treats banned staff as nobody). */
export async function getStaffRole(): Promise<StaffRole> {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  if ((await supabase.rpc("is_admin")).data === true) return "admin";
  if ((await supabase.rpc("is_moderator")).data === true) return "moderator";
  return null;
}

/** For admin-only pages: moderators get "not found". (The database refuses them anyway.) */
export async function requireAdmin() {
  if ((await getStaffRole()) !== "admin") notFound();
}
