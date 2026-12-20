// Hand-written row types matching supabase/migrations. Replace with
// `npx supabase gen types typescript` once a project is linked.

export type ListingStatus = "pending" | "live" | "hidden" | "sold" | "deleted" | "expired" | "rejected";
export type Fuel = "petrol" | "diesel" | "hybrid" | "electric" | "cng" | "lpg";
export type Transmission = "manual" | "automatic";
export type BodyType =
  | "sedan" | "hatchback" | "suv" | "jeep" | "pickup" | "van" | "crossover" | "coupe" | "truck" | "other" | "bike";
export type Drive = "2wd" | "4wd";
export type RegistrationArea = "gb" | "kp" | "punjab" | "sindh" | "balochistan" | "islamabad" | "ajk" | "none";

export type District = { id: number; slug: string; name_en: string; name_ur: string; region: "GB" | "KP" };
export type Town = { id: number; district_id: number; slug: string; name_en: string; name_ur: string };
export type Make = { id: number; slug: string; name: string };
export type Model = { id: number; make_id: number; slug: string; name: string; is_ncp_common: boolean; kind: VehicleKind };
export type VehicleKind = "car" | "bike";
export type PaperworkStatus = {
  code: string;
  label_en: string;
  label_ur: string;
  is_ncp: boolean;
  drive_note_en: string;
  drive_note_ur: string;
  allowed_district_ids: number[] | null;
  sort: number;
};

export type ReferenceData = {
  districts: District[];
  towns: Town[];
  makes: Make[];
  models: Model[];
  paperwork: PaperworkStatus[];
};

/** A row of the listings_public view. */
export type PublicListing = {
  id: string;
  dealer_id: string | null;
  seller_type: "dealer" | "private";
  /** 2 = featured, 1 = top placement, 0 = none (running promotions only). */
  promo_rank: number;
  make_id: number;
  make_name: string;
  make_slug: string;
  model_id: number;
  model_name: string;
  model_slug: string;
  variant: string | null;
  year: number;
  mileage_km: number | null;
  engine_cc: number | null;
  fuel: Fuel;
  transmission: Transmission;
  body_type: BodyType;
  colour: string | null;
  drive: Drive;
  price_pkr: number;
  negotiable: boolean;
  town_id: number;
  town_slug: string;
  town_en: string;
  town_ur: string;
  district_id: number;
  district_slug: string;
  district_en: string;
  district_ur: string;
  paperwork_status: string;
  paperwork_en: string;
  paperwork_ur: string;
  is_ncp: boolean;
  drive_note_en: string;
  drive_note_ur: string;
  allowed_district_ids: number[] | null;
  registration_area: RegistrationArea;
  chassis_masked: string | null;
  description: string | null;
  status: ListingStatus;
  published_at: string | null;
  updated_at: string;
  cover_thumb: string | null;
  contact_phone: string | null;
  dealer_name: string | null;
  dealer_slug: string | null;
  dealer_verified: boolean | null;
};

export type ListingPhoto = { position: number; path: string; thumb_path: string; width: number | null; height: number | null; phash?: string | null };

export type Dealer = { slug: string; name: string; town_id: number; whatsapp: string; address: string | null; verified: boolean };
