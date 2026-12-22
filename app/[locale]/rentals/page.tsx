import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { getReferenceData } from "@/lib/data";
import { parseRentalFilters, searchRentals } from "@/lib/rentals-data";
import { VEHICLE_TYPES, addDays, pakistanToday } from "@/lib/rentals";
import { localName } from "@/lib/options";
import { RentalCard } from "@/components/RentalCard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.rentals.title, description: t.rentals.intro };
}

export default function RentalsPage({ searchParams }: PageProps<"/[locale]/rentals">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View searchParams={searchParams} />
    </Suspense>
  );
}

const control = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3";

async function View({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, locale, t, ref] = await Promise.all([searchParams, getLocale(), getDictionary(), getReferenceData()]);
  const f = parseRentalFilters(sp);
  const rentals = await searchRentals(f);
  const r = t.rentals;
  const tomorrow = addDays(pakistanToday(), 1);
  const dates = f.from && f.to ? `?from=${f.from}&to=${f.to}` : "";

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{r.title}</h1>
        <p className="text-stone-600">{r.intro}</p>
      </header>

      <form method="get" className="grid grid-cols-2 gap-3 rounded-lg border border-stone-200 bg-white p-4">
        <label className="col-span-2 space-y-1">
          <span className="font-medium">{r.town}</span>
          <select name="town" defaultValue={f.town ? String(f.town) : ""} className={control}>
            <option value="">{r.allTowns}</option>
            {ref.towns.map((x) => <option key={x.id} value={x.id}>{localName(x, locale)}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.from}</span>
          <input type="date" name="from" min={tomorrow} defaultValue={f.from ?? ""} className={control} dir="ltr" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.to}</span>
          <input type="date" name="to" min={tomorrow} defaultValue={f.to ?? ""} className={control} dir="ltr" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.type}</span>
          <select name="type" defaultValue={f.type ?? ""} className={control}>
            <option value="">{r.anyType}</option>
            {VEHICLE_TYPES.map((k) => <option key={k} value={k}>{r.types[k]}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.mode}</span>
          <select name="mode" defaultValue={f.mode ?? ""} className={control}>
            <option value="">{r.anyMode}</option>
            <option value="with_driver">{r.modes.with_driver}</option>
            <option value="self_drive">{r.modes.self_drive}</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.seats}</span>
          <input type="number" name="seats" min={1} max={60} inputMode="numeric" defaultValue={f.seats ?? ""} placeholder={r.anySeats} className={control} dir="ltr" />
        </label>
        <label className="space-y-1">
          <span className="font-medium">{r.maxPrice}</span>
          <input type="number" name="max" min={500} step={500} inputMode="numeric" defaultValue={f.maxPrice ?? ""} className={control} dir="ltr" />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="font-medium">{r.sort}</span>
          <select name="sort" defaultValue={f.sort} className={control}>
            <option value="price">{r.byPrice}</option>
            <option value="rating">{r.byRating}</option>
          </select>
        </label>
        <p className="col-span-2 text-xs text-stone-500">{r.datesHint}</p>
        <button type="submit" className="col-span-2 rounded-lg bg-brand px-4 py-3 font-semibold text-white">{r.search}</button>
      </form>

      {rentals.length === 0 ? (
        <p className="rounded-lg border border-stone-200 bg-white p-4 text-stone-600">{r.none}</p>
      ) : (
        <ul className="space-y-3">
          {rentals.map((x) => <li key={x.id}><RentalCard r={x} locale={locale} t={r} query={dates} /></li>)}
        </ul>
      )}
      <p className="text-sm"><Link href={`/${locale}/rental-terms`} className="text-brand underline">{r.terms}</Link></p>
    </div>
  );
}
