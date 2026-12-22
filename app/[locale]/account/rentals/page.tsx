import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { createSupabaseServer, getSessionUser } from "@/lib/supabase/server";
import { LoginPrompt } from "@/components/LoginPrompt";
import { ApplyForm, BlockDatesForm, CancelButton, RespondButtons, ReviewForm, UnblockButton, VisibilityButton } from "@/components/RentalActions";
import { formatDay, pakistanToday } from "@/lib/rentals";
import { formatRupees } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { whatsappLink, telLink } from "@/lib/whatsapp";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.rentals.partner.title, robots: { index: false } };
}

export default function PartnerPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-stone-200" />}>
      <View />
    </Suspense>
  );
}

type Vehicle = {
  id: string; year: number; status: "pending" | "live" | "hidden" | "rejected"; reject_note: string | null; approved_at: string | null;
  makes: { name: string } | null; models: { name: string } | null;
  rental_blocks: { id: string; from_date: string; to_date: string; reason: string }[];
};
type Booking = {
  id: string; rental_id: string; from_date: string; to_date: string; days: number; total_pkr: number; fee_pkr: number; note: string | null; status: string;
  respond_by: string; refund_due: boolean;
  rental_listings: { year: number; makes: { name: string } | null; models: { name: string } | null } | null;
};

async function View() {
  const [user, locale, t] = await Promise.all([getSessionUser(), getLocale(), getDictionary()]);
  const rt = t.rentals;
  const p = rt.partner;
  if (!user) return <LoginPrompt locale={locale} next={`/${locale}/account/rentals`} text={t.account.loginFirst} button={t.nav.login} />;
  const supabase = (await createSupabaseServer())!;
  const { data: partner } = await supabase.from("rental_partners").select("id, kind, business_name, status, flags, note, commission_pct").eq("user_id", user.id).maybeSingle();

  if (!partner) {
    return (
      <div className="space-y-4">
        <header className="space-y-1"><h1 className="text-xl font-bold">{p.title}</h1><p className="text-stone-600">{p.intro}</p></header>
        <ApplyForm t={rt} />
      </div>
    );
  }

  const head = (
    <header className="space-y-1">
      <h1 className="text-xl font-bold">{p.title}</h1>
      <p className="text-stone-600" dir="auto">{partner.business_name}</p>
    </header>
  );
  if (partner.status !== "approved") {
    return (
      <div className="space-y-4">
        {head}
        <p role="status" className="rounded-lg border border-stone-200 bg-white p-4">{partner.status === "pending" ? p.pending : partner.status === "rejected" ? p.rejected : p.suspended}</p>
        {partner.note && <p className="text-sm text-stone-600">{fill(p.noteLabel, { note: partner.note })}</p>}
      </div>
    );
  }

  const [{ data: vehicles }, { data: bookings }] = await Promise.all([
    supabase.from("rental_listings").select("id, year, status, reject_note, approved_at, makes(name), models(name), rental_blocks(id, from_date, to_date, reason)").eq("partner_id", partner.id).order("created_at", { ascending: false }),
    supabase.from("rental_bookings").select("id, rental_id, from_date, to_date, days, total_pkr, fee_pkr, note, status, respond_by, refund_due, rental_listings(year, makes(name), models(name))").order("from_date", { ascending: false }).limit(60),
  ]);
  const vs = (vehicles ?? []) as unknown as Vehicle[];
  const bs = (bookings ?? []) as unknown as Booking[];
  const today = pakistanToday();
  const title = (b: Booking["rental_listings"]) => (b ? `${b.makes?.name ?? ""} ${b.models?.name ?? ""} ${b.year}` : "");
  const requests = bs.filter((b) => b.status === "requested");
  const trips = bs.filter((b) => b.status !== "requested" && b.status !== "declined" && b.status !== "expired");

  // Contacts and finished-trip actions, for confirmed and completed trips only.
  const contacts = new Map<string, { tourist_name: string | null; tourist_phone: string | null }>();
  await Promise.all(trips.filter((b) => b.status === "confirmed" || b.status === "completed").map(async (b) => {
    const { data } = await supabase.rpc("booking_contacts", { p_id: b.id });
    if (data?.[0]) contacts.set(b.id, data[0]);
  }));
  const { data: myReviews } = await supabase.from("rental_reviews").select("booking_id").eq("author_id", user.id);
  const reviewed = new Set((myReviews ?? []).map((r) => r.booking_id as string));

  return (
    <div className="space-y-6">
      {head}
      <p className="text-sm text-stone-600">{fill(p.flags, { n: String(partner.flags) })}</p>

      <section className="space-y-2">
        <h2 className="font-semibold">{p.requests}</h2>
        {requests.length === 0 ? <p className="text-sm text-stone-600">{p.noRequests}</p> : (
          <ul className="space-y-2">
            {requests.map((b) => (
              <li key={b.id} className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="font-medium" dir="auto">{title(b.rental_listings)}</p>
                <p className="text-sm" dir="ltr">{fill(rt.my.dates, { from: formatDay(b.from_date, locale), to: formatDay(b.to_date, locale), days: String(b.days) })}</p>
                <p className="text-sm">{fill(p.total, { total: formatRupees(b.total_pkr), fee: formatRupees(b.fee_pkr) })}</p>
                {b.note && <p className="text-sm text-stone-700" dir="auto">“{b.note}”</p>}
                <p className="text-xs text-stone-600">{fill(p.answerBy, { date: new Date(b.respond_by).toLocaleString(locale === "ur" ? "ur-PK" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" }) })}</p>
                <RespondButtons id={b.id} t={rt} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">{p.bookings}</h2>
        {trips.length === 0 ? <p className="text-sm text-stone-600">{p.noBookings}</p> : (
          <ul className="space-y-2">
            {trips.map((b) => {
              const c = contacts.get(b.id);
              const future = b.from_date > today;
              return (
                <li key={b.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
                  <p className="font-medium" dir="auto">{title(b.rental_listings)} · <span className="text-sm text-stone-600">{rt.my.status[b.status as keyof typeof rt.my.status]}</span></p>
                  <p className="text-sm" dir="ltr">{fill(rt.my.dates, { from: formatDay(b.from_date, locale), to: formatDay(b.to_date, locale), days: String(b.days) })}</p>
                  <p className="text-sm">{fill(p.total, { total: formatRupees(b.total_pkr), fee: formatRupees(b.fee_pkr) })}</p>
                  {c?.tourist_phone && (
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span>{p.contact}: <span dir="auto">{c.tourist_name}</span></span>
                      <a href={whatsappLink(c.tourist_phone, "")} target="_blank" rel="noopener" className="rounded bg-[#25D366] px-2 py-1 text-white">{rt.my.whatsapp}</a>
                      <a href={telLink(c.tourist_phone)} className="rounded bg-brand px-2 py-1 text-white">{rt.my.call}</a>
                    </p>
                  )}
                  {b.status === "confirmed" && future && <CancelButton id={b.id} t={rt} label={p.cancelTrip} confirmText={p.cancelConfirm} />}
                  {b.status === "accepted" && <CancelButton id={b.id} t={rt} label={p.cancelTrip} confirmText={rt.my.cancelConfirm} />}
                  {(b.status === "completed" || (b.status === "confirmed" && b.to_date < today)) && !reviewed.has(b.id) && <ReviewForm id={b.id} t={rt} label={p.rateTourist} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{p.vehicles}</h2>
          <Link href={`/${locale}/account/rentals/new`} className="rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white">{p.add}</Link>
        </div>
        {vs.length === 0 ? <p className="text-sm text-stone-600">{p.noVehicles}</p> : (
          <ul className="space-y-3">
            {vs.map((v) => (
              <li key={v.id} className="space-y-2 rounded-lg border border-stone-200 bg-white p-3">
                <p className="flex flex-wrap items-center gap-2 font-medium" dir="auto">
                  <span>{v.makes?.name} {v.models?.name} {v.year}</span>
                  <span className="rounded bg-stone-100 px-2 py-0.5 text-xs">{p.status[v.status]}</span>
                </p>
                {v.status === "rejected" && v.reject_note && <p className="text-sm text-red-700">{fill(p.rejectNote, { note: v.reject_note })}</p>}
                {(v.status === "live" || (v.status === "hidden" && v.approved_at)) && <VisibilityButton id={v.id} show={v.status === "hidden"} t={rt} />}
                {v.status === "live" && <p className="text-sm"><Link href={`/${locale}/rentals/${v.id}`} className="text-brand underline">{rt.title}</Link></p>}
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">{p.block}</summary>
                  <div className="mt-2 space-y-2">
                    <BlockDatesForm rentalId={v.id} today={today} t={rt} />
                    {v.rental_blocks.filter((b) => b.reason === "owner" && b.to_date >= today).length > 0 && (
                      <ul className="space-y-1">
                        <li className="font-medium">{p.blocked}</li>
                        {v.rental_blocks.filter((b) => b.reason === "owner" && b.to_date >= today).map((b) => (
                          <li key={b.id} className="flex items-center gap-3"><span dir="ltr">{formatDay(b.from_date, locale)} – {formatDay(b.to_date, locale)}</span><UnblockButton id={b.id} t={rt} /></li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-sm"><Link href={`/${locale}/rental-terms`} className="text-brand underline">{rt.terms}</Link></p>
    </div>
  );
}
