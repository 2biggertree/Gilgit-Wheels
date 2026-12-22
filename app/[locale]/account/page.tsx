import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { getReferenceData } from "@/lib/data";
import { LoginPrompt } from "@/components/LoginPrompt";
import { fill } from "@/lib/i18n";
import { localName } from "@/lib/options";
import { formatPkMobile } from "@/lib/phone";
import { formatDate } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.account.title, robots: { index: false } };
}

export default function AccountPage({ searchParams }: PageProps<"/[locale]/account">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

const STATUSES = ["live", "pending", "rejected", "expired", "sold", "hidden"] as const;

async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, user, locale, t] = await Promise.all([searchParams, getSessionUser(), getLocale(), getDictionary()]);
  const a = t.account;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account`} text={a.loginFirst} button={t.nav.login} />;

  const [supabase, reference] = await Promise.all([createSupabaseServer(), getReferenceData()]);
  const [{ data: profile }, { data: ads }, { data: dealer }] = await Promise.all([
    supabase!.from("profiles").select("full_name, email, whatsapp, town_id").eq("id", user.id).maybeSingle(),
    supabase!.from("listings").select("status").eq("owner_id", user.id),
    supabase!.from("dealers").select("id, name, slug, verified").eq("owner_id", user.id).maybeSingle(),
  ]);
  const { data: planRow } = dealer
    ? await supabase!
        .from("dealer_subscriptions")
        .select("product_code, ends_at, starts_at")
        .eq("dealer_id", dealer.id)
        .gt("ends_at", new Date().toISOString())
        .order("ends_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };
  const { data: planProduct } = planRow
    ? await supabase!.from("products").select("name_en, name_ur").eq("code", planRow.product_code).maybeSingle()
    : { data: null };
  const town = reference.towns.find((x) => x.id === profile?.town_id);
  const count = (s: string) => ads?.filter((x) => x.status === s).length ?? 0;
  const total = STATUSES.reduce((n, s) => n + count(s), 0);

  const details: [string, string | undefined, boolean][] = [
    [a.email, profile?.email ?? undefined, true],
    [a.whatsapp, profile?.whatsapp ? formatPkMobile(profile.whatsapp) : undefined, true],
    [a.town, town ? localName(town, locale) : undefined, false],
  ];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold" dir="auto">
          {profile?.full_name ? fill(a.hello, { name: profile.full_name }) : a.title}
        </h1>
        {sp.welcome === "1" && (
          <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{a.welcome}</p>
        )}
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={`/${locale}/post`} className="rounded-lg bg-amber-400 px-4 py-4 text-center font-semibold text-stone-900">
          {t.nav.postAd}
        </Link>
        <Link href={`/${locale}/search`} className="rounded-lg bg-brand px-4 py-4 text-center font-semibold text-white">
          {a.browse}
        </Link>
      </div>

      <section className="space-y-1 rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{a.type}</h2>
        {dealer ? (
          <>
            <p className="font-medium" dir="auto">{dealer.name} · {t.listing.dealer}</p>
            <p className="text-sm text-stone-600">{dealer.verified ? t.dealer.verified : a.awaiting}</p>
            <p className="text-sm">
              {a.plan}:{" "}
              <span className="font-medium">
                {planRow && planProduct
                  ? fill(a.planUntil, { name: locale === "ur" ? planProduct.name_ur : planProduct.name_en, date: formatDate(planRow.ends_at, locale) })
                  : a.noPlan}
              </span>
            </p>
            <p className="flex flex-wrap gap-x-4 text-sm">
              <Link href={`/${locale}/account/dealer`} className="text-brand underline">{a.managePlan}</Link>
              {planRow && <Link href={`/${locale}/dealer/${dealer.slug}`} className="text-brand underline">{a.dealerPage}</Link>}
            </p>
          </>
        ) : (
          <>
            <p className="font-medium">{t.listing.private}</p>
            <Link href={`/${locale}/welcome`} className="text-sm text-brand underline">{a.becomeDealer}</Link>
          </>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3">
        <Link href={`/${locale}/account/notifications`} className="col-span-2 rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          🔔 {t.notifications.title}
        </Link>
        <Link href={`/${locale}/account/favourites`} className="rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          ♥ {t.saved.favourites.title}
        </Link>
        <Link href={`/${locale}/account/requests`} className="col-span-2 rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          🧰 {t.checks.requestsTitle}
        </Link>
        <Link href={`/${locale}/account/searches`} className="rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          🔎 {t.saved.searches.title}
        </Link>
        <Link href={`/${locale}/account/bookings`} className="rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          🧳 {t.account.bookingsLink}
        </Link>
        <Link href={`/${locale}/account/rentals`} className="rounded-lg border border-stone-200 bg-white p-4 text-center font-semibold">
          🚙 {t.account.rentalsLink}
        </Link>
      </section>

      <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">{t.myAds.title}</h2>
          <Link href={`/${locale}/my-ads`} className="text-sm text-brand underline">{a.manage}</Link>
        </div>
        {total === 0 ? (
          <p className="text-sm text-stone-600">{t.myAds.empty}</p>
        ) : (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STATUSES.map((s) => (
              <div key={s} className="rounded-lg bg-stone-100 p-3 text-center">
                <dd className="text-2xl font-bold">{count(s)}</dd>
                <dt className="text-xs text-stone-600">{t.myAds.status[s]}</dt>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">{a.details}</h2>
        <dl className="space-y-1 text-sm">
          {details.map(([label, value, ltr]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-stone-500">{label}</dt>
              <dd className="min-w-0 truncate font-medium" dir={ltr && value ? "ltr" : "auto"}>{value ?? a.notSet}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
