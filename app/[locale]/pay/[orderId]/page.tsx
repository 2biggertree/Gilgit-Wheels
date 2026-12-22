import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { PaymentForm } from "@/components/PaymentForm";
import { fill } from "@/lib/i18n";
import { formatDate, orderState, methodLabel, parseAccounts, productName, type Order, type Product } from "@/lib/plans";
import { formatRupees } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.pay.title, robots: { index: false } };
}

export default function PayPage({ params }: PageProps<"/[locale]/pay/[orderId]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View params={params} />
    </Suspense>
  );
}

async function View({ params }: { params: Promise<{ orderId: string }> }) {
  const [{ orderId }, user, locale, t] = await Promise.all([params, getSessionUser(), getLocale(), getDictionary()]);
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) notFound();
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/pay/${orderId}`} text={t.account.loginFirst} button={t.nav.login} />;

  const supabase = (await createSupabaseServer())!;
  const { data } = await supabase
    .from("orders")
    .select("id, ref_code, product_code, listing_id, amount_pkr, status, method, txn_id, proof_path, note, expires_at, created_at, submitted_at")
    .eq("id", orderId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) notFound();
  const order = data as Order;
  const [{ data: product }, { data: setting }] = await Promise.all([
    supabase.from("products").select("code, kind, name_en, name_ur").eq("code", order.product_code).maybeSingle(),
    supabase.from("settings").select("value").eq("key", "payment_accounts").maybeSingle(),
  ]);
  const { data: adRow } = order.listing_id
    ? await supabase.from("listings").select("year, variant, makes(name), models(name)").eq("id", order.listing_id).maybeSingle()
    : { data: null };
  const ad = adRow as unknown as { year: number; variant: string | null; makes: { name: string } | null; models: { name: string } | null } | null;
  const adTitle = ad ? [ad.makes?.name, ad.models?.name, ad.variant, ad.year].filter(Boolean).join(" ") : null;
  const p = t.pay;
  const state = orderState(order);
  const accounts = parseAccounts(setting?.value);
  const payable = state === "awaiting_payment" || state === "rejected";

  return (
    <div className="mx-auto max-w-md space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-bold">{p.title}</h1>
        <OrderStatusBadge state={state} label={p.status[state]} />
      </header>

      <section className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
        <dl className="space-y-1">
          <div className="flex justify-between gap-3"><dt className="text-stone-500">{p.product}</dt><dd className="font-medium">{product ? productName(product as Product, locale) : order.product_code}</dd></div>
          {adTitle && <div className="flex justify-between gap-3"><dt className="text-stone-500">{p.ad}</dt><dd className="font-medium" dir="auto">{adTitle}</dd></div>}
          <div className="flex justify-between gap-3"><dt className="text-stone-500">{p.amount}</dt><dd className="font-bold" dir="ltr">{formatRupees(order.amount_pkr)}</dd></div>
        </dl>
        <div className="rounded-lg bg-brand-soft px-3 py-2 text-center">
          <p className="text-sm text-stone-600">{p.ref}</p>
          <p className="text-2xl font-bold tracking-widest text-brand-dark" dir="ltr">{order.ref_code}</p>
          <p className="text-xs text-stone-600">{p.refHint}</p>
        </div>
        {payable && <p className="text-sm text-stone-600">{fill(p.expiresAt, { date: formatDate(order.expires_at, locale) })}</p>}
      </section>

      {state === "rejected" && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{fill(p.rejectedNote, { reason: order.note ?? "" })}</p>
      )}
      {state === "submitted" && (
        <>
          <p role="status" className="rounded-lg bg-sky-50 px-4 py-3 text-sky-950">{p.submittedNote}</p>
          <YourDetails order={order} t={p} />
        </>
      )}
      {state === "confirmed" && (
        <>
          <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">{p.confirmedNote}</p>
          <YourDetails order={order} t={p} />
        </>
      )}
      {state === "refunded" && <p className="rounded-lg bg-stone-100 px-4 py-3">{p.refundedNote}</p>}
      {state === "expired" && <p className="rounded-lg bg-stone-100 px-4 py-3">{p.expiredNote}</p>}

      {payable && (
        <>
          <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
            <h2 className="font-semibold">{p.sendTo}</h2>
            {accounts.length === 0 ? (
              <p className="text-sm text-stone-600">{p.notSet}</p>
            ) : (
              accounts.map((a) => (
                <div key={a.name} className="space-y-0.5 border-t border-stone-100 pt-2 first:border-0 first:pt-0">
                  <p className="font-medium" dir="auto">{a.name}</p>
                  {a.title && <p className="text-sm">{p.accountTitle}: <span dir="auto">{a.title}</span></p>}
                  <p className="text-sm">{p.number}: <span className="font-mono font-semibold" dir="ltr">{a.number}</span></p>
                </div>
              ))
            )}
          </section>
          {accounts.length > 0 && (
            <PaymentForm orderId={order.id} userId={user.id} t={p} methods={accounts.map((a) => a.name)} initialMethod={order.method} initialTxn={order.txn_id} />
          )}
        </>
      )}

      <Link href={(product as { kind?: string } | null)?.kind === "booking" ? `/${locale}/account/bookings` : (product as { kind?: string } | null)?.kind === "check" ? `/${locale}/account/requests` : order.listing_id ? `/${locale}/my-ads` : `/${locale}/account/dealer`} className="inline-block text-brand underline">{(product as { kind?: string } | null)?.kind === "booking" ? t.rentals.my.back : (product as { kind?: string } | null)?.kind === "check" ? t.checks.requestsTitle : order.listing_id ? p.backToAds : p.back}</Link>
    </div>
  );
}

function YourDetails({ order, t }: { order: Order; t: { yourDetails: string; txn: string } }) {
  return (
    <section className="space-y-1 rounded-lg border border-stone-200 bg-white p-4 text-sm">
      <h2 className="font-semibold">{t.yourDetails}</h2>
      {order.method && <p dir="auto">{methodLabel(order.method)}</p>}
      <p>{t.txn}: <span className="font-mono" dir="ltr">{order.txn_id}</span></p>
    </section>
  );
}
