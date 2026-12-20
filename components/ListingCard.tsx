import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import type { ListingCardData } from "@/lib/data";
import { carTitle, formatKm, formatPrice, photoUrl } from "@/lib/format";
import { FavouriteButton } from "./FavouriteButton";
import { StatusBadge } from "./StatusBadge";

export function ListingCard({
  listing,
  locale,
  noPhotoLabel,
  soldLabel,
  warning,
  verifiedLabel,
  dealerLabel,
  promoLabels,
}: {
  listing: ListingCardData;
  locale: Locale;
  noPhotoLabel: string;
  soldLabel: string;
  /** Shown in amber under the badge, e.g. an NCP drive warning. */
  warning?: string;
  /** Accessible label for the verified-dealer tick. */
  verifiedLabel?: string;
  /** Marks ads posted by dealers. */
  dealerLabel?: string;
  /** Gold "Featured" and quiet "Promoted" labels for paid promotions. */
  promoLabels?: { featured: string; promoted: string };
}) {
  return (
    <div className="relative">
    <Link
      href={`/${locale}/listing/${listing.id}`}
      className={`flex gap-3 overflow-hidden rounded-lg border bg-white p-2 hover:border-brand/50 ${listing.promo_rank === 2 && promoLabels ? "border-amber-400 ring-1 ring-amber-300" : "border-stone-200"}`}
    >
      <div className="relative w-32 shrink-0 self-start overflow-hidden rounded-md bg-stone-100 sm:w-40">
        {listing.cover_thumb ? (
          // Plain <img>: thumbnails are already ~400 px / <30 KB, no optimiser needed.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl(listing.cover_thumb)}
            alt=""
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] w-full object-cover"
          />
        ) : (
          <span className="flex aspect-[4/3] items-center justify-center text-xs text-stone-400">{noPhotoLabel}</span>
        )}
        {listing.status === "sold" && (
          <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-center text-xs font-semibold text-white">
            {soldLabel}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1 py-0.5">
        <h3 className="truncate font-semibold" dir="auto">
          {carTitle(listing)}
          {listing.dealer_verified && (
            <span className="ms-1 text-brand" title={verifiedLabel} aria-label={verifiedLabel}>✓</span>
          )}
        </h3>
        <p className="text-lg font-bold text-brand-dark">{formatPrice(listing.price_pkr, locale)}</p>
        <p className="truncate text-sm text-stone-600">
          {locale === "ur" ? listing.town_ur : listing.town_en}
          {listing.mileage_km != null && <> · <span className="ltr-nums">{formatKm(listing.mileage_km)}</span></>}
        </p>
        {promoLabels && listing.promo_rank > 0 && (
          <span className={`me-1 inline-block rounded px-1.5 py-0.5 text-xs font-semibold ${listing.promo_rank === 2 ? "bg-amber-300 text-amber-950" : "bg-stone-200 text-stone-700"}`}>
            {listing.promo_rank === 2 ? promoLabels.featured : promoLabels.promoted}
          </span>
        )}
        <StatusBadge listing={listing} locale={locale} />
        {listing.seller_type === "dealer" && dealerLabel && (
          <span className="ms-1 inline-block rounded bg-stone-200 px-1.5 py-0.5 text-xs font-semibold text-stone-700">{dealerLabel}</span>
        )}
        {warning && <p className="text-xs font-medium text-amber-800">⚠ {warning}</p>}
      </div>
    </Link>
    <FavouriteButton listingId={listing.id} className="absolute start-3 top-3" />
    </div>
  );
}
