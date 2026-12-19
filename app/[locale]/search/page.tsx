import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { getReferenceData, searchListings } from "@/lib/data";
import { activeFilterCount, filtersToQuery, ncpBlocked, parseFilters, SORTS, type SearchFilters } from "@/lib/search";
import { BODY_TYPES, FUELS, TRANSMISSIONS, keysOf, label, localName } from "@/lib/options";
import { fill, type Locale } from "@/lib/i18n";
import type { Dictionary } from "../dictionaries";
import type { ReferenceData } from "@/lib/types";
import { ResultList } from "@/components/ResultList";
import { SaveSearchForm } from "@/components/SaveSearchForm";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.search.searchTitle };
}

export default function SearchPage({ searchParams }: PageProps<"/[locale]/search">) {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" aria-hidden />}>
      <SearchView searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchView({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseFilters(await searchParams);
  const [t, locale, ref, { items, total }] = await Promise.all([
    getDictionary(),
    getLocale(),
    getReferenceData(),
    searchListings(filters),
  ]);

  const useDistrict = ref.districts.find((d) => d.slug === filters.use);
  const warningText = useDistrict
    ? fill(t.search.ncpWarn, { district: localName(useDistrict, locale) })
    : undefined;
  const anyBlocked = !!useDistrict && items.some((l) => ncpBlocked(l, useDistrict.id));
  const count = activeFilterCount(filters);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t.search.title}</h1>

      <nav className="grid grid-cols-3 gap-2 text-center text-sm font-semibold" aria-label={t.post.vehicleType}>
        {([undefined, "car", "bike"] as const).map((k) => (
          <Link
            key={k ?? "all"}
            href={`/${locale}/search${filtersToQuery(filters, { type: k, make: undefined, model: undefined, body: undefined, page: 1 })}`}
            aria-current={filters.type === k ? "page" : undefined}
            className={`rounded-lg border px-3 py-2 ${filters.type === k ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"}`}
          >
            {k ? t.post.kinds[k] : t.search.all}
          </Link>
        ))}
      </nav>

      <details className="rounded-lg border border-stone-200 bg-white" open={count > 0 || undefined}>
        <summary className="cursor-pointer select-none px-4 py-3 font-semibold">
          {t.search.filters}
          {count > 0 && <span className="ms-2 rounded-full bg-brand px-2 py-0.5 text-xs text-white">{count}</span>}
        </summary>
        <FilterForm f={filters} ref_={ref} locale={locale} t={t} />
      </details>

      <SaveSearchForm locale={locale} query={filtersToQuery(filters, { page: 1 }).replace(/^\?/, "")} t={t.saved} />

      {anyBlocked && warningText && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {fill(t.search.ncpBanner, { district: localName(useDistrict!, locale) })}
        </p>
      )}

      <p className="text-sm text-stone-600">{total === 1 ? t.search.one : fill(t.search.results, { n: String(total) })}</p>

      {items.length > 0 ? (
        <ResultList
          items={items}
          total={total}
          page={filters.page}
          locale={locale}
          t={t}
          hrefFor={(p) => `/${locale}/search${filtersToQuery(filters, { page: p })}`}
          warningFor={(l) => (useDistrict && ncpBlocked(l, useDistrict.id) ? warningText : undefined)}
        />
      ) : (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">{t.search.none}</p>
      )}
    </div>
  );
}

const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

function Select({ name, text, value, any, children }: { name: string; text: string; value?: string | number; any: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{text}</span>
      <select name={name} defaultValue={value ?? ""} className={field}>
        <option value="">{any}</option>
        {children}
      </select>
    </label>
  );
}

/** A plain GET form: works without JavaScript and the result is a shareable link. */
function FilterForm({ f, ref_, locale, t }: { f: SearchFilters; ref_: ReferenceData; locale: Locale; t: Dictionary }) {
  const s = t.search;
  // Only offer the models (and their makes) of the kind of vehicle being browsed.
  const models = ref_.models.filter((m) => !f.type || m.kind === f.type);
  const makes = ref_.makes.filter((mk) => models.some((m) => m.make_id === mk.id));
  const years = Array.from({ length: new Date().getFullYear() + 1 - 1989 }, (_, i) => new Date().getFullYear() + 1 - i);

  return (
    <form action={`/${locale}/search`} method="get" className="space-y-3 border-t border-stone-200 p-4">
      {f.type && <input type="hidden" name="type" value={f.type} />}
      <label className="block space-y-1">
        <span className="text-sm font-medium">{s.q}</span>
        <input type="search" name="q" defaultValue={f.q} maxLength={60} className={field} dir="auto" />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <Select any={s.any} name="make" text={s.make} value={f.make}>
          {makes.map((m) => <option key={m.id} value={m.slug}>{m.name}</option>)}
        </Select>
        <Select any={s.any} name="model" text={s.model} value={f.model}>
          {makes.map((mk) => (
            <optgroup key={mk.id} label={mk.name}>
              {models.filter((m) => m.make_id === mk.id).map((m) => (
                <option key={m.id} value={m.slug}>{m.name}</option>
              ))}
            </optgroup>
          ))}
        </Select>
        <Select any={s.any} name="yearMin" text={s.yearMin} value={f.yearMin}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <Select any={s.any} name="yearMax" text={s.yearMax} value={f.yearMax}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{s.priceMin}</span>
          <input type="number" name="priceMin" min={0} max={100000} inputMode="numeric" defaultValue={f.priceMin} className={field} dir="ltr" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{s.priceMax}</span>
          <input type="number" name="priceMax" min={0} max={100000} inputMode="numeric" defaultValue={f.priceMax} className={field} dir="ltr" />
        </label>
        <Select any={s.any} name="district" text={s.district} value={f.district}>
          {ref_.districts.map((d) => <option key={d.id} value={d.slug}>{localName(d, locale)}</option>)}
        </Select>
        <Select any={s.any} name="town" text={s.town} value={f.town}>
          {ref_.districts.map((d) => (
            <optgroup key={d.id} label={localName(d, locale)}>
              {ref_.towns.filter((tw) => tw.district_id === d.id).map((tw) => (
                <option key={tw.id} value={tw.slug}>{localName(tw, locale)}</option>
              ))}
            </optgroup>
          ))}
        </Select>
        {f.type !== "bike" && (
          <Select any={s.any} name="body" text={s.body} value={f.body}>
            {keysOf(BODY_TYPES).filter((k) => !(f.type === "car" && k === "bike")).map((k) => (
              <option key={k} value={k}>{label(BODY_TYPES, k, locale)}</option>
            ))}
          </Select>
        )}
        <Select any={s.any} name="fuel" text={s.fuel} value={f.fuel}>
          {keysOf(FUELS).map((k) => <option key={k} value={k}>{label(FUELS, k, locale)}</option>)}
        </Select>
        <Select any={s.any} name="transmission" text={s.transmission} value={f.transmission}>
          {keysOf(TRANSMISSIONS).map((k) => <option key={k} value={k}>{label(TRANSMISSIONS, k, locale)}</option>)}
        </Select>
        <Select any={s.any} name="paperwork" text={s.paperwork} value={f.paperwork}>
          {ref_.paperwork.map((p) => <option key={p.code} value={p.code}>{locale === "ur" ? p.label_ur : p.label_en}</option>)}
        </Select>
        <Select any={s.any} name="seller" text={s.seller} value={f.seller}>
          <option value="dealer">{t.listing.dealer}</option>
          <option value="private">{t.listing.private}</option>
        </Select>
      </div>

      <div>
        <Select any={s.any} name="use" text={s.use} value={f.use}>
          {ref_.districts.map((d) => <option key={d.id} value={d.slug}>{localName(d, locale)}</option>)}
        </Select>
        <p className="mt-1 text-xs text-stone-500">{s.useHint}</p>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium">{s.sort}</span>
        <select name="sort" defaultValue={f.sort} className={field}>
          {SORTS.map((k) => <option key={k} value={k}>{s.sorts[k]}</option>)}
        </select>
      </label>

      <div className="flex gap-3">
        <button type="submit" className="flex-1 rounded-lg bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark">{s.apply}</button>
        <a href={`/${locale}/search`} className="rounded-lg border border-stone-300 px-4 py-3 font-medium">{s.reset}</a>
      </div>
    </form>
  );
}
