import { getDictionary, getLocale } from "./dictionaries";
import { getLatestListings } from "@/lib/data";
import { ListingCard } from "@/components/ListingCard";

export default async function HomePage() {
  const [t, locale, latest] = await Promise.all([getDictionary(), getLocale(), getLatestListings()]);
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
      </section>

      {latest.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t.listing.latest}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {latest.map((l) => (
              <ListingCard key={l.id} listing={l} locale={locale} noPhotoLabel={t.listing.noPhoto} soldLabel={t.listing.sold} />
            ))}
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-brand/30 bg-brand-soft px-4 py-3 text-brand-dark">{t.home.comingSoon}</p>
      )}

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
