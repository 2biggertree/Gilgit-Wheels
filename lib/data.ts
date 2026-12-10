import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublic } from "./supabase/public";
import type { ListingPhoto, PublicListing, ReferenceData } from "./types";

/** Cache tags. Server actions call updateTag() with these after writes. */
export const TAGS = {
  reference: "reference",
  listings: "listings",
  listing: (id: string) => `listing:${id}`,
};

const EMPTY_REFERENCE: ReferenceData = { districts: [], towns: [], makes: [], models: [], paperwork: [] };

/** Towns, makes, models and paperwork statuses. Changes rarely. */
export async function getReferenceData(): Promise<ReferenceData> {
  "use cache";
  cacheTag(TAGS.reference);
  cacheLife("hours");

  const db = createSupabasePublic();
  if (!db) return EMPTY_REFERENCE;
  const [districts, towns, makes, models, paperwork] = await Promise.all([
    db.from("districts").select("id, slug, name_en, name_ur, region").order("region").order("name_en"),
    db.from("towns").select("id, district_id, slug, name_en, name_ur").order("name_en"),
    db.from("makes").select("id, slug, name").order("name"),
    db.from("models").select("id, make_id, slug, name, is_ncp_common").order("name"),
    db.from("paperwork_statuses").select("*").order("sort"),
  ]);
  const failed = [districts, towns, makes, models, paperwork].find((r) => r.error);
  if (failed) throw failed.error;
  return {
    districts: districts.data ?? [],
    towns: towns.data ?? [],
    makes: makes.data ?? [],
    models: models.data ?? [],
    paperwork: paperwork.data ?? [],
  };
}

const CARD_FIELDS =
  "id, make_name, model_name, variant, year, mileage_km, price_pkr, negotiable, town_en, town_ur, " +
  "paperwork_status, paperwork_en, paperwork_ur, is_ncp, cover_thumb, status, seller_type, dealer_verified, published_at";

export type ListingCardData = Pick<
  PublicListing,
  | "id" | "make_name" | "model_name" | "variant" | "year" | "mileage_km" | "price_pkr" | "negotiable"
  | "town_en" | "town_ur" | "paperwork_status" | "paperwork_en" | "paperwork_ur" | "is_ncp"
  | "cover_thumb" | "status" | "seller_type" | "dealer_verified" | "published_at"
>;

/** Newest live ads for the home page. */
export async function getLatestListings(limit = 12): Promise<ListingCardData[]> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db) return [];
  const { data, error } = await db
    .from("listings_public")
    .select(CARD_FIELDS)
    .eq("status", "live")
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as ListingCardData[];
}

/** One public ad (live or sold) with its photos, or null. */
export async function getPublicListing(
  id: string,
): Promise<{ listing: PublicListing; photos: ListingPhoto[] } | null> {
  "use cache";
  cacheTag(TAGS.listing(id));
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [listing, photos] = await Promise.all([
    db.from("listings_public").select("*").eq("id", id).maybeSingle(),
    db.from("listing_photos").select("position, path, thumb_path, width, height").eq("listing_id", id).order("position"),
  ]);
  if (listing.error) throw listing.error;
  if (!listing.data) return null;
  return { listing: listing.data as PublicListing, photos: photos.data ?? [] };
}
