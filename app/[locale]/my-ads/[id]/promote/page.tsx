import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { PlanPicker } from "@/components/PlanPicker";
import { fill } from "@/lib/i18n";
import { formatRupees } from "@/lib/format";
import { formatDate, type Product } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.promote.title, robots: { index: false } };
}

export default async function PromotePage({ params }: PageProps<"/[locale]/my-ads/[id]/promote">) {
  const t = await getDictionary();
  return (
    <div className="mx-auto max-w-md space-y-5">
      <h1 className="text-xl font-bold">{t.promote.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
        <View params={params} />
      </Suspense>
    </div>
  );
}

type Promo = { kind: "top" | "featured"; ends_at: string; paused_at: string | null };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user, locale, t] = await Promise.all([params, getSessionUser(), getLocale(), getDictionary()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/my-ads/${id}/promote`} text={t.account.loginFirst} button={t.nav.login} />;

  const supabase = (await createSupabaseServer())!;
  const { data: ad } = await supabase
    .from("listings")
    .select("id, status, year, variant, makes(name), models(name)")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!ad) notFound();
  const row = ad as unknown as { status: string; year: number; variant: string | null; makes: { name: string } | null; models: { name: string } | null };
  const title = [row.makes?.name, row.models?.name, row.variant, row.year].filter(Boolean).join(" ");
  const promotable = row.status === "live" || row.status === "pending";

  const [{ data: products }, { data: promos }, { data: queued }, { data: posted }] = await Promise.all([
    supabase.from("products").select("code, kind, name_en, name_ur, price_pkr, duration_days, listing_limit").in("kind", ["promotion", "service"]).eq("active", true).order("sort"),
    supabase.from("promotions").select("kind, ends_at, paused_at").eq("listing_id", id).gt("ends_at", new Date().toISOString()).order("ends_at", { ascending: false }),
    supabase.from("service_requests").select("id").eq("listing_id", id).eq("status", "queued"),
    supabase.from("service_requests").select("post_url").eq("listing_id", id).eq("status", "done").not("post_url", "is", null).order("done_at", { ascending: false }).limit(1),
  ]);
  const running = new Map<string, Promo>();
  for (const p of (promos ?? []) as Promo[]) if (!running.has(p.kind)) running.set(p.kind, p);
  const p = t.promote;
  const info = p.products as Record<string, { name: string; body: string }>;

  return (
    <>
      <section className="rounded-lg border border-stone-200 bg-white p-3">
        <p className="font-semibold" dir="auto">{title}</p>
        <p className="text-sm text-stone-600">{p.intro}</p>
      </section>
      {!promotable && <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-amber-950">{p.notLive}</p>}
      <ul className="space-y-3">
        {((products ?? []) as Product[]).map((prod) => {
          const text = info[prod.code];
          const kind = prod.code === "promo_featured" ? "featured" : prod.code === "promo_top" ? "top" : null;
          const current = kind ? running.get(kind) : undefined;
          return (
            <li key={prod.code} className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold">{text?.name ?? prod.name_en}</h2>
                <span className="text-sm text-stone-500">{prod.kind === "promotion" ? fill(p.forDays, { n: String(prod.duration_days) }) : ""}</span>
              </div>
              {text && <p className="text-sm text-stone-600">{text.body}</p>}
              {current && (
                <p role="status" className="text-sm font-medium text-emerald-800">
                  {fill(p.runningUntil, { date: formatDate(current.ends_at, locale) })}
                  {current.paused_at && <span className="block font-normal text-stone-600">{p.pausedNote}</span>}
                </p>
              )}
              {prod.code === "service_instagram" && (queued?.length ?? 0) > 0 && <p role="status" className="text-sm font-medium text-emerald-800">{p.queuedNote}</p>}
              {prod.code === "service_instagram" && posted?.[0]?.post_url && (
                <p role="status" className="text-sm font-medium text-emerald-800">
                  {p.postedNote}{" "}
                  <a href={posted[0].post_url as string} target="_blank" rel="noopener noreferrer" className="underline">{p.viewPost}</a>
                </p>
              )}
              {promotable && (
                <PlanPicker
                  locale={locale}
                  productCode={prod.code}
                  listingId={id}
                  label={fill(p.pay, { price: formatRupees(prod.price_pkr).replace(/^Rs\s*/i, "") })}
                  errors={t.pay.errors}
                  primary={prod.code === "promo_featured"}
                />
              )}
            </li>
          );
        })}
      </ul>
      <Link href={`/${locale}/my-ads`} className="inline-block text-brand underline">{p.back}</Link>
    </>
  );
}
