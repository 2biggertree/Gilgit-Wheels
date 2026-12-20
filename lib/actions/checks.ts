"use server";

import { z } from "zod";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";

export type CheckErrorCode = "NOT_SIGNED_IN" | "BANNED" | "INVALID" | "NOT_FOUND" | "OWN_AD" | "TOO_MANY_ORDERS" | "GENERIC";
export type CheckResult = { ok: true; orderId: string } | { ok: false; code: CheckErrorCode };

const CODES: CheckErrorCode[] = ["BANNED", "INVALID", "NOT_FOUND", "OWN_AD", "TOO_MANY_ORDERS"];

const request = z.object({
  listingId: z.string().uuid(),
  kind: z.enum(["inspection", "paperwork"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.enum(["morning", "afternoon", "evening"]),
  note: z.string().max(300).optional(),
});

/** Ask for an inspection or paperwork check on someone's ad. Returns the order to pay; the price is set by the database. */
export async function requestCheck(input: z.input<typeof request>): Promise<CheckResult> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "NOT_SIGNED_IN" };
  const parsed = request.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID" };
  const { listingId, kind, date, time, note } = parsed.data;
  const { data, error } = await supabase.rpc("request_check", {
    p_listing: listingId, p_kind: kind, p_date: date, p_time: time, p_note: note?.trim() || null,
  });
  if (error || typeof data !== "string") return { ok: false, code: CODES.find((c) => error?.message?.includes(c)) ?? "GENERIC" };
  return { ok: true, orderId: data };
}
