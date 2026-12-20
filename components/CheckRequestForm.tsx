"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestCheck } from "@/lib/actions/checks";
import type { Dictionary } from "@/app/[locale]/dictionaries";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

/** Preferred date, a good time to call and a note; then on to the payment page. */
export function CheckRequestForm({
  listingId, kind, locale, min, first, max, t,
}: {
  listingId: string;
  kind: "inspection" | "paperwork";
  locale: string;
  min: string;
  first: string;
  max: string;
  t: Dictionary["checks"];
}) {
  const router = useRouter();
  const [date, setDate] = useState(first);
  const [time, setTime] = useState<"morning" | "afternoon" | "evening">("morning");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!date || date < min || date > max) return setError(t.errors.INVALID);
    start(async () => {
      const res = await requestCheck({ listingId, kind, date, time, note });
      if (res.ok) router.push(`/${locale}/pay/${res.orderId}`);
      else setError(t.errors[res.code]);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block space-y-1">
        <span className="font-medium">{t.dateLabel}</span>
        <input type="date" value={date} min={min} max={max} onChange={(e) => setDate(e.target.value)} className={input} dir="ltr" />
      </label>
      <fieldset className="space-y-2">
        <legend className="font-medium">{t.timeLabel}</legend>
        <div className="grid grid-cols-3 gap-2">
          {(["morning", "afternoon", "evening"] as const).map((v) => (
            <label key={v} className={`rounded-lg border px-2 py-3 text-center font-medium ${time === v ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"}`}>
              <input type="radio" name="time" value={v} checked={time === v} onChange={() => setTime(v)} className="sr-only" />
              {t.times[v]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1">
        <span className="font-medium">{t.noteLabel}</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className={input} dir="auto" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? t.working : t.submit}
      </button>
    </form>
  );
}
