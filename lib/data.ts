import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublic } from "./supabase/public";
import { PAGE_SIZE, safeTerm, type SearchFilters } from "./search";
import type { Dealer, ListingPhoto, PublicListing, ReferenceData } from "./types";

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
    db.from("models").select("id, make_id, slug, name, is_ncp_common, kind").order("name"),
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

export const CARD_FIELDS =
  "id, make_name, model_name, variant, year, mileage_km, price_pkr, negotiable, town_en, town_ur, " +
  "paperwork_status, paperwork_en, paperwork_ur, is_ncp, allowed_district_ids, cover_thumb, status, seller_type, dealer_verified, published_at, promo_rank";

export type ListingCardData = Pick<
  PublicListing,
  | "id" | "make_name" | "model_name" | "variant" | "year" | "mileage_km" | "price_pkr" | "negotiable"
  | "town_en" | "town_ur" | "paperwork_status" | "paperwork_en" | "paperwork_ur" | "is_ncp" | "allowed_district_ids"
  | "cover_thumb" | "status" | "seller_type" | "dealer_verified" | "published_at" | "promo_rank"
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

/** Ads with a running featured promotion, for the home page. */
export async function getFeaturedListings(limit = 6): Promise<ListingCardData[]> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db) return [];
  const { data, error } = await db
    .from("listings_public")
    .select(CARD_FIELDS)
    .eq("status", "live")
    .eq("promo_rank", 2)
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

const SORT_COLUMNS = {
  newest: ["published_at", false],
  price_asc: ["price_pkr", true],
  price_desc: ["price_pkr", false],
  year_desc: ["year", false],
  mileage_asc: ["mileage_km", true],
} as const;

/** One page of live ads matching the filters, plus the total count. Cached for a few minutes per filter set. */
export async function searchListings(f: SearchFilters): Promise<{ items: ListingCardData[]; total: number }> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db) return { items: [], total: 0 };

  let q = db.from("listings_public").select(CARD_FIELDS, { count: "exact" }).eq("status", "live");
  const term = f.q ? safeTerm(f.q) : "";
  if (term) q = q.or(`make_name.ilike.%${term}%,model_name.ilike.%${term}%,variant.ilike.%${term}%`);
  if (f.type === "bike") q = q.eq("body_type", "bike");
  if (f.type === "car") q = q.neq("body_type", "bike");
  if (f.make) q = q.eq("make_slug", f.make);
  if (f.model) q = q.eq("model_slug", f.model);
  if (f.yearMin) q = q.gte("year", f.yearMin);
  if (f.yearMax) q = q.lte("year", f.yearMax);
  if (f.priceMin != null) q = q.gte("price_pkr", f.priceMin * 100_000);
  if (f.priceMax != null) q = q.lte("price_pkr", f.priceMax * 100_000);
  if (f.town) q = q.eq("town_slug", f.town);
  else if (f.district) q = q.eq("district_slug", f.district);
  if (f.body) q = q.eq("body_type", f.body);
  if (f.fuel) q = q.eq("fuel", f.fuel);
  if (f.transmission) q = q.eq("transmission", f.transmission);
  if (f.paperwork) q = q.eq("paperwork_status", f.paperwork);
  if (f.seller) q = q.eq("seller_type", f.seller);
  if (f.since) q = q.gt("published_at", f.since);
  if (f.dealer) q = q.eq("dealer_slug", f.dealer);

  const [column, ascending] = SORT_COLUMNS[f.sort];
  const from = (f.page - 1) * PAGE_SIZE;
  // Paid promotions float to the top of the default order (featured first, then top placement).
  if (f.sort === "newest") q = q.order("promo_rank", { ascending: false });
  const { data, error, count } = await q
    .order(column, { ascending, nullsFirst: false })
    .order("id")
    .range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  return { items: (data ?? []) as unknown as ListingCardData[], total: count ?? 0 };
}

/** A dealer's public profile, or null. */
export async function getDealer(slug: string): Promise<Dealer | null> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db || !/^[a-z0-9-]{3,60}$/.test(slug)) return null;
  const { data, error } = await db
    .from("dealers")
    .select("id, slug, name, town_id, whatsapp, address, verified")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // The page is public only while the dealer has a running plan.
  const { count } = await db.from("active_dealers").select("dealer_id", { count: "exact", head: true }).eq("dealer_id", data.id);
  if (!count) return null;
  return { slug: data.slug, name: data.name, town_id: data.town_id, whatsapp: data.whatsapp, address: data.address, verified: data.verified } as Dealer;
}

/** Live ad ids and dealer slugs for sitemap.xml. */
export async function getSitemapData(): Promise<{ listings: { id: string; updated_at: string }[]; dealers: { slug: string }[]; rentals: { id: string }[] }> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("hours");

  const db = createSupabasePublic();
  if (!db) return { listings: [], dealers: [], rentals: [] };
  const [listings, active, rentals] = await Promise.all([
    db.from("listings_public").select("id, updated_at").eq("status", "live").order("published_at", { ascending: false }).limit(5000),
    db.from("active_dealers").select("dealer_id").limit(1000), // only dealers with a running plan have a page
    db.from("rentals_public").select("id").limit(1000),
  ]);
  if (listings.error) throw listings.error;
  if (active.error) throw active.error;
  if (rentals.error) throw rentals.error;
  const ids = (active.data ?? []).map((d) => d.dealer_id as string);
  const dealers = ids.length ? await db.from("dealers").select("slug").in("id", ids) : { data: [], error: null };
  if (dealers.error) throw dealers.error;
  return { listings: listings.data ?? [], dealers: dealers.data ?? [], rentals: rentals.data ?? [] };
}

export type PriceGuideRow = { ncp: boolean; low: number; median: number; high: number; n: number };

/** The price guide groups (NCP and not) for a model and year. A group exists only when it has at least 5 ads. Rebuilt nightly. */
export async function getPriceGuide(modelId: number, year: number): Promise<PriceGuideRow[]> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("hours");

  const db = createSupabasePublic();
  if (!db || !Number.isInteger(modelId) || !Number.isInteger(year)) return [];
  const { data, error } = await db.from("price_guide").select("ncp, low, median, high, n").eq("model_id", modelId).eq("year", year);
  if (error) throw error;
  return (data ?? []) as PriceGuideRow[];
}

export type DirectoryDealer = { slug: string; name: string; town_id: number; verified: boolean; promoted: boolean };

/** Dealers with a running plan, promoted ones first. Optionally only one town. */
export async function getDealerDirectory(townId?: number, limit = 100): Promise<DirectoryDealer[]> {
  "use cache";
  cacheTag(TAGS.listings);
  cacheLife("minutes");

  const db = createSupabasePublic();
  if (!db) return [];
  let q = db.from("dealer_directory").select("slug, name, town_id, verified, promoted");
  if (townId) q = q.eq("town_id", townId);
  const { data, error } = await q.order("promoted", { ascending: false }).order("name").limit(limit);
  if (error) throw error;
  return (data ?? []) as DirectoryDealer[];
}

/** Promoted dealers for the home-page strip. */
export async function getPromotedDealers(limit = 6): Promise<DirectoryDealer[]> {
  return (await getDealerDirectory()).filter((d) => d.promoted).slice(0, limit);
}
