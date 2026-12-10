import Link from "next/link";
import { getDictionary, getLocale } from "./dictionaries";

export default async function NotFound() {
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  return (
    <div className="space-y-4 py-10 text-center">
      <p className="text-lg">{t.listing.notFound}</p>
      <Link href={`/${locale}`} className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">
        {t.brand}
      </Link>
    </div>
  );
}
