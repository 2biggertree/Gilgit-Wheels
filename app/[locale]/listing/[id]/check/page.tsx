import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { CheckRequestForm } from "@/components/CheckRequestForm";
import { fill } from "@/lib/i18n";
import { formatRupees } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.checks.title, robots: { index: false } };
}

export default function CheckPage({ params, searchParams }: PageProps<"/[locale]/listing/[id]/check">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

async function View({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp, user, locale, t] = await Promise.all([params, searchParams, getSessionUser(), getLocale(), getDictionary()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const kind = sp.kind === "paperwork" ? "paperwork" : "inspection";
  const next = `/${locale}/listing/${id}/check?kind=${kind}`;
  if (!user) return <LoginPrompt locale={locale} next={next} text={t.checks.loginFirst} button={t.nav.login} />;

  const supabase = (await createSupabaseServer())!;
  const [{ data: ad }, { data: product }] = await Promise.all([
    supabase.from("listings_public").select("id, year, variant, make_name, model_name").eq("id", id).eq("status", "live").maybeSingle(),
    supabase.from("products").select("price_pkr").eq("code", `check_${kind}`).eq("active", true).maybeSingle(),
  ]);
  if (!ad || !product) notFound();
  const title = [ad.make_name, ad.model_name, ad.variant, ad.year].filter(Boolean).join(" ");
  // Dates are Pakistan dates (UTC+5); the form opens on tomorrow.
  const today = new Date(new Date().getTime() + 5 * 3_600_000);
  const c = t.checks;

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{c[kind].name}</h1>
        <p className="font-medium" dir="auto">{title}</p>
        <p className="text-stone-600">{c[kind].body}</p>
        <p className="font-semibold">{fill(c.price, { price: formatRupees(product.price_pkr) })}</p>
        {kind === "inspection" && <p className="text-sm text-stone-600">{c.sellerNote}</p>}
      </header>
      <CheckRequestForm listingId={id} kind={kind} locale={locale} min={isoDay(today)} first={isoDay(new Date(today.getTime() + 86_400_000))} max={isoDay(new Date(today.getTime() + 30 * 86_400_000))} t={c} />
      <Link href={`/${locale}/listing/${id}`} className="inline-block text-brand underline">{c.back}</Link>
    </div>
  );
}
