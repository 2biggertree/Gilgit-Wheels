// Constants and small helpers for tourist car rentals. The rules themselves (prices, fees, overlaps) live in the database.

export const VEHICLE_TYPES = ["car", "suv_4x4", "hiace", "coaster", "other"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const DRIVER_MODES = ["with_driver", "self_drive", "both"] as const;
export type DriverMode = (typeof DRIVER_MODES)[number];
export const INCLUSIONS = ["driver", "fuel", "driver_food_stay"] as const;
export type Inclusion = (typeof INCLUSIONS)[number];

export type RentalCard = {
  id: string;
  make_name: string;
  model_name: string;
  year: number;
  vehicle_type: VehicleType;
  seats: number;
  driver_mode: DriverMode;
  price_per_day: number;
  weekly_price_per_day: number | null;
  inclusions: Inclusion[];
  km_limit_per_day: number | null;
  pickup_towns: number[];
  paperwork_status: string;
  is_ncp: boolean;
  rules: string | null;
  cancellation_policy: string | null;
  business_name: string;
  partner_kind: "company" | "owner";
  thumb_path: string | null;
  rating: number | null;
  review_count: number;
};

export type BookingStatus = "requested" | "accepted" | "declined" | "confirmed" | "completed" | "cancelled" | "expired";

export const rentalTitle = (r: Pick<RentalCard, "make_name" | "model_name" | "year">) => `${r.make_name} ${r.model_name} ${r.year}`;

/** "2026-07-01" -> a readable date in the reader's language. Dates here are plain calendar days (Pakistan time), never shifted by time zone. */
export function formatDay(day: string, locale: "en" | "ur") {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale === "ur" ? "ur-PK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Today's date in Pakistan as yyyy-mm-dd. */
export function pakistanToday(now = new Date()) {
  return new Date(now.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
}

/** A day offset from a yyyy-mm-dd date. */
export function addDays(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Days from the first to the last day, both counted. */
export function inclusiveDays(from: string, to: string) {
  const a = Date.parse(from + "T00:00:00Z");
  const b = Date.parse(to + "T00:00:00Z");
  return Math.round((b - a) / 86_400_000) + 1;
}

/** The price shown before sending a request: the same rule as the database (weekly rate from 7 days). */
export function estimateTotal(days: number, perDay: number, weekly: number | null) {
  return days * (days >= 7 && weekly ? weekly : perDay);
}
