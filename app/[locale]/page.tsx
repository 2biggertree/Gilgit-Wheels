import Link from "next/link";
import { getDictionary, getLocale } from "./dictionaries";
import { getFeaturedListings, getLatestListings, getPromotedDealers, getReferenceData } from "@/lib/data";
import { localName } from "@/lib/options";
import { DealerCard } from "@/components/DealerCard";
import { ListingCard } from "@/components/ListingCard";

export default async function HomePage() {
  const [t, locale, latest, featured, dealers, ref] = await Promise.all([getDictionary(), getLocale(), getLatestListings(), getFeaturedListings(), getPromotedDealers(), getReferenceData()]);
  const promoLabels = { featured: t.listing.featured, promoted: t.listing.promoted };
  const trust = [
    { title: t.home.trust.statusTitle, body: t.home.trust.statusBody },
    { title: t.home.trust.whatsappTitle, body: t.home.trust.whatsappBody },
    { title: t.home.trust.localTitle, body: t.home.trust.localBody },
  ];

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold leading-snug">{t.home.headline}</h1>
        <p className="text-stone-600">{t.home.subline}</p>
        <form action={`/${locale}/search`} method="get" className="flex gap-2 pt-2">
          <input
            type="search"
            name="q"
            maxLength={60}
            dir="auto"
            placeholder={t.home.searchPlaceholder}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
          />
          <button type="submit" className="rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark">
            {t.home.searchButton}
          </button>
        </form>
        <div className="grid grid-cols-2 gap-2 pt-1 text-center font-semibold">
          {(["car", "bike"] as const).map((k) => (
            <Link key={k} href={`/${locale}/search?type=${k}`} className="rounded-lg border border-stone-300 bg-white px-3 py-2">
              {t.post.kinds[k]}
            </Link>
          ))}
        </div>
      </section>

      {featured.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t.home.featured}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {featured.map((l) => (
              <ListingCard key={l.id} listing={l} locale={locale} noPhotoLabel={t.listing.noPhoto} soldLabel={t.listing.sold} verifiedLabel={t.dealer.verified} dealerLabel={t.listing.dealer} promoLabels={promoLabels} />
            ))}
          </div>
        </section>
      )}

      {dealers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{t.dealers.strip}</h2>
            <Link href={`/${locale}/dealers`} className="text-sm text-brand underline">{t.dealers.all}</Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {dealers.map((x) => {
              const tw = ref.towns.find((y) => y.id === x.town_id);
              return (
                <li key={x.slug}>
                  <DealerCard href={`/${locale}/dealer/${x.slug}`} name={x.name} town={tw ? localName(tw, locale) : undefined} verified={x.verified} promoted verifiedLabel={t.dealer.verified} promotedLabel={t.dealers.promoted} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {latest.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{t.listing.latest}</h2>
            <Link href={`/${locale}/search`} className="text-sm text-brand underline">{t.search.title}</Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {latest.map((l) => (
              <ListingCard key={l.id} listing={l} locale={locale} noPhotoLabel={t.listing.noPhoto} soldLabel={t.listing.sold} verifiedLabel={t.dealer.verified} dealerLabel={t.listing.dealer} promoLabels={promoLabels} />
            ))}
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-brand/30 bg-brand-soft px-4 py-3 text-brand-dark">{t.home.comingSoon}</p>
      )}

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/30 bg-brand-soft p-4 text-brand-dark">
        <p className="font-semibold">{t.rentals.teaser}</p>
        <Link href={`/${locale}/rentals`} className="rounded-lg bg-brand px-4 py-2 font-semibold text-white">{t.rentals.all}</Link>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {trust.map((item) => (
          <div key={item.title} className="rounded-lg border border-stone-200 bg-white p-4">
            <h2 className="font-semibold">{item.title}</h2>
            <p className="mt-1 text-sm text-stone-600">{item.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
