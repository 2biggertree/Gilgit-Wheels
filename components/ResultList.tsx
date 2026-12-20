import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { fill } from "@/lib/i18n";
import type { ListingCardData } from "@/lib/data";
import { PAGE_SIZE } from "@/lib/search";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import { ListingCard } from "./ListingCard";

/** Cards plus Previous/Next links. `hrefFor(page)` builds each link so filters stay in the URL. */
export function ResultList({
  items,
  total,
  page,
  locale,
  t,
  hrefFor,
  warningFor,
}: {
  items: ListingCardData[];
  total: number;
  page: number;
  locale: Locale;
  t: Dictionary;
  hrefFor: (page: number) => string;
  warningFor?: (l: ListingCardData) => string | undefined;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = "rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium";
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((l) => (
          <ListingCard
            key={l.id}
            listing={l}
            locale={locale}
            noPhotoLabel={t.listing.noPhoto}
            soldLabel={t.listing.sold}
            warning={warningFor?.(l)}
            verifiedLabel={t.dealer.verified}
            dealerLabel={t.listing.dealer}
            promoLabels={{ featured: t.listing.featured, promoted: t.listing.promoted }}
          />
        ))}
      </div>
      {pages > 1 && (
        <nav className="flex items-center justify-between gap-2 text-sm" aria-label={t.search.page}>
          {page > 1 ? (
            <Link href={hrefFor(page - 1)} className={link} rel="prev">{t.search.prev}</Link>
          ) : (
            <span />
          )}
          <span className="text-stone-500">{fill(t.search.page, { p: String(page), n: String(pages) })}</span>
          {page < pages ? (
            <Link href={hrefFor(page + 1)} className={link} rel="next">{t.search.next}</Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
