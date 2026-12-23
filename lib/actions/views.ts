"use server";

import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";

/** Count one view of an ad for the seller's numbers. Nothing about the visitor is stored. */
export async function logView(listingId: string): Promise<void> {
  if (!z.uuid().safeParse(listingId).success) return;
  const supabase = await createSupabaseServer();
  await supabase?.rpc("log_view", { p_listing: listingId });
}
