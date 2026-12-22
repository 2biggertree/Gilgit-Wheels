import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { PlanPicker } from "@/components/PlanPicker";
import { fill } from "@/lib/i18n";
import { formatDate, productName, type Product } from "@/lib/plans";
import { formatRupees } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.plans.title, robots: { index: false } };
}

type LeadStats = { d7: number; d30: number; whatsapp30: number; call30: number };

export default function DealerPlanPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View />
    </Suspense>
  );
}

async function View() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  const p = t.plans;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/dealer`} text={t.account.loginFirst} button={t.nav.login} />;

  const supabase = (await createSupabaseServer())!;
  const { data: dealer } = await supabase.from("dealers").select("id, name, slug").eq("owner_id", user.id).maybeSingle();
  if (!dealer) {
    return (
      <div className="space-y-4 rounded-lg border border-stone-200 bg-white p-5">
        <p>{p.noDealer}</p>
        <Link href={`/${locale}/welcome`} className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">{p.setUp}</Link>
      </div>
    );
  }

  const nowIso = new Date().toISOString();
  const [{ data: plans }, { data: subs }, { data: ads }, { data: free }, { data: open }, { data: leadStats }, { data: promoRows }, { data: promoProduct }] = await Promise.all([
    supabase.from("products").select("code, kind, name_en, name_ur, price_pkr, duration_days, listing_limit").eq("kind", "plan").order("sort"),
    supabase.from("dealer_subscriptions").select("product_code, listing_limit, starts_at, ends_at").eq("dealer_id", dealer.id).gt("ends_at", nowIso).order("ends_at", { ascending: false }),
    supabase.from("listings").select("id").eq("owner_id", user.id).in("status", ["pending", "live"]),
    supabase.from("settings").select("value").eq("key", "free_ad_limit").maybeSingle(),
    supabase.from("orders").select("id, ref_code").eq("user_id", user.id).in("status", ["awaiting_payment", "rejected"]).gt("expires_at", nowIso).order("created_at", { ascending: false }).limit(1),
    supabase.rpc("dealer_lead_stats", { p_dealer: dealer.id }),
    supabase.from("dealer_promotions").select("ends_at").eq("dealer_id", dealer.id).gt("ends_at", nowIso).order("ends_at", { ascending: false }).limit(1),
    supabase.from("products").select("price_pkr, duration_days").eq("code", "promo_dealer").maybeSingle(),
  ]);

  const products = (plans ?? []) as Product[];
  const running = (subs ?? []).filter((s) => s.starts_at <= nowIso);
  const planEnd = (subs ?? [])[0]?.ends_at as string | undefined; // the end of the whole chain
  const activeCode = running[0]?.product_code as string | undefined;
  const activeProduct = products.find((x) => x.code === activeCode);
  const freeLimit = Number(free?.value ?? 3);
  const limit = running.length ? Math.max(...running.map((s) => s.listing_limit as number)) : freeLimit;
  const waiting = open?.[0];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{p.title}</h1>
        <p className="text-stone-600" dir="auto">{dealer.name}</p>
      </header>

      <section className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{p.current}</h2>
        <p className="font-medium">
          {activeProduct && planEnd
            ? fill(p.until, { name: productName(activeProduct, locale), date: formatDate(planEnd, locale) })
            : p.none}
        </p>
        <p className="text-sm text-stone-600">{fill(p.adsUsed, { used: String(ads?.length ?? 0), limit: String(limit) })}</p>
        {!activeProduct && <p className="text-sm text-stone-600">{fill(p.freeNote, { n: String(freeLimit) })}</p>}
        <p className="text-sm">
          {activeProduct ? p.pageLive : p.pageHidden}{" "}
          {activeProduct && <Link href={`/${locale}/dealer/${dealer.slug}`} className="text-brand underline">{p.viewPage}</Link>}
        </p>
      </section>

      {leadStats && (
        <section className="space-y-1 rounded-lg border border-stone-200 bg-white p-4">
          <h2 className="font-semibold">{p.leads}</h2>
          <p className="text-sm text-stone-600">{fill(p.leadsLine, { d7: String((leadStats as LeadStats).d7), d30: String((leadStats as LeadStats).d30) })}</p>
          <p className="text-xs text-stone-500">{fill(p.leadsSplit, { whatsapp: String((leadStats as LeadStats).whatsapp30), call: String((leadStats as LeadStats).call30) })}</p>
        </section>
      )}

      {promoProduct && (
        <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <h2 className="font-semibold">{p.promoteTitle}</h2>
          <p className="text-sm">{fill(p.promoteBody, { price: formatRupees(promoProduct.price_pkr), days: String(promoProduct.duration_days) })}</p>
          {promoRows?.[0] && <p className="text-sm font-medium">{fill(p.promotedUntil, { date: formatDate(promoRows[0].ends_at as string, locale) })}</p>}
          {activeProduct?.code === "plan_premium" && <p className="text-sm">{p.premiumIncluded}</p>}
          {activeProduct ? (
            <PlanPicker locale={locale} productCode="promo_dealer" errors={t.pay.errors} primary label={promoRows?.[0] ? p.promoteAgain : p.promote} />
          ) : (
            <p className="text-sm text-stone-600">{p.promoteNeedsPlan}</p>
          )}
        </section>
      )}

      {waiting && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {fill(p.orderWaiting, { ref: waiting.ref_code })}{" "}
          <Link href={`/${locale}/pay/${waiting.id}`} className="font-semibold underline">{p.continuePay}</Link>
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {products.map((plan) => (
          <section key={plan.code} className={`space-y-2 rounded-lg border bg-white p-4 ${plan.code === activeCode ? "border-brand" : "border-stone-200"}`}>
            <h2 className="text-lg font-semibold">{productName(plan, locale)}</h2>
            <p className="text-2xl font-bold text-brand-dark" dir="ltr">{formatRupees(plan.price_pkr)}</p>
            <p className="text-sm text-stone-600">{p.perMonth}</p>
            <ul className="space-y-1 text-sm">
              <li>✓ {fill(p.limit, { n: String(plan.listing_limit ?? 0) })}</li>
              <li>✓ {p.page}</li>
            </ul>
            <PlanPicker
              locale={locale}
              productCode={plan.code}
              errors={t.pay.errors}
              primary={plan.code !== activeCode}
              label={plan.code === activeCode ? p.renew : activeCode ? p.switch : p.choose}
            />
          </section>
        ))}
      </div>
      <p className="text-sm text-stone-600">{p.creditNote}</p>
      <Link href={`/${locale}/account/payments`} className="inline-block text-brand underline">{p.payments}</Link>
    </div>
  );
}
