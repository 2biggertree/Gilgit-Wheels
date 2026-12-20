import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { getReferenceData } from "@/lib/data";
import { PostWizard } from "@/components/PostWizard";
import { NewClaimLink } from "@/components/admin/NewClaimLink";
import { formatRupees } from "@/lib/format";

export default function AssistedPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View />
    </Suspense>
  );
}

type Claim = { listing_id: string; seller_name: string | null; seller_phone: string | null; claimed_at: string | null; expires_at: string; created_at: string };

async function View() {
  const [user, locale, t, supabase] = await Promise.all([getSessionUser(), getLocale(), getDictionary(), createSupabaseServer()]);
  if (!user || !supabase) return null;
  const [reference, { data: ads }, { data: claims }] = await Promise.all([
    getReferenceData(),
    supabase.from("listings").select("id, status, year, variant, price_pkr, makes(name), models(name)").eq("posted_by", user.id).neq("status", "deleted").order("created_at", { ascending: false }).limit(20),
    supabase.from("ad_claims").select("listing_id, seller_name, seller_phone, claimed_at, expires_at, created_at").order("created_at", { ascending: false }).limit(200),
  ]);
  const byListing = new Map<string, Claim>();
  for (const c of (claims ?? []) as Claim[]) {
    const prev = byListing.get(c.listing_id);
    if (!prev || (c.claimed_at && !prev.claimed_at)) byListing.set(c.listing_id, c);
  }
  const rows = (ads ?? []) as unknown as { id: string; status: string; year: number; variant: string | null; price_pkr: number; makes: { name: string } | null; models: { name: string } | null }[];

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{t.post.assisted.title}</h2>
        <p className="text-sm text-stone-600">{t.post.assisted.intro}</p>
      </div>
      <PostWizard locale={locale} userId={user.id} reference={reference} t={t.post} errorsT={t.errors} assisted />

      {rows.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold">{t.post.assisted.recent}</h2>
          <ul className="space-y-2">
            {rows.map((a) => {
              const c = byListing.get(a.id);
              const title = [a.makes?.name, a.models?.name, a.variant, a.year].filter(Boolean).join(" ");
              return (
                <li key={a.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <a href={`/${locale}/listing/${a.id}`} className="font-medium text-brand underline" dir="auto">{title}</a>
                      <p className="text-xs text-stone-500">{formatRupees(a.price_pkr)} · {c?.seller_name} <span dir="ltr">{c?.seller_phone}</span></p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${c?.claimed_at ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                      {c?.claimed_at ? t.post.assisted.claimed : t.post.assisted.unclaimed}
                    </span>
                  </div>
                  {c && !c.claimed_at && <NewClaimLink locale={locale} listingId={a.id} name={c.seller_name ?? ""} phone={c.seller_phone ?? ""} t={t.post.assisted} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
