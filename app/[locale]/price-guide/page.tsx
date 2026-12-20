import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { getPriceGuide, getReferenceData } from "@/lib/data";
import { fill } from "@/lib/i18n";
import { formatPrice, formatRange } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.priceGuide.title, description: t.priceGuide.intro };
}

export default function PriceGuidePage({ searchParams }: PageProps<"/[locale]/price-guide">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View searchParams={searchParams} />
    </Suspense>
  );
}

const control = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3";
const button = "w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white";

async function View({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, locale, t, ref] = await Promise.all([searchParams, getLocale(), getDictionary(), getReferenceData()]);
  const p = t.priceGuide;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const make = ref.makes.find((m) => m.slug === first(sp.make));
  const models = make ? ref.models.filter((m) => m.make_id === make.id) : [];
  const model = models.find((m) => m.slug === first(sp.model));
  const yearNum = Number(first(sp.year));
  const year = Number.isInteger(yearNum) && yearNum >= 1960 && yearNum <= 2100 ? yearNum : undefined;
  const rows = model && year ? await getPriceGuide(model.id, year) : null;
  const thisYear = new Date().getFullYear();

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{p.title}</h1>
        <p className="text-stone-600">{p.intro}</p>
      </header>

      <form method="get" className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <label className="block space-y-1">
          <span className="font-medium">{p.make}</span>
          <select name="make" defaultValue={make?.slug ?? ""} className={control}>
            <option value="">{p.choose}</option>
            {ref.makes.map((m) => <option key={m.id} value={m.slug}>{m.name}</option>)}
          </select>
        </label>
        {make && (
          <>
            <label className="block space-y-1">
              <span className="font-medium">{p.model}</span>
              <select name="model" defaultValue={model?.slug ?? ""} className={control}>
                <option value="">{p.choose}</option>
                {models.map((m) => <option key={m.id} value={m.slug}>{m.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium">{p.year}</span>
              <select name="year" defaultValue={year ? String(year) : ""} className={control} dir="ltr">
                <option value="">{p.choose}</option>
                {Array.from({ length: thisYear + 1 - 1989 }, (_, i) => thisYear + 1 - i).map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
          </>
        )}
        <button type="submit" className={button}>{make ? p.show : p.next}</button>
      </form>

      {rows && model && year && (
        <section className="space-y-3" aria-live="polite">
          <h2 className="font-semibold" dir="auto">{make?.name} {model.name} {year}</h2>
          {([false, true] as const).map((ncp) => {
            const g = rows.find((r) => r.ncp === ncp);
            return (
              <div key={String(ncp)} className="space-y-1 rounded-lg border border-stone-200 bg-white p-4">
                <p className="text-sm font-medium text-stone-600">{ncp ? p.groupNcp : p.groupCustom}</p>
                {g ? (
                  <>
                    <p className="text-2xl font-bold text-brand-dark">{fill(p.range, { range: formatRange(g.low, g.high, locale) })}</p>
                    <p className="text-sm text-stone-600">{fill(p.median, { median: formatPrice(g.median, locale), n: String(g.n) })}</p>
                  </>
                ) : (
                  <p className="text-stone-600">{p.notEnough}</p>
                )}
              </div>
            );
          })}
          <p className="text-xs text-stone-500">{p.method}</p>
          <Link href={`/${locale}/search?make=${make?.slug}&model=${model.slug}`} className="inline-block text-brand underline">{fill(p.seeAds, { car: `${make?.name} ${model.name}` })}</Link>
        </section>
      )}
    </div>
  );
}
