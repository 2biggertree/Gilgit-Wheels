import type { Metadata } from "next";
import { getDictionary } from "../dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.rentals.terms2.title };
}

export default async function RentalTermsPage() {
  const t = await getDictionary();
  const c = t.rentals.terms2;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{c.title}</h1>
      <ol className="list-decimal space-y-2 ps-5 text-stone-700">
        {c.items.map((x) => <li key={x}>{x}</li>)}
      </ol>
    </div>
  );
}
