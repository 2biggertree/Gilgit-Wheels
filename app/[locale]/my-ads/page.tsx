import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { formatPrice, photoUrl } from "@/lib/format";
import { LoginPrompt } from "@/components/LoginPrompt";
import { MyAdActions } from "@/components/MyAdActions";
import type { ListingStatus } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.myAds.title, robots: { index: false } };
}

export default async function MyAdsPage() {
  const t = await getDictionary();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{t.myAds.title}</h1>
      </div>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
        <MyAdsList />
      </Suspense>
    </div>
  );
}

type Row = {
  id: string;
  status: ListingStatus;
  year: number;
  variant: string | null;
  price_pkr: number;
  makes: { name: string } | null;
  models: { name: string } | null;
  listing_photos: { thumb_path: string; position: number }[];
};

const STATUS_TONE: Record<ListingStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  live: "bg-emerald-100 text-emerald-900",
  hidden: "bg-red-100 text-red-900",
  sold: "bg-stone-200 text-stone-800",
  deleted: "bg-stone-200 text-stone-500",
};

async function MyAdsList() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/my-ads`} text={t.post.loginFirst} button={t.nav.login} />;

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase!
    .from("listings")
    .select("id, status, year, variant, price_pkr, makes(name), models(name), listing_photos(thumb_path, position)")
    .eq("owner_id", user.id)
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  if (error) throw error;

  const postLink = (
    <Link href={`/${locale}/post`} className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">
      {t.nav.postAd}
    </Link>
  );

  if (!data?.length) {
    return (
      <div className="space-y-4 rounded-lg border border-stone-200 bg-white p-5">
        <p>{t.myAds.empty}</p>
        {postLink}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {postLink}
      <ul className="space-y-3">
        {data.map((ad) => {
          const cover = [...ad.listing_photos].sort((a, b) => a.position - b.position)[0];
          const title = [ad.makes?.name, ad.models?.name, ad.variant, ad.year].filter(Boolean).join(" ");
          return (
            <li key={ad.id} className="flex gap-3 rounded-lg border border-stone-200 bg-white p-2">
              <div className="w-28 shrink-0 overflow-hidden rounded-md bg-stone-100">
                {cover && (
                  // eslint-disable-next-line @next/next/no-img-element -- pre-sized thumbnail
                  <img src={photoUrl(cover.thumb_path)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="truncate font-semibold" dir="auto">{title}</h2>
                <p className="font-bold text-brand-dark">{formatPrice(ad.price_pkr, locale)}</p>
                <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[ad.status]}`}>
                  {t.myAds.status[ad.status]}
                </span>
                <MyAdActions
                  id={ad.id}
                  locale={locale}
                  status={ad.status}
                  t={t.myAds}
                  errorsT={t.errors}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
