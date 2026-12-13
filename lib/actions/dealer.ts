"use server";

import { randomBytes } from "node:crypto";
import { updateTag } from "next/cache";
import { z } from "zod";
import { TAGS } from "@/lib/data";
import { normalizePkMobile } from "@/lib/phone";
import { dealerSlug } from "@/lib/slug";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";

const input = z.object({
  name: z.string().trim().min(2).max(80),
  townId: z.coerce.number().int().positive(),
  whatsapp: z.string().max(20),
  address: z.string().trim().max(160),
});

export type DealerResult = { ok: true } | { ok: false; code: "name" | "town" | "whatsapp" | "generic" };

/** The signed-in user registers as a dealer. New dealers are always unverified (database rule). */
export async function becomeDealer(data: z.input<typeof input>): Promise<DealerResult> {
  const parsed = input.safeParse(data);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { ok: false, code: field === "name" ? "name" : field === "townId" ? "town" : "generic" };
  }
  const whatsapp = normalizePkMobile(parsed.data.whatsapp);
  if (!whatsapp) return { ok: false, code: "whatsapp" };

  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "generic" };

  const { error } = await supabase.from("dealers").insert({
    owner_id: user.id,
    name: parsed.data.name,
    slug: dealerSlug(parsed.data.name, randomBytes(3).toString("hex")),
    town_id: parsed.data.townId,
    whatsapp,
    address: parsed.data.address || null,
  });
  // 23505 on owner_id: this account is already a dealer (e.g. a double tap).
  if (error && !(error.code === "23505" && error.message.includes("owner_id"))) return { ok: false, code: "generic" };
  updateTag(TAGS.listings);
  return { ok: true };
}
