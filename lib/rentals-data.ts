import { createSupabasePublic } from "./supabase/public";
import type { RentalCard } from "./rentals";

// Rental data changes with every booking, so it is read fresh (never cached).

export type RentalFilters = {
  town?: number;
  from?: string;
  to?: string;
  seats?: number;
  type?: string;
  mode?: string;
  maxPrice?: number;
  sort?: "price" | "rating";
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseRentalFilters(sp: Record<string, string | string[] | undefined>): RentalFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined)) || undefined;
  const int = (k: string) => {
    const v = Number(one(k));
    return Number.isInteger(v) && v > 0 ? v : undefined;
  };
  const from = one("from");
  const to = one("to");
  const okDates = from && to && DAY.test(from) && DAY.test(to) && to >= from;
  return {
    town: int("town"),
    from: okDates ? from : undefined,
    to: okDates ? to : undefined,
    seats: int("seats"),
    type: ["car", "suv_4x4", "hiace", "coaster", "other"].includes(one("type") ?? "") ? one("type") : undefined,
    mode: ["with_driver", "self_drive"].includes(one("mode") ?? "") ? one("mode") : undefined,
    maxPrice: int("max"),
    sort: one("sort") === "rating" ? "rating" : "price",
  };
}

export async function searchRentals(f: RentalFilters): Promise<RentalCard[]> {
  const db = createSupabasePublic();
  if (!db) return [];
  const { data, error } = await db.rpc("search_rentals", {
    p_town: f.town ?? null, p_from: f.from ?? null, p_to: f.to ?? null, p_seats: f.seats ?? null,
    p_type: f.type ?? null, p_mode: f.mode ?? null, p_max_price: f.maxPrice ?? null, p_sort: f.sort ?? "price",
  });
  if (error) throw error;
  return (data ?? []) as unknown as RentalCard[];
}

export type RentalPhoto = { position: number; path: string; thumb_path: string; width: number | null; height: number | null };
export type RentalReview = { rating: number; body: string | null; created_at: string };

export async function getRental(id: string): Promise<{ rental: RentalCard; photos: RentalPhoto[]; busy: { from_date: string; to_date: string }[]; reviews: RentalReview[] } | null> {
  const db = createSupabasePublic();
  if (!db || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data: rental, error } = await db.from("rentals_public").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!rental) return null;
  const [photos, busy, reviews] = await Promise.all([
    db.from("rental_photos").select("position, path, thumb_path, width, height").eq("rental_id", id).order("position"),
    db.rpc("rental_busy", { p_rental: id }),
    db.from("rental_reviews").select("rating, body, created_at, rental_bookings!inner(rental_id)").eq("by_tourist", true).eq("rental_bookings.rental_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (photos.error) throw photos.error;
  if (busy.error) throw busy.error;
  if (reviews.error) throw reviews.error;
  return {
    rental: rental as unknown as RentalCard,
    photos: (photos.data ?? []) as RentalPhoto[],
    busy: (busy.data ?? []) as { from_date: string; to_date: string }[],
    reviews: (reviews.data ?? []).map((r) => ({ rating: r.rating, body: r.body, created_at: r.created_at })),
  };
}
