"use server";

import { z } from "zod";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { DRIVER_MODES, INCLUSIONS, VEHICLE_TYPES } from "@/lib/rentals";

export type RentalErrorCode =
  | "NOT_SIGNED_IN" | "BANNED" | "INVALID" | "NOT_FOUND" | "NOT_PARTNER" | "ALREADY_APPLIED" | "PHOTOS" | "NCP_DRIVER" | "TOO_MANY"
  | "OWN_VEHICLE" | "DATES" | "DATES_TAKEN" | "ALREADY_REQUESTED" | "BOOKING_STATE" | "ALREADY_REVIEWED" | "NOT_APPROVED" | "FORBIDDEN" | "GENERIC";
export type RentalResult<T = object> = ({ ok: true } & T) | { ok: false; code: RentalErrorCode };

const CODES: RentalErrorCode[] = [
  "BANNED", "INVALID", "NOT_FOUND", "NOT_PARTNER", "ALREADY_APPLIED", "PHOTOS", "NCP_DRIVER", "TOO_MANY", "OWN_VEHICLE", "DATES_TAKEN",
  "DATES", "ALREADY_REQUESTED", "BOOKING_STATE", "ALREADY_REVIEWED", "NOT_APPROVED", "FORBIDDEN",
];
const toCode = (m?: string): RentalErrorCode => CODES.find((c) => m?.includes(c)) ?? "GENERIC";

async function run<T extends object>(fn: (db: NonNullable<Awaited<ReturnType<typeof createSupabaseServer>>>) => PromiseLike<{ data: unknown; error: { message: string } | null }>, pick?: (data: unknown) => T): Promise<RentalResult<T>> {
  const [user, db] = await Promise.all([getSessionUser(), createSupabaseServer()]);
  if (!user || !db) return { ok: false, code: "NOT_SIGNED_IN" };
  const { data, error } = await fn(db);
  if (error) return { ok: false, code: toCode(error.message) };
  return { ok: true, ...(pick ? pick(data) : ({} as T)) };
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function applyPartner(input: { kind: "company" | "owner"; name: string }): Promise<RentalResult> {
  const p = z.object({ kind: z.enum(["company", "owner"]), name: z.string().trim().min(2).max(80) }).safeParse(input);
  if (!p.success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("apply_rental_partner", { p_kind: p.data.kind, p_name: p.data.name }));
}

const vehicle = z.object({
  id: z.string().uuid(),
  make_id: z.number().int().positive(),
  model_id: z.number().int().positive(),
  year: z.number().int().min(1990).max(2100),
  vehicle_type: z.enum(VEHICLE_TYPES),
  seats: z.number().int().min(1).max(60),
  driver_mode: z.enum(DRIVER_MODES),
  price_per_day: z.number().int().min(500).max(1_000_000),
  weekly_price_per_day: z.number().int().min(500).max(1_000_000).nullable(),
  inclusions: z.array(z.enum(INCLUSIONS)).max(3),
  km_limit_per_day: z.number().int().min(10).max(2000).nullable(),
  pickup_towns: z.array(z.number().int().positive()).min(1).max(12),
  paperwork_status: z.string().min(1).max(40),
  rules: z.string().trim().max(1000).optional(),
  cancellation_policy: z.string().trim().max(1000).optional(),
  photos: z.array(z.object({ path: z.string().max(200), thumb_path: z.string().max(200), width: z.number().int(), height: z.number().int() })).min(3).max(12),
});
export type NewRental = z.input<typeof vehicle>;

export async function createRental(input: NewRental): Promise<RentalResult> {
  const p = vehicle.safeParse(input);
  if (!p.success) return { ok: false, code: "INVALID" };
  const { id, photos, ...data } = p.data;
  return run((db) => db.rpc("create_rental", { p_id: id, p_data: data, p_photos: photos }));
}

export async function setRentalVisibility(id: string, show: boolean): Promise<RentalResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("set_rental_visibility", { p_id: id, p_show: show }));
}

export async function blockDates(rentalId: string, from: string, to: string): Promise<RentalResult> {
  if (!z.string().uuid().safeParse(rentalId).success || !day.safeParse(from).success || !day.safeParse(to).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("block_rental_dates", { p_rental: rentalId, p_from: from, p_to: to }));
}

export async function unblockDates(blockId: string): Promise<RentalResult> {
  if (!z.string().uuid().safeParse(blockId).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("unblock_rental_dates", { p_block: blockId }));
}

export async function requestBooking(input: { rentalId: string; from: string; to: string; note?: string }): Promise<RentalResult<{ id: string }>> {
  const p = z.object({ rentalId: z.string().uuid(), from: day, to: day, note: z.string().trim().max(300).optional() }).safeParse(input);
  if (!p.success) return { ok: false, code: "INVALID" };
  return run(
    (db) => db.rpc("request_booking", { p_rental: p.data.rentalId, p_from: p.data.from, p_to: p.data.to, p_note: p.data.note ?? null }),
    (data) => ({ id: String(data) }));
}

export async function respondBooking(id: string, accept: boolean): Promise<RentalResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("respond_booking", { p_id: id, p_accept: accept }));
}

export async function cancelBooking(id: string): Promise<RentalResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("cancel_booking", { p_id: id }));
}

/** The order for a booking's fee; the amount is set by the database. */
export async function payBookingFee(id: string): Promise<RentalResult<{ orderId: string }>> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("create_booking_order", { p_booking: id }), (data) => ({ orderId: String(data) }));
}

export async function reviewBooking(input: { id: string; rating: number; body?: string }): Promise<RentalResult> {
  const p = z.object({ id: z.string().uuid(), rating: z.number().int().min(1).max(5), body: z.string().trim().max(500).optional() }).safeParse(input);
  if (!p.success) return { ok: false, code: "INVALID" };
  return run((db) => db.rpc("review_booking", { p_id: p.data.id, p_rating: p.data.rating, p_body: p.data.body ?? null }));
}
