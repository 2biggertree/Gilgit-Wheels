import { BODY_TYPES, FUELS, TRANSMISSIONS, keysOf } from "./options";

export const PAGE_SIZE = 20;
export const SORTS = ["newest", "price_asc", "price_desc", "year_desc", "mileage_asc"] as const;
export type Sort = (typeof SORTS)[number];

/** Everything a search can narrow by. Lives in the URL so a filtered list can be shared as a link. */
export type SearchFilters = {
  q?: string;
  type?: "car" | "bike";
  seller?: "dealer" | "private";
  make?: string; // slug
  model?: string; // slug
  yearMin?: number;
  yearMax?: number;
  priceMin?: number; // lac (1 lac = 100,000 PKR)
  priceMax?: number; // lac
  district?: string; // slug: where the car is
  town?: string; // slug: where the car is (wins over district)
  body?: string;
  fuel?: string;
  transmission?: string;
  paperwork?: string; // paperwork_statuses.code
  use?: string; // district slug: where the buyer will drive it (drives the NCP warning only)
  dealer?: string; // slug; set by dealer pages, never read from the URL
  since?: string; // ISO time; set for "new since you looked" counts, never read from the URL
  sort: Sort;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9_-]{1,60}$/;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function slug(v: string | string[] | undefined) {
  const s = first(v)?.trim().toLowerCase();
  return s && SLUG.test(s) ? s : undefined;
}

function int(v: string | string[] | undefined, min: number, max: number) {
  const s = first(v)?.trim();
  if (!s || !/^\d{1,9}$/.test(s)) return undefined;
  const n = Number(s);
  return n >= min && n <= max ? n : undefined;
}

function oneOf<T extends string>(v: string | string[] | undefined, allowed: readonly T[]) {
  const s = first(v)?.trim();
  return allowed.find((a) => a === s);
}

/** Turn untrusted URL parameters into a clean filter object. Anything invalid is dropped. */
export function parseFilters(raw: Raw): SearchFilters {
  const q = first(raw.q)?.replace(/\s+/g, " ").trim().slice(0, 60);
  const f: SearchFilters = {
    q: q || undefined,
    type: oneOf(raw.type, ["car", "bike"] as const),
    seller: oneOf(raw.seller, ["dealer", "private"] as const),
    make: slug(raw.make),
    model: slug(raw.model),
    yearMin: int(raw.yearMin, 1960, 2100),
    yearMax: int(raw.yearMax, 1960, 2100),
    priceMin: int(raw.priceMin, 0, 100_000),
    priceMax: int(raw.priceMax, 0, 100_000),
    district: slug(raw.district),
    town: slug(raw.town),
    body: oneOf(raw.body, keysOf(BODY_TYPES)),
    fuel: oneOf(raw.fuel, keysOf(FUELS)),
    transmission: oneOf(raw.transmission, keysOf(TRANSMISSIONS)),
    paperwork: slug(raw.paperwork),
    use: slug(raw.use),
    sort: oneOf(raw.sort, SORTS) ?? "newest",
    page: int(raw.page, 1, 500) ?? 1,
  };
  // Swap a reversed range instead of showing nothing.
  if (f.yearMin && f.yearMax && f.yearMin > f.yearMax) [f.yearMin, f.yearMax] = [f.yearMax, f.yearMin];
  if (f.priceMin != null && f.priceMax != null && f.priceMin > f.priceMax) [f.priceMin, f.priceMax] = [f.priceMax, f.priceMin];
  return f;
}

const KEYS = [
  "type", "q", "make", "model", "yearMin", "yearMax", "priceMin", "priceMax",
  "district", "town", "body", "fuel", "transmission", "paperwork", "seller", "use",
] as const;

/** Number of filters in use (sort and page do not count). Used for the "Filters (3)" label. */
export function activeFilterCount(f: SearchFilters) {
  return KEYS.filter((k) => k !== "type" && f[k] !== undefined).length; // type has its own buttons
}

/** Canonical query string for a filter set; the inverse of parseFilters. */
export function filtersToQuery(f: SearchFilters, overrides: Partial<SearchFilters> = {}) {
  const merged = { ...f, ...overrides };
  const p = new URLSearchParams();
  for (const k of KEYS) if (merged[k] !== undefined) p.set(k, String(merged[k]));
  if (merged.sort !== "newest") p.set("sort", merged.sort);
  if (merged.page > 1) p.set("page", String(merged.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Remove characters that have a meaning inside a PostgREST filter string. */
export function safeTerm(q: string) {
  return q.replace(/[,()%*\\:"']/g, " ").replace(/\s+/g, " ").trim();
}

/** True when an NCP ad may not be driven in the buyer's district. */
export function ncpBlocked(
  ad: { is_ncp: boolean; allowed_district_ids: number[] | null },
  buyerDistrictId: number | undefined,
) {
  return ad.is_ncp && buyerDistrictId != null && ad.allowed_district_ids != null && !ad.allowed_district_ids.includes(buyerDistrictId);
}
