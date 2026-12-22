import Link from "next/link";
import { formatRupees, photoUrl } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";
import { rentalTitle, type RentalCard as Rental } from "@/lib/rentals";

/** One vehicle in the rental results. */
export function RentalCard({ r, locale, t, query }: { r: Rental; locale: string; t: Dictionary["rentals"]; query: string }) {
  return (
    <Link href={`/${locale}/rentals/${r.id}${query}`} className="flex gap-3 overflow-hidden rounded-lg border border-stone-200 bg-white p-2 hover:border-brand/50">
      <div className="relative w-32 shrink-0 self-start overflow-hidden rounded-md bg-stone-100 sm:w-40">
        {r.thumb_path && (
          // Plain <img>: thumbnails are already small.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(r.thumb_path)} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1 py-1">
        <h3 className="truncate font-semibold" dir="auto">{rentalTitle(r)}</h3>
        <p className="text-lg font-bold text-brand-dark" dir="ltr">{fill(t.perDay, { price: formatRupees(r.price_per_day).replace("Rs ", "") })}</p>
        <p className="text-sm text-stone-600">{t.types[r.vehicle_type]} · {fill(t.seatsN, { n: String(r.seats) })} · {t.modes[r.driver_mode]}</p>
        <p className="text-sm text-stone-600" dir="auto">{t.by.replace("{name}", r.business_name)}</p>
        <p className="text-sm text-stone-600">{r.rating ? fill(t.rating, { rating: String(r.rating), n: String(r.review_count) }) : t.noRating}</p>
      </div>
    </Link>
  );
}
