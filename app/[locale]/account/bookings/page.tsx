import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { CancelButton, PayFeeButton, ReviewForm } from "@/components/RentalActions";
import { formatDay, pakistanToday } from "@/lib/rentals";
import { formatRupees } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { telLink, whatsappLink } from "@/lib/whatsapp";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.rentals.my.title, robots: { index: false } };
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View />
    </Suspense>
  );
}

type Row = {
  id: string; rental_id: string; from_date: string; to_date: string; days: number; total_pkr: number; fee_pkr: number; status: string;
  refund_due: boolean; pay_by: string | null; cancelled_by: string | null;
  rental_listings: { year: number; makes: { name: string } | null; models: { name: string } | null } | null;
};

async function View() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  const m = t.rentals.my;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/bookings`} text={t.account.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const { data } = await supabase
    .from("rental_bookings")
    .select("id, rental_id, from_date, to_date, days, total_pkr, fee_pkr, status, refund_due, pay_by, cancelled_by, rental_listings(year, makes(name), models(name))")
    .eq("tourist_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as unknown as Row[];
  const today = pakistanToday();
  const contacts = new Map<string, { owner_name: string | null; owner_phone: string | null }>();
  await Promise.all(rows.filter((r) => r.status === "confirmed" || r.status === "completed").map(async (r) => {
    const { data: c } = await supabase.rpc("booking_contacts", { p_id: r.id });
    if (c?.[0]) contacts.set(r.id, c[0]);
  }));
  const { data: mine } = await supabase.from("rental_reviews").select("booking_id").eq("author_id", user.id);
  const reviewed = new Set((mine ?? []).map((r) => r.booking_id as string));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{m.title}</h1>
      {rows.length === 0 ? (
        <div className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
          <p>{m.empty}</p>
          <Link href={`/${locale}/rentals`} className="inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">{m.find}</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((b) => {
            const c = contacts.get(b.id);
            const title = b.rental_listings ? `${b.rental_listings.makes?.name ?? ""} ${b.rental_listings.models?.name ?? ""} ${b.rental_listings.year}` : "";
            const future = b.from_date > today;
            return (
              <li key={b.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-4">
                <p className="font-semibold" dir="auto">
                  <Link href={`/${locale}/rentals/${b.rental_id}`} className="underline">{title}</Link>
                </p>
                <p className="text-sm font-medium">{m.status[b.status as keyof typeof m.status]}</p>
                <p className="text-sm" dir="ltr">{fill(m.dates, { from: formatDay(b.from_date, locale), to: formatDay(b.to_date, locale), days: String(b.days) })}</p>
                <p className="text-sm">{fill(m.total, { total: formatRupees(b.total_pkr), rest: formatRupees(b.total_pkr - b.fee_pkr) })} {fill(m.fee, { fee: formatRupees(b.fee_pkr) })}</p>
                {b.status === "accepted" && b.pay_by && (
                  <>
                    <p className="text-sm text-amber-900">{fill(m.payBy, { date: new Date(b.pay_by).toLocaleString(locale === "ur" ? "ur-PK" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" }) })}</p>
                    <PayFeeButton id={b.id} locale={locale} t={t.rentals} label={m.payFee} />
                  </>
                )}
                {c?.owner_phone && (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span>{m.contact}: <span dir="auto">{c.owner_name}</span></span>
                    <a href={whatsappLink(c.owner_phone, "")} target="_blank" rel="noopener" className="rounded bg-[#25D366] px-2 py-1 text-white">{m.whatsapp}</a>
                    <a href={telLink(c.owner_phone)} className="rounded bg-brand px-2 py-1 text-white">{m.call}</a>
                  </p>
                )}
                {b.status === "cancelled" && b.refund_due && <p className="text-sm text-emerald-800">{m.refundDue}</p>}
                {["requested", "accepted"].includes(b.status) && <CancelButton id={b.id} t={t.rentals} label={m.cancel} confirmText={m.cancelConfirm} />}
                {b.status === "confirmed" && future && (
                  <>
                    <p className="text-xs text-stone-600">{m.refundLater}</p>
                    <CancelButton id={b.id} t={t.rentals} label={m.cancel} confirmText={`${m.cancelConfirm} ${m.refundLater}`} />
                  </>
                )}
                {(b.status === "completed" || (b.status === "confirmed" && b.to_date < today)) &&
                  (reviewed.has(b.id) ? <p className="text-sm text-stone-600">{m.reviewed}</p> : <ReviewForm id={b.id} t={t.rentals} label={m.review} />)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
