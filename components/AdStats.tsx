import type { Dictionary } from "@/app/[locale]/dictionaries";

export type AdStatsRow = {
  listing_id: string;
  views7: number; views30: number;
  whatsapp7: number; whatsapp30: number;
  call7: number; call30: number;
  fav7: number; fav30: number;
};

/** What buyers did with one of the seller's ads, over the last 7 and 30 days. */
export function AdStats({ s, t }: { s: AdStatsRow; t: Dictionary["myAds"]["stats"] }) {
  const rows: [string, number, number][] = [
    [t.views, s.views7, s.views30],
    [t.whatsapp, s.whatsapp7, s.whatsapp30],
    [t.calls, s.call7, s.call30],
    [t.favourites, s.fav7, s.fav30],
  ];
  return (
    <table className="w-full rounded-md bg-stone-50 text-sm">
      <thead className="text-xs text-stone-500">
        <tr>
          <th className="px-3 py-1 text-start font-medium">{t.title}</th>
          <th className="px-3 py-1 text-end font-medium">{t.d7}</th>
          <th className="px-3 py-1 text-end font-medium">{t.d30}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, week, month]) => (
          <tr key={name} className="border-t border-stone-200">
            <th className="px-3 py-1 text-start font-normal">{name}</th>
            <td className="px-3 py-1 text-end font-semibold ltr-nums">{week}</td>
            <td className="px-3 py-1 text-end font-semibold ltr-nums">{month}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
