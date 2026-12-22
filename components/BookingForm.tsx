"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { requestBooking } from "@/lib/actions/rentals";
import { addDays, estimateTotal, inclusiveDays } from "@/lib/rentals";
import { formatRupees } from "@/lib/format";
import { fill } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";

/** Pick dates and send the booking request. The database re-checks the dates, the price and the fee. */
export function BookingForm({
  rentalId, locale, t, today, perDay, weekly, busy, initialFrom, initialTo,
}: {
  rentalId: string; locale: string; t: Dictionary["rentals"]; today: string; perDay: number; weekly: number | null;
  busy: { from_date: string; to_date: string }[]; initialFrom?: string; initialTo?: string;
}) {
  const tomorrow = addDays(today, 1);
  const [from, setFrom] = useState(initialFrom && initialFrom >= tomorrow ? initialFrom : "");
  const [to, setTo] = useState(initialTo && initialFrom && initialFrom >= tomorrow ? initialTo : "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busyNow, start] = useTransition();
  const b = t.book;

  const days = from && to && to >= from ? inclusiveDays(from, to) : 0;
  const clash = days > 0 && busy.some((x) => x.from_date <= to && x.to_date >= from);

  function send() {
    setError(null);
    start(async () => {
      const res = await requestBooking({ rentalId, from, to, note: note.trim() || undefined });
      if (!res.ok) return setError(t.errors[res.code] ?? t.errors.GENERIC);
      setSent(true);
    });
  }

  if (sent) {
    return (
      <div role="status" className="space-y-2 rounded-lg border border-brand/30 bg-brand-soft p-4 text-brand-dark">
        <p className="font-semibold">{b.sent}</p>
        <Link href={`/${locale}/account/bookings`} className="inline-block underline">{b.viewBookings}</Link>
      </div>
    );
  }

  const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3";
  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <h2 className="font-semibold">{b.title}</h2>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1"><span className="text-sm font-medium">{b.pickup}</span>
          <input type="date" value={from} min={tomorrow} onChange={(e) => { setFrom(e.target.value); if (to && e.target.value > to) setTo(e.target.value); }} className={input} dir="ltr" /></label>
        <label className="space-y-1"><span className="text-sm font-medium">{b.dropoff}</span>
          <input type="date" value={to} min={from || tomorrow} onChange={(e) => setTo(e.target.value)} className={input} dir="ltr" /></label>
      </div>
      <label className="block space-y-1"><span className="text-sm font-medium">{b.note}</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className={input} dir="auto" /></label>
      {days > 0 && (
        <p className="text-sm">
          {fill(b.estimate, { days: String(days), total: formatRupees(estimateTotal(days, perDay, weekly)) })}
          {weekly && days >= 7 ? ` ${b.weekNote}` : ""}
        </p>
      )}
      {clash && <p role="alert" className="text-sm text-red-700">{t.errors.DATES_TAKEN}</p>}
      <p className="text-sm text-stone-600">{b.howItWorks}</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="button" onClick={send} disabled={busyNow || days === 0 || clash} className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busyNow ? b.sending : b.send}
      </button>
    </section>
  );
}
