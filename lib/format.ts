import type { Locale } from "./i18n";

const LAC = 100_000;
const CRORE = 10_000_000;

function trim(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

/** 7_600_000 -> "76 lac"; 13_000_000 -> "1.3 crore" (Urdu: لاکھ / کروڑ). */
export function formatPrice(pkr: number, locale: Locale) {
  if (pkr >= CRORE) return `${trim(pkr / CRORE)} ${locale === "ur" ? "کروڑ" : "crore"}`;
  if (pkr >= LAC) return `${trim(pkr / LAC)} ${locale === "ur" ? "لاکھ" : "lac"}`;
  return `Rs ${pkr.toLocaleString("en-PK")}`;
}

/** A price range: 7_000_000, 8_000_000 -> "70–80 lac" (a range that crosses into crore names both ends). */
export function formatRange(low: number, high: number, locale: Locale) {
  if (low >= LAC && high < CRORE) return `${trim(low / LAC)}–${trim(high / LAC)} ${locale === "ur" ? "لاکھ" : "lac"}`;
  return `${formatPrice(low, locale)} – ${formatPrice(high, locale)}`;
}

/** Full rupee figure in Pakistani grouping: 7,600,000 -> "Rs 76,00,000". */
export function formatRupees(pkr: number) {
  return `Rs ${pkr.toLocaleString("en-IN")}`;
}

export const lacToPkr = (lac: number) => Math.round(lac * LAC);
export const pkrToLac = (pkr: number) => pkr / LAC;

export function formatKm(km: number) {
  return `${km.toLocaleString("en-PK")} km`;
}

/** Public URL of a file in the listing-photos bucket. */
export function photoUrl(path: string) {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/listing-photos/${path}`;
}

/** Car title: "Toyota Prado TX 2015" */
export function carTitle(l: { make_name: string; model_name: string; variant: string | null; year: number }) {
  return [l.make_name, l.model_name, l.variant, l.year].filter(Boolean).join(" ");
}

/** Whole days from now until an ISO date (rounded up; 0 or less means it has passed). */
export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}
