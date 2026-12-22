"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  applyPartner, blockDates, cancelBooking, payBookingFee, respondBooking, reviewBooking, setRentalVisibility, unblockDates,
  type RentalResult,
} from "@/lib/actions/rentals";
import type { Dictionary } from "@/app/[locale]/dictionaries";


const base = "rounded-md px-3 py-2 text-sm font-semibold disabled:opacity-60";
const primary = `${base} bg-brand text-white`;
const plain = `${base} border border-stone-300 bg-white`;
const danger = `${base} bg-red-600 text-white`;

/** Runs a server action, shows its error, and refreshes the page on success. */
function useDo(errors: Dictionary["rentals"]["errors"]) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(fn: () => Promise<RentalResult<object>>, after?: (res: RentalResult<object>) => void) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(errors[res.code] ?? errors.GENERIC);
      if (after) after(res);
      else router.refresh();
    });
  }
  return { busy, error, run };
}

const Err = ({ error }: { error: string | null }) => (error ? <p role="alert" className="w-full text-sm text-red-700">{error}</p> : null);

export function RespondButtons({ id, t }: { id: string; t: Dictionary["rentals"] }) {
  const { busy, error, run } = useDo(t.errors);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => run(() => respondBooking(id, true))} className={primary}>{t.partner.accept}</button>
      <button type="button" disabled={busy} onClick={() => run(() => respondBooking(id, false))} className={plain}>{t.partner.decline}</button>
      <Err error={error} />
    </div>
  );
}

export function CancelButton({ id, t, confirmText, label }: { id: string; t: Dictionary["rentals"]; confirmText: string; label: string }) {
  const { busy, error, run } = useDo(t.errors);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => { if (window.confirm(confirmText)) run(() => cancelBooking(id)); }} className={danger}>{label}</button>
      <Err error={error} />
    </div>
  );
}

export function VisibilityButton({ id, show, t }: { id: string; show: boolean; t: Dictionary["rentals"] }) {
  const { busy, error, run } = useDo(t.errors);
  return (
    <span className="inline-flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => run(() => setRentalVisibility(id, show))} className={plain}>{show ? t.partner.show : t.partner.hide}</button>
      <Err error={error} />
    </span>
  );
}

export function BlockDatesForm({ rentalId, today, t }: { rentalId: string; today: string; t: Dictionary["rentals"] }) {
  const { busy, error, run } = useDo(t.errors);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  return (
    <div className="space-y-2">
      <p className="text-sm text-stone-600">{t.partner.blockHelp}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm"><span className="block">{t.from}</span>
          <input type="date" value={from} min={today} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} className="rounded-md border border-stone-300 px-2 py-2" dir="ltr" /></label>
        <label className="space-y-1 text-sm"><span className="block">{t.to}</span>
          <input type="date" value={to} min={from || today} onChange={(e) => setTo(e.target.value)} className="rounded-md border border-stone-300 px-2 py-2" dir="ltr" /></label>
        <button type="button" disabled={busy || !from || !to} onClick={() => run(() => blockDates(rentalId, from, to), () => { setFrom(""); setTo(""); location.reload(); })} className={plain}>{t.partner.blockButton}</button>
      </div>
      <Err error={error} />
    </div>
  );
}

export function UnblockButton({ id, t }: { id: string; t: Dictionary["rentals"] }) {
  const { busy, error, run } = useDo(t.errors);
  return (
    <span className="inline-flex gap-2">
      <button type="button" disabled={busy} onClick={() => run(() => unblockDates(id))} className="text-sm text-brand underline">{t.partner.unblock}</button>
      <Err error={error} />
    </span>
  );
}

export function PayFeeButton({ id, locale, label, t }: { id: string; locale: string; label: string; t: Dictionary["rentals"] }) {
  const router = useRouter();
  const { busy, error, run } = useDo(t.errors);
  return (
    <div className="space-y-1">
      <button type="button" disabled={busy} onClick={() => run(() => payBookingFee(id), (res) => router.push(`/${locale}/pay/${(res as unknown as { orderId: string }).orderId}`))} className={primary}>{label}</button>
      <Err error={error} />
    </div>
  );
}

export function ReviewForm({ id, t, label }: { id: string; t: Dictionary["rentals"]; label: string }) {
  const { busy, error, run } = useDo(t.errors);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  return (
    <div className="space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <p className="text-sm font-semibold">{label}</p>
      <label className="flex items-center gap-2 text-sm">
        <span>{t.my.stars}</span>
        <select value={rating} onChange={(e) => setRating(Number(e.target.value))} className="rounded-md border border-stone-300 px-2 py-1" dir="ltr">
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
        </select>
      </label>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} rows={2} placeholder={t.my.comment} className="w-full rounded-md border border-stone-300 px-2 py-2 text-sm" dir="auto" />
      <button type="button" disabled={busy} onClick={() => run(() => reviewBooking({ id, rating, body: body.trim() || undefined }))} className={primary}>{t.my.sendReview}</button>
      <Err error={error} />
    </div>
  );
}

export function ApplyForm({ t }: { t: Dictionary["rentals"] }) {
  const { busy, error, run } = useDo(t.errors);
  const [kind, setKind] = useState<"owner" | "company">("owner");
  const [name, setName] = useState("");
  const p = t.partner;
  return (
    <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
      <fieldset className="space-y-1">
        <legend className="font-medium">{p.kind}</legend>
        {(["owner", "company"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2"><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />{k === "owner" ? p.kindOwner : p.kindCompany}</label>
        ))}
      </fieldset>
      <label className="block space-y-1"><span className="font-medium">{p.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="w-full rounded-lg border border-stone-300 px-3 py-3" dir="auto" /></label>
      <p className="text-sm text-stone-600">{p.applyNote}</p>
      <Err error={error} />
      <button type="button" disabled={busy || name.trim().length < 2} onClick={() => run(() => applyPartner({ kind, name }))} className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? p.applying : p.apply}
      </button>
    </section>
  );
}
