"use server";

import { updateTag } from "next/cache";
import { TAGS } from "@/lib/data";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { REPORT_REASONS } from "@/lib/report-reasons";

const input = z.object({
  listingId: z.string().uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional(),
});

export type ReportResult = { ok: true } | { ok: false; code: "INVALID" | "REPORT_RATE_LIMIT" | "REPORT_DUPLICATE" | "GENERIC" };

/** Anyone can report a live ad. Abuse is limited per hashed IP in the database (reports_limits). */
export async function reportListing(data: z.input<typeof input>): Promise<ReportResult> {
  const parsed = input.safeParse(data);
  if (!parsed.success) return { ok: false, code: "INVALID" };
  const supabase = await createSupabaseServer();
  if (!supabase) return { ok: false, code: "GENERIC" };

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const salt = process.env.REPORT_SALT ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "gw";
  const ipHash = createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);

  const { error } = await supabase.from("reports").insert({
    listing_id: parsed.data.listingId,
    reason: parsed.data.reason,
    details: parsed.data.details || null,
    ip_hash: ipHash,
  });
  if (!error) {
    // The third open report hides the ad: drop the cached copies so it goes at once.
    updateTag(TAGS.listings);
    updateTag(TAGS.listing(parsed.data.listingId));
    return { ok: true };
  }
  if (error.message.includes("REPORT_RATE_LIMIT")) return { ok: false, code: "REPORT_RATE_LIMIT" };
  if (error.message.includes("REPORT_DUPLICATE")) return { ok: false, code: "REPORT_DUPLICATE" };
  return { ok: false, code: "GENERIC" };
}
