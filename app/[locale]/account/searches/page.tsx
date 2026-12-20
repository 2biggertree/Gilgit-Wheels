import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { getReferenceData, searchListings } from "@/lib/data";
import { deleteSearch, openSearch } from "@/lib/actions/saved";
import { describeFilters } from "@/lib/describe";
import { fill } from "@/lib/i18n";
import { parseFilters } from "@/lib/search";
import { LoginPrompt } from "@/components/LoginPrompt";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.saved.searches.title, robots: { index: false } };
}

export default function SearchesPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
      <List />
    </Suspense>
  );
}

async function List() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/searches`} text={t.account.loginFirst} button={t.nav.login} />;
  const s = t.saved.searches;

  const [supabase, ref] = await Promise.all([createSupabaseServer(), getReferenceData()]);
  const { data } = await supabase!.from("saved_searches").select("id, name, query, last_seen_at").order("created_at", { ascending: false });
  const rows = data ?? [];

  // How many ads were published since the visitor last opened each search.
  const words = { car: t.post.kinds.car, bike: t.post.kinds.bike, dealer: t.listing.dealer, private: t.listing.private };
  const items = await Promise.all(
    rows.map(async (r) => {
      const filters = parseFilters(Object.fromEntries(new URLSearchParams(r.query)));
      const { total } = await searchListings({ ...filters, since: r.last_seen_at });
      return { ...r, total, parts: describeFilters(filters, ref, locale, words) };
    }),
  );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{s.title}</h1>
      <p className="text-sm text-stone-600">{s.alertNote}</p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">
          {s.empty}{" "}
          <Link href={`/${locale}/search`} className="text-brand underline">{t.search.title}</Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold" dir="auto">{r.name}</h2>
                  <p className="text-sm text-stone-600" dir="auto">{r.parts.length ? r.parts.join(" · ") : s.allAds}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${r.total ? "bg-emerald-100 text-emerald-900" : "bg-stone-200 text-stone-600"}`}>
                  {r.total ? fill(s.newCount, { n: String(r.total) }) : s.noNew}
                </span>
              </div>
              <div className="flex gap-2">
                <form action={openSearch}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">{s.view}</button>
                </form>
                <form action={deleteSearch}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-red-700">{s.delete}</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
