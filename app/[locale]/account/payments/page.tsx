import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { formatDate, orderState, productName, type Order, type Product } from "@/lib/plans";
import { formatRupees } from "@/lib/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.payments.title, robots: { index: false } };
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-stone-200" />}>
      <List />
    </Suspense>
  );
}

async function List() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/payments`} text={t.account.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const [{ data: orders }, { data: products }] = await Promise.all([
    supabase.from("orders").select("id, ref_code, product_code, amount_pkr, status, expires_at, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("products").select("code, name_en, name_ur"),
  ]);
  const name = (code: string) => {
    const p = products?.find((x) => x.code === code);
    return p ? productName(p as Product, locale) : code;
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t.payments.title}</h1>
      {!orders?.length ? (
        <p className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-stone-600">{t.payments.empty}</p>
      ) : (
        <ul className="space-y-2">
          {(orders as Order[]).map((o) => {
            const state = orderState(o);
            return (
              <li key={o.id}>
                <Link href={`/${locale}/pay/${o.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 hover:border-brand/50">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold">{name(o.product_code)} · <span dir="ltr">{formatRupees(o.amount_pkr)}</span></p>
                    <p className="text-xs text-stone-500"><span dir="ltr">{o.ref_code}</span> · {formatDate(o.created_at, locale)}</p>
                  </div>
                  <OrderStatusBadge state={state} label={t.pay.status[state]} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
