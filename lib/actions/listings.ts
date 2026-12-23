"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { MAX_PHOTOS, MIN_PHOTOS } from "@/lib/options";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { TAGS } from "@/lib/data";
import { normalizePkMobile } from "@/lib/phone";
import {
  listingFields,
  newListing,
  photoRef,
  type PhotoRef,
  toErrorCode,
  type ListingErrorCode,
  type ListingFields,
  type NewListing,
} from "@/lib/validation";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; code: ListingErrorCode };

const fail = (code: ListingErrorCode) => ({ ok: false as const, code });

function refresh(id: string) {
  updateTag(TAGS.listings);
  updateTag(TAGS.listing(id));
}

/**
 * Create an ad. Photos are already in storage under {uid}/{listingId}/; this
 * records the ad and its photo rows. RLS and the listings_guard trigger
 * enforce ownership, NCP town rules, chassis checks and the review status.
 */
export async function createListing(input: NewListing): Promise<ActionResult<{ id: string; status: string; payOrder?: string }>> {
  const user = await getSessionUser();
  const supabase = await createSupabaseServer();
  if (!user || !supabase) return fail("NOT_SIGNED_IN");

  const parsed = newListing.safeParse(input);
  if (!parsed.success) return fail("INVALID");
  const { id, photos, whatsapp, ...fields } = parsed.data;
  const contact = normalizePkMobile(whatsapp);
  if (!contact) return fail("WHATSAPP_REQUIRED");

  const prefix = `${user.id}/${id}/`;
  const positions = new Set(photos.map((p) => p.position));
  if (
    positions.size !== photos.length ||
    !positions.has(0) ||
    photos.some((p) => !p.path.startsWith(prefix) || !p.thumb_path.startsWith(prefix))
  ) {
    return fail("INVALID");
  }

  // The same ad sent again (the first reply was lost on a weak connection): it is already there.
  const { data: existing } = await supabase.from("listings").select("id, status, fee_status").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (existing && existing.status !== "deleted") {
    refresh(id);
    let payOrder: string | undefined;
    if (existing.fee_status === "unpaid") {
      const { data: orderId } = await supabase.rpc("create_order", { p_product: "ad_fee", p_listing: id });
      if (typeof orderId === "string") payOrder = orderId;
    }
    return { ok: true, id, status: existing.status, payOrder };
  }

  // Remember the seller's WhatsApp number: buyers are sent there from the ad.
  const { error: contactError } = await supabase.from("profiles").update({ whatsapp: contact }).eq("id", user.id);
  if (contactError) return fail(toErrorCode(contactError));

  const { data, error } = await supabase
    .from("listings")
    .insert({ id, owner_id: user.id, ...fields })
    .select("id, status, fee_status")
    .single();
  if (error || !data) return fail(toErrorCode(error));

  const { error: photoError } = await supabase
    .from("listing_photos")
    .insert(photos.map((p) => ({ ...p, listing_id: id })));
  if (photoError) {
    // Don't leave a photo-less ad behind.
    await supabase.from("listings").update({ status: "deleted" }).eq("id", id);
    return fail("GENERIC");
  }

  refresh(id);
  // A new ad pays its fee before it can be reviewed: open the order so the seller can go straight to paying.
  // (If this fails, My ads offers a Pay button.)
  let payOrder: string | undefined;
  if (data.fee_status === "unpaid") {
    const { data: orderId } = await supabase.rpc("create_order", { p_product: "ad_fee", p_listing: id });
    if (typeof orderId === "string") payOrder = orderId;
  }
  return { ok: true, id: data.id, status: data.status, payOrder };
}

/** Edit an ad's details. A live ad from an unverified seller goes back to review. */
export async function updateListing(id: string, input: ListingFields): Promise<ActionResult<{ status: string }>> {
  const user = await getSessionUser();
  const supabase = await createSupabaseServer();
  if (!user || !supabase) return fail("NOT_SIGNED_IN");

  const parsed = listingFields.safeParse(input);
  if (!parsed.success) return fail("INVALID");

  const { data, error } = await supabase
    .from("listings")
    .update(parsed.data)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("status")
    .maybeSingle();
  if (error) return fail(toErrorCode(error));
  if (!data) return fail("NOT_FOUND");

  refresh(id);
  return { ok: true, status: data.status };
}

/** Owner marks an ad sold or deletes it. */
export async function setListingStatus(id: string, status: "sold" | "deleted"): Promise<ActionResult> {
  const user = await getSessionUser();
  const supabase = await createSupabaseServer();
  if (!user || !supabase) return fail("NOT_SIGNED_IN");
  if (status !== "sold" && status !== "deleted") return fail("INVALID");

  const { data, error } = await supabase
    .from("listings")
    .update({ status })
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) return fail(toErrorCode(error));
  if (!data) return fail("NOT_FOUND");

  refresh(id);
  return { ok: true };
}

/** Restart an ad's 60 days (free). Allowed when it has expired or has 7 days or less left. */
export async function renewListing(id: string): Promise<ActionResult> {
  const user = await getSessionUser();
  const supabase = await createSupabaseServer();
  if (!user || !supabase) return fail("NOT_SIGNED_IN");
  if (!z.uuid().safeParse(id).success) return fail("INVALID");

  const { error } = await supabase.rpc("renew_listing", { p_id: id });
  if (error) return fail(toErrorCode(error));

  refresh(id);
  return { ok: true };
}

/**
 * Replace an ad's photos (first one is the main photo). New files are already in
 * storage; files no longer used are removed. An unverified seller's live ad
 * goes back to review.
 */
export async function updatePhotos(id: string, input: PhotoRef[]): Promise<ActionResult<{ status: string }>> {
  const user = await getSessionUser();
  const supabase = await createSupabaseServer();
  if (!user || !supabase) return fail("NOT_SIGNED_IN");

  const parsed = z.array(photoRef).min(MIN_PHOTOS).max(MAX_PHOTOS).safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) return fail("INVALID");

  const { data: before } = await supabase.from("listing_photos").select("path, thumb_path").eq("listing_id", id);
  const { error } = await supabase.rpc("set_listing_photos", { p_listing: id, p_photos: parsed.data });
  if (error) return fail(error.message.includes("NOT_FOUND") ? "NOT_FOUND" : toErrorCode(error));

  const kept = new Set(parsed.data.flatMap((p) => [p.path, p.thumb_path]));
  const unused = (before ?? []).flatMap((p) => [p.path, p.thumb_path]).filter((path) => !kept.has(path));
  if (unused.length) await supabase.storage.from("listing-photos").remove(unused);

  const { data } = await supabase.from("listings").select("status").eq("id", id).maybeSingle();
  refresh(id);
  return { ok: true, status: data?.status ?? "pending" };
}
