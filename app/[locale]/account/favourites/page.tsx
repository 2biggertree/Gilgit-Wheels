import type { Metadata } from "next";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { CARD_FIELDS, type ListingCardData } from "@/lib/data";
import { FavouriteButton } from "@/components/FavouriteButton";
import { ListingCard } from "@/components/ListingCard";
import { LoginPrompt } from "@/components/LoginPrompt";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.saved.favourites.title, robots: { index: false } };
}

export default function FavouritesPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
      <List />
    </Suspense>
  );
}

async function List() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/favourites`} text={t.account.loginFirst} button={t.nav.login} />;
  const f = t.saved.favourites;

  const supabase = (await createSupabaseServer())!;
  const { data: saved } = await supabase.from("favourites").select("listing_id").order("created_at", { ascending: false }).limit(200);
  const order = (saved ?? []).map((r) => r.listing_id as string);
  const { data: ads } = order.length
    ? await supabase.from("listings_public").select(CARD_FIELDS).in("id", order)
    : { data: [] };
  const byId = new Map(((ads ?? []) as unknown as ListingCardData[]).map((a) => [a.id, a]));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{f.title}</h1>
      {order.length === 0 ? (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">{f.empty}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {order.map((id) => {
            const ad = byId.get(id);
            return ad ? (
              <ListingCard key={id} listing={ad} locale={locale} noPhotoLabel={t.listing.noPhoto} soldLabel={t.listing.sold}
                verifiedLabel={t.dealer.verified} dealerLabel={t.listing.dealer} />
            ) : (
              <div key={id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-100 p-3 text-sm text-stone-600">
                <span>{f.unavailable}</span>
                <FavouriteButton listingId={id} variant="text" removeLabel={f.remove} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
