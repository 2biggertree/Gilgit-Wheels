import type { Metadata } from "next";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { getDealerDirectory, getReferenceData } from "@/lib/data";
import { localName } from "@/lib/options";
import { DealerCard } from "@/components/DealerCard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.dealers.title, description: t.dealers.intro };
}

export default function DealersPage({ searchParams }: PageProps<"/[locale]/dealers">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View searchParams={searchParams} />
    </Suspense>
  );
}

async function View({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, locale, t, ref] = await Promise.all([searchParams, getLocale(), getDictionary(), getReferenceData()]);
  const slug = Array.isArray(sp.town) ? sp.town[0] : sp.town;
  const town = ref.towns.find((x) => x.slug === slug);
  const dealers = await getDealerDirectory(town?.id);
  const d = t.dealers;

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{d.title}</h1>
        <p className="text-stone-600">{d.intro}</p>
      </header>
      <form method="get" className="flex gap-2">
        <select name="town" defaultValue={town?.slug ?? ""} className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-3" aria-label={d.town}>
          <option value="">{d.allTowns}</option>
          {ref.towns.map((x) => <option key={x.id} value={x.slug}>{localName(x, locale)}</option>)}
        </select>
        <button type="submit" className="rounded-lg bg-brand px-4 py-3 font-semibold text-white">{d.show}</button>
      </form>
      {dealers.length === 0 ? (
        <p className="rounded-lg border border-stone-200 bg-white p-4 text-stone-600">{d.none}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {dealers.map((x) => (
            <li key={x.slug}>
              <DealerCard
                href={`/${locale}/dealer/${x.slug}`}
                name={x.name}
                town={(() => { const tw = ref.towns.find((y) => y.id === x.town_id); return tw ? localName(tw, locale) : undefined; })()}
                verified={x.verified}
                promoted={x.promoted}
                verifiedLabel={t.dealer.verified}
                promotedLabel={d.promoted}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
