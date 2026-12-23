"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { MAX_PHOTOS, MIN_PHOTOS } from "@/lib/options";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { TAGS } from "@/lib/data";
import { normalizePkMobile } from "@/lib/phone";
import { listingFields, requiredChassis, photoRef, toErrorCode, type ListingErrorCode } from "@/lib/validation";

export type AssistedResult =
  | { ok: true; id: string; token: string; phone: string; name: string }
  | { ok: false; code: ListingErrorCode };

const assistedListing = listingFields.extend({
  id: z.uuid(),
  chassis_no: requiredChassis,
  whatsapp: z.string().trim().min(10).max(20),
  sellerName: z.string().trim().min(1).max(80),
  photos: z.array(photoRef).min(MIN_PHOTOS).max(MAX_PHOTOS),
});

const fail = (code: ListingErrorCode) => ({ ok: false as const, code });

/**
 * Staff post an ad for a seller who sent the details on WhatsApp. The ad goes live under the staff member's
 * account with the seller's phone number as its contact, and a one-time claim link is made for the seller.
 */
export async function createAssistedListing(input: z.input<typeof assistedListing>): Promise<AssistedResult> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return fail("NOT_SIGNED_IN");
  if ((await supabase.rpc("is_moderator")).data !== true) return fail("NOT_FOUND");

  const parsed = assistedListing.safeParse(input);
  if (!parsed.success) return fail("INVALID");
  const { id, photos, whatsapp, sellerName, ...fields } = parsed.data;
  const phone = normalizePkMobile(whatsapp);
  if (!phone) return fail("WHATSAPP_REQUIRED");

  const prefix = `${user.id}/${id}/`;
  const positions = new Set(photos.map((p) => p.position));
  if (positions.size !== photos.length || !positions.has(0) || photos.some((p) => !p.path.startsWith(prefix) || !p.thumb_path.startsWith(prefix))) {
    return fail("INVALID");
  }

  const { error } = await supabase
    .from("listings")
    .insert({ id, owner_id: user.id, ...fields, status: "live", posted_by: user.id, contact_phone: phone });
  if (error) return fail(toErrorCode(error));

  const { error: photoError } = await supabase.from("listing_photos").insert(photos.map((p) => ({ ...p, listing_id: id })));
  if (photoError) {
    await supabase.from("listings").update({ status: "deleted" }).eq("id", id);
    return fail("GENERIC");
  }

  const { data: token, error: claimError } = await supabase.rpc("create_ad_claim", { p_listing: id, p_name: sellerName, p_phone: phone });
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(id));
  if (claimError || typeof token !== "string") return fail("GENERIC");
  return { ok: true, id, token, phone, name: sellerName };
}

/** A fresh claim link for an assisted ad that has not been claimed yet (the old links keep working until they expire). */
export async function newClaimLink(listingId: string, name: string, phone: string): Promise<{ ok: true; token: string } | { ok: false }> {
  const supabase = await createSupabaseServer();
  if (!supabase || !z.uuid().safeParse(listingId).success) return { ok: false };
  const { data, error } = await supabase.rpc("create_ad_claim", { p_listing: listingId, p_name: name.slice(0, 80), p_phone: phone || null });
  return error || typeof data !== "string" ? { ok: false } : { ok: true, token: data };
}

/** The seller opens a claim link and takes over the ad. */
export async function claimListing(token: string): Promise<{ ok: true; id: string } | { ok: false; code: "NOT_SIGNED_IN" | "CLAIM_INVALID" | "AD_LIMIT" | "BANNED" | "GENERIC" }> {
  const [user, supabase] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !supabase) return { ok: false, code: "NOT_SIGNED_IN" };
  if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false, code: "CLAIM_INVALID" };
  const { data, error } = await supabase.rpc("claim_listing", { p_token: token });
  if (error || typeof data !== "string") {
    const code = (["CLAIM_INVALID", "AD_LIMIT", "BANNED"] as const).find((c) => error?.message?.includes(c));
    return { ok: false, code: code ?? "GENERIC" };
  }
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(data));
  return { ok: true, id: data };
}
