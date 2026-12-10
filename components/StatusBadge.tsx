import type { Locale } from "@/lib/i18n";

/** Paperwork status pill. NCP statuses are amber so buyers notice them. */
export function StatusBadge({
  listing,
  locale,
  className = "",
}: {
  listing: { paperwork_status: string; paperwork_en: string; paperwork_ur: string; is_ncp: boolean };
  locale: Locale;
  className?: string;
}) {
  const tone = listing.is_ncp
    ? "bg-amber-100 text-amber-900 ring-amber-300"
    : "bg-emerald-100 text-emerald-900 ring-emerald-300";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${tone} ${className}`}>
      {locale === "ur" ? listing.paperwork_ur : listing.paperwork_en}
    </span>
  );
}
