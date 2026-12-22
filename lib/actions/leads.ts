"use server";

import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";

const input = z.object({ listingId: z.string().uuid(), kind: z.enum(["whatsapp", "call"]) });

/** Count a tap on WhatsApp or Call. Never fails the page: a lost count is better than a broken button. */
export async function logLead(raw: z.input<typeof input>): Promise<void> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return;
  const supabase = await createSupabaseServer();
  await supabase?.rpc("log_lead", { p_listing: parsed.data.listingId, p_kind: parsed.data.kind });
}
