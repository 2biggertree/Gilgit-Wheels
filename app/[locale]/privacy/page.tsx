import type { Metadata } from "next";
import { getDictionary } from "../dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.legal.privacyTitle };
}

export default async function Page() {
  const t = await getDictionary();
  return (
    <article className="space-y-4">
      <h1 className="text-2xl font-bold">{t.legal.privacyTitle}</h1>
      <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">{t.legal.draft}</p>
      <p className="text-sm text-stone-500">{t.legal.updated}</p>
      {t.legal.privacy.map((s) => (
        <section key={s.h} className="space-y-1">
          <h2 className="font-semibold">{s.h}</h2>
          <p className="text-stone-700">{s.p}</p>
        </section>
      ))}
    </article>
  );
}
