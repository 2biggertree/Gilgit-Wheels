import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { getDealer, getReferenceData, searchListings } from "@/lib/data";
import { filtersToQuery, parseFilters } from "@/lib/search";
import { fill } from "@/lib/i18n";
import { localName } from "@/lib/options";
import { telLink, whatsappLink } from "@/lib/whatsapp";
import { ResultList } from "@/components/ResultList";

export async function generateMetadata({ params }: PageProps<"/[locale]/dealer/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [dealer, t] = await Promise.all([getDealer(slug), getDictionary()]);
  if (!dealer) return { title: t.dealer.notFound, robots: { index: false } };
  return { title: dealer.name, description: fill(t.dealer.adsBy, { name: dealer.name }) };
}

export default function DealerPage(props: PageProps<"/[locale]/dealer/[slug]">) {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" aria-hidden />}>
      <DealerView {...props} />
    </Suspense>
  );
}

async function DealerView({ params, searchParams }: PageProps<"/[locale]/dealer/[slug]">) {
  const { slug } = await params;
  const page = parseFilters(await searchParams).page;
  const [dealer, t, locale, ref] = await Promise.all([getDealer(slug), getDictionary(), getLocale(), getReferenceData()]);
  if (!dealer) notFound();
  const { items, total } = await searchListings({ dealer: slug, sort: "newest", page });
  const town = ref.towns.find((x) => x.id === dealer.town_id);
  const filters = parseFilters({});

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold" dir="auto">{dealer.name}</h1>
        <p className="flex flex-wrap items-center gap-2 text-stone-600">
          {dealer.verified && (
            <span className="rounded bg-brand-soft px-1.5 py-0.5 text-xs font-semibold text-brand-dark">✓ {t.dealer.verified}</span>
          )}
          {town && <span>{localName(town, locale)}</span>}
          {dealer.address && <span dir="auto">· {dealer.address}</span>}
        </p>
        <div className="flex gap-3">
          <a
            href={whatsappLink(dealer.whatsapp, "")}
            target="_blank"
            rel="noopener"
            className="rounded-lg bg-[#25D366] px-4 py-2 font-semibold text-white"
          >
            {t.dealer.whatsapp}
          </a>
          <a href={telLink(dealer.whatsapp)} className="rounded-lg bg-brand px-4 py-2 font-semibold text-white">
            {t.dealer.call}
          </a>
        </div>
      </header>

      <h2 className="text-lg font-semibold">{fill(t.dealer.adsBy, { name: dealer.name })}</h2>
      {items.length > 0 ? (
        <ResultList
          items={items}
          total={total}
          page={page}
          locale={locale}
          t={t}
          hrefFor={(p) => `/${locale}/dealer/${slug}${filtersToQuery(filters, { page: p })}`}
        />
      ) : (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">{t.dealer.none}</p>
      )}
    </div>
  );
}
