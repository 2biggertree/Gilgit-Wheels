import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { getReferenceData } from "@/lib/data";
import { getRental } from "@/lib/rentals-data";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { formatDay, pakistanToday, rentalTitle } from "@/lib/rentals";
import { photoUrl } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { localName } from "@/lib/options";
import { Gallery } from "@/components/Gallery";
import { BookingForm } from "@/components/BookingForm";
import { JsonLd } from "@/components/JsonLd";
import { alternates, siteUrl } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/rentals/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getRental(id);
  if (!data) return { robots: { index: false } };
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const r = data.rental;
  const title = `${rentalTitle(r)}: ${t.rentals.title}`;
  return {
    title,
    description: `${fill(t.rentals.perDay, { price: r.price_per_day.toLocaleString("en-IN") })} · ${fill(t.rentals.by, { name: r.business_name })} · ${fill(t.rentals.seatsN, { n: String(r.seats) })}`,
    alternates: alternates(locale, `/rentals/${id}`),
    openGraph: { title, type: "website" },
  };
}

export default function RentalPage(props: PageProps<"/[locale]/rentals/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View {...props} />
    </Suspense>
  );
}

async function View({ params, searchParams }: PageProps<"/[locale]/rentals/[id]">) {
  const [{ id }, sp, locale, t, ref, user] = await Promise.all([params, searchParams, getLocale(), getDictionary(), getReferenceData(), getSessionUser()]);
  const data = await getRental(id);
  if (!data) notFound();
  const { rental: r, photos, busy, reviews } = data;
  const rt = t.rentals;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));

  // Is the signed-in user this vehicle's own partner? (They cannot book it.)
  let own = false;
  if (user) {
    const supabase = await createSupabaseServer();
    const { data: mine } = await supabase!.from("rental_listings").select("id, rental_partners!inner(user_id)").eq("id", id).eq("rental_partners.user_id", user.id);
    own = (mine?.length ?? 0) > 0;
  }

  const paper = ref.paperwork.find((p) => p.code === r.paperwork_status);
  const towns = r.pickup_towns.map((tid) => ref.towns.find((x) => x.id === tid)).filter(Boolean).map((x) => localName(x!, locale));
  const today = pakistanToday();

  return (
    <article className="space-y-5 pb-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Car",
          name: rentalTitle(r),
          image: photos.map((p) => photoUrl(p.path)),
          vehicleModelDate: String(r.year),
          seatingCapacity: r.seats,
          offers: {
            "@type": "Offer",
            businessFunction: "http://purl.org/goodrelations/v1#LeaseOut",
            priceSpecification: { "@type": "UnitPriceSpecification", price: r.price_per_day, priceCurrency: "PKR", unitCode: "DAY" },
            seller: { "@type": "Organization", name: r.business_name },
            url: `${siteUrl}/${locale}/rentals/${id}`,
          },
          aggregateRating: r.rating && r.review_count ? { "@type": "AggregateRating", ratingValue: r.rating, reviewCount: r.review_count } : undefined,
        }}
      />
      {photos.length > 0 && (
        <Gallery
          labels={{ prev: t.search.prev, next: t.search.next, enlarge: t.listing.enlarge, close: t.listing.close }}
          photos={photos.map((p, i) => ({ key: p.position, src: photoUrl(p.path), width: p.width, height: p.height, alt: fill(rt.photoAlt, { n: String(i + 1) }) }))}
        />
      )}

      <header className="space-y-1">
        <h1 className="text-2xl font-bold" dir="auto">{rentalTitle(r)}</h1>
        <p className="text-2xl font-bold text-brand-dark" dir="ltr">{fill(rt.perDay, { price: r.price_per_day.toLocaleString("en-IN") })}</p>
        {r.weekly_price_per_day && <p className="text-sm text-stone-600" dir="ltr">{fill(rt.weekly, { price: r.weekly_price_per_day.toLocaleString("en-IN") })}</p>}
        <p className="text-stone-600" dir="auto">{fill(rt.by, { name: r.business_name })} · {r.partner_kind === "company" ? rt.company : rt.owner}</p>
        <p className="text-stone-600">{r.rating ? fill(rt.rating, { rating: String(r.rating), n: String(r.review_count) }) : rt.noRating}</p>
      </header>

      <section className="space-y-1 rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{rt.details}</h2>
        <ul className="space-y-1 text-sm">
          <li>{rt.types[r.vehicle_type]} · {r.year}</li>
          <li>{fill(rt.seatsN, { n: String(r.seats) })} · {rt.modes[r.driver_mode]}</li>
          <li>{r.km_limit_per_day ? fill(rt.kmLimit, { n: String(r.km_limit_per_day) }) : rt.noKmLimit}</li>
          {r.inclusions.length > 0 && <li>{rt.includes}: {r.inclusions.map((k) => rt.inclusions[k]).join(", ")}</li>}
          <li>{rt.pickupTowns}: {towns.join(", ")}</li>
        </ul>
      </section>

      {r.is_ncp && paper && (
        <section className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">{rt.ncpNote}</p>
          <p>{rt.driveArea}: {locale === "ur" ? paper.drive_note_ur : paper.drive_note_en}</p>
        </section>
      )}

      {r.rules && (
        <section className="space-y-1"><h2 className="font-semibold">{rt.rules}</h2><p className="whitespace-pre-line text-stone-700" dir="auto">{r.rules}</p></section>
      )}
      <section className="space-y-1">
        <h2 className="font-semibold">{rt.cancellation}</h2>
        <p className="whitespace-pre-line text-stone-700" dir="auto">{r.cancellation_policy || rt.defaultCancellation}</p>
        <p className="text-sm"><Link href={`/${locale}/rental-terms`} className="text-brand underline">{rt.terms}</Link></p>
      </section>

      <section className="space-y-1">
        <h2 className="font-semibold">{rt.busy}</h2>
        {busy.length === 0 ? <p className="text-sm text-stone-600">{rt.allFree}</p> : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {busy.map((b) => <li key={b.from_date + b.to_date} className="rounded bg-stone-100 px-2 py-1" dir="ltr">{formatDay(b.from_date, locale)} – {formatDay(b.to_date, locale)}</li>)}
          </ul>
        )}
      </section>

      {own ? (
        <p className="rounded-lg bg-stone-100 p-4 text-stone-700">{rt.book.ownVehicle}</p>
      ) : user ? (
        <BookingForm rentalId={id} locale={locale} t={rt} today={today} perDay={r.price_per_day} weekly={r.weekly_price_per_day} busy={busy} initialFrom={one("from")} initialTo={one("to")} />
      ) : (
        <p className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
          <span className="block">{rt.book.loginFirst}</span>
          <Link href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/rentals/${id}`)}`} className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">{rt.book.login}</Link>
        </p>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">{rt.reviews}</h2>
        {reviews.length === 0 ? <p className="text-sm text-stone-600">{rt.noReviews}</p> : (
          <ul className="space-y-2">
            {reviews.map((v, i) => (
              <li key={i} className="rounded-lg border border-stone-200 bg-white p-3 text-sm">
                <p className="font-medium" dir="ltr">{"★".repeat(v.rating)}{"☆".repeat(5 - v.rating)}</p>
                {v.body && <p className="text-stone-700" dir="auto">{v.body}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
