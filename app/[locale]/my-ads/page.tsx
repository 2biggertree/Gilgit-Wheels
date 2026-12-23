import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { daysUntil, formatPrice, formatRupees, photoUrl } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { LoginPrompt } from "@/components/LoginPrompt";
import { PayFeeButton } from "@/components/PayFeeButton";
import { feeFor, parseTiers } from "@/lib/fees";
import { MyAdActions } from "@/components/MyAdActions";
import { MyAdRow } from "@/components/MyAdRow";
import { AdStats, type AdStatsRow } from "@/components/AdStats";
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
  fee_status: "unpaid" | "paid" | "exempt";
  year: number;
  variant: string | null;
  price_pkr: number;
  expires_at: string | null;
  rejection_code: string | null;
  rejection_note: string | null;
  reports_hidden_at: string | null;
  makes: { name: string } | null;
  models: { name: string } | null;
  listing_photos: { thumb_path: string; position: number }[];
};

const STATUS_TONE: Record<ListingStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  live: "bg-emerald-100 text-emerald-900",
  hidden: "bg-red-100 text-red-900",
  sold: "bg-stone-200 text-stone-800",
  expired: "bg-amber-100 text-amber-900",
  rejected: "bg-red-100 text-red-900",
  deleted: "bg-stone-200 text-stone-500",
};

async function MyAdsList() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/my-ads`} text={t.post.loginFirst} button={t.nav.login} />;

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase!
    .from("listings")
    .select("id, status, fee_status, year, variant, price_pkr, expires_at, rejection_code, rejection_note, reports_hidden_at, makes(name), models(name), listing_photos(thumb_path, position)")
    .eq("owner_id", user.id)
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  if (error) throw error;

  const { data: hiddenRows } = await supabase!.from("my_hidden_ads").select("listing_id");
  const overLimit = new Set((hiddenRows ?? []).map((r) => r.listing_id as string));

  const { data: statRows } = await supabase!.rpc("my_ad_stats");
  const stats = new Map(((statRows ?? []) as AdStatsRow[]).map((r) => [r.listing_id, r]));

  // Ads still waiting for their fee: is a payment already with us, or does the seller still have to pay?
  const unpaidIds = data.filter((a) => a.status === "pending" && a.fee_status === "unpaid").map((a) => a.id);
  const [{ data: feeOrders }, { data: tierSetting }] = unpaidIds.length
    ? await Promise.all([
        supabase!.from("orders").select("id, listing_id").eq("product_code", "ad_fee").eq("status", "submitted").in("listing_id", unpaidIds),
        supabase!.from("settings").select("value").eq("key", "ad_fee_tiers").maybeSingle(),
      ])
    : [{ data: [] }, { data: null }];
  const checking = new Map((feeOrders ?? []).map((o) => [o.listing_id as string, o.id as string]));
  const tiers = parseTiers(tierSetting?.value);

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
          const daysLeft = ad.status === "live" && ad.expires_at
            ? daysUntil(ad.expires_at)
            : null;
          const unpaid = ad.status === "pending" && ad.fee_status === "unpaid";
          const checkingOrder = checking.get(ad.id);
          const title = [ad.makes?.name, ad.models?.name, ad.variant, ad.year].filter(Boolean).join(" ");
          return (
            <MyAdRow
              key={ad.id}
              thumb={cover ? photoUrl(cover.thumb_path) : undefined}
              title={title}
              price={formatPrice(ad.price_pkr, locale)}
              status={overLimit.has(ad.id) ? t.myAds.planHidden : unpaid ? (checkingOrder ? t.myAds.feeChecking : t.myAds.feeNeeded) : ad.reports_hidden_at ? t.myAds.reportHidden : t.myAds.status[ad.status]}
              tone={overLimit.has(ad.id) ? "bg-amber-100 text-amber-900" : unpaid && checkingOrder ? "bg-sky-100 text-sky-900" : STATUS_TONE[ad.status]}
            >
              {unpaid && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="w-full text-sm text-amber-900">{checkingOrder ? t.myAds.feeCheckingNote : fill(t.myAds.feeNeededNote, { fee: formatRupees(feeFor(ad.price_pkr, tiers)) })}</p>
                  {checkingOrder ? (
                    <Link href={`/${locale}/pay/${checkingOrder}`} className="rounded-lg border border-brand px-4 py-2 font-semibold text-brand">{t.myAds.viewPayment}</Link>
                  ) : (
                    <PayFeeButton listingId={ad.id} locale={locale} label={fill(t.myAds.payFee, { fee: formatRupees(feeFor(ad.price_pkr, tiers)) })} error={t.errors.GENERIC} />
                  )}
                </div>
              )}
              {ad.status === "rejected" && (
                <div role="status" className="space-y-0.5 rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">
                  <p className="font-medium">{(ad.rejection_code && t.reviewReasons[ad.rejection_code as keyof typeof t.reviewReasons]) || t.reviewReasons.other}</p>
                  {ad.rejection_note && <p dir="auto">{ad.rejection_note}</p>}
                  <p>{t.myAds.rejectedFix}</p>
                </div>
              )}
              {ad.status === "expired" && <p className="text-sm text-amber-900">{t.myAds.expiredNote}</p>}
              {daysLeft !== null && daysLeft <= 7 && (
                <p className="text-sm text-amber-900">{daysLeft <= 0 ? t.myAds.expiresToday : fill(t.myAds.expiresIn, { n: String(daysLeft) })}</p>
              )}
              {!unpaid && stats.has(ad.id) && <AdStats s={stats.get(ad.id)!} t={t.myAds.stats} />}
              <MyAdActions id={ad.id} locale={locale} status={ad.status} canRenew={ad.status === "expired" || (daysLeft !== null && daysLeft <= 7)} t={t.myAds} errorsT={t.errors} />
            </MyAdRow>
          );
        })}
      </ul>
    </div>
  );
}
