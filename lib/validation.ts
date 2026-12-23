import { z } from "zod";
import { keysOf, BODY_TYPES, DRIVES, FUELS, REGISTRATION_AREAS, TRANSMISSIONS, MIN_YEAR, MAX_PHOTOS, MIN_PHOTOS } from "./options";
import type { BodyType, Drive, Fuel, RegistrationArea, Transmission } from "./types";

const enumOf = <K extends string>(keys: K[]) => z.enum(keys as [K, ...K[]]);
const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().int().min(min).max(max).nullable());
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable());

/** The vehicle and ad fields a seller fills in (shared by post and edit). */
export const listingFields = z.object({
  make_id: z.coerce.number().int().positive(),
  model_id: z.coerce.number().int().positive(),
  variant: optionalText(60),
  year: z.coerce.number().int().min(MIN_YEAR).max(new Date().getFullYear() + 1),
  mileage_km: optionalInt(0, 2_000_000),
  engine_cc: optionalInt(50, 10_000),
  fuel: enumOf<Fuel>(keysOf(FUELS)),
  transmission: enumOf<Transmission>(keysOf(TRANSMISSIONS)),
  body_type: enumOf<BodyType>(keysOf(BODY_TYPES)),
  drive: enumOf<Drive>(keysOf(DRIVES)),
  colour: optionalText(30),
  price_pkr: z.coerce.number().int().min(10_000).max(5_000_000_000),
  negotiable: z.boolean(),
  town_id: z.coerce.number().int().positive(),
  paperwork_status: z.string().min(1),
  registration_area: enumOf<RegistrationArea>(keysOf(REGISTRATION_AREAS)),
  chassis_no: optionalText(30),
  description: optionalText(4000),
});
export type ListingFields = z.infer<typeof listingFields>;

export const photoRef = z.object({
  position: z.number().int().min(0).max(MAX_PHOTOS - 1),
  path: z.string().min(1).max(200),
  thumb_path: z.string().min(1).max(200),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  /** Fingerprint made on the phone (see lib/images.ts); older photos have none. */
  phash: z.string().regex(/^[0-9a-f]{16}$/).nullable().optional(),
});
export type PhotoRef = z.infer<typeof photoRef>;

/** A new ad needs a chassis number (letters or digits); older ads may be edited without one. */
export const requiredChassis = z.string().trim().max(30).regex(/[A-Za-z0-9]/);

export const newListing = listingFields.extend({
  chassis_no: requiredChassis,
  id: z.uuid(),
  /** Seller's WhatsApp number as typed; normalised to +92… on the server. */
  whatsapp: z.string().trim().min(10).max(20),
  photos: z.array(photoRef).min(MIN_PHOTOS).max(MAX_PHOTOS),
});
export type NewListing = z.infer<typeof newListing>;

/** Error codes returned to the client; each has a translated message. */
export type ListingErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID"
  | "PAPERWORK_TOWN_NOT_ALLOWED"
  | "CHASSIS_DUPLICATE"
  | "CHASSIS_REQUIRED"
  | "CHASSIS_FLAGGED"
  | "MODEL_MAKE_MISMATCH"
  | "BANNED"
  | "WHATSAPP_REQUIRED"
  | "AD_LIMIT"
  | "NOT_FOUND"
  | "STATUS_CHANGE_NOT_ALLOWED"
  | "RENEW_NOT_ALLOWED"
  | "FEE_TIER"
  | "GENERIC";

const DB_CODES: ListingErrorCode[] = [
  "PAPERWORK_TOWN_NOT_ALLOWED",
  "CHASSIS_DUPLICATE",
  "CHASSIS_REQUIRED",
  "CHASSIS_FLAGGED",
  "MODEL_MAKE_MISMATCH",
  "STATUS_CHANGE_NOT_ALLOWED",
  "WHATSAPP_REQUIRED",
  "AD_LIMIT",
  "RENEW_NOT_ALLOWED",
  "FEE_TIER",
];

/** Map a Postgres/PostgREST error to one of our codes. */
export function toErrorCode(err: { message?: string; code?: string } | null): ListingErrorCode {
  if (!err) return "GENERIC";
  const hit = DB_CODES.find((c) => err.message?.includes(c));
  if (hit) return hit;
  if (err.code === "23505" && err.message?.includes("chassis")) return "CHASSIS_DUPLICATE";
  if (err.code === "42501") return "BANNED"; // RLS refused: banned or not the owner
  return "GENERIC";
}
