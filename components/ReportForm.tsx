"use client";

import { useState, type FormEvent } from "react";
import { reportListing } from "@/lib/actions/reports";
import { REPORT_REASONS, type ReportReason } from "@/lib/report-reasons";
import type { Dictionary } from "@/app/[locale]/dictionaries";

/** "Report this ad": a collapsible form open to everyone, signed in or not. */
export function ReportForm({ listingId, t }: { listingId: string; t: Dictionary["report"] }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await reportListing({
      listingId,
      reason: String(form.get("reason")) as ReportReason,
      details: String(form.get("details") ?? ""),
    });
    setBusy(false);
    if (res.ok) setDone(true);
    else setError(t.errors[res.code]);
  }

  const field = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";
  return (
    <details className="rounded-lg border border-stone-200 bg-white text-sm">
      <summary className="cursor-pointer select-none px-4 py-3 text-stone-600">{t.open}</summary>
      {done ? (
        <p className="border-t border-stone-200 px-4 py-3 text-emerald-800">{t.thanks}</p>
      ) : (
        <form onSubmit={submit} className="space-y-3 border-t border-stone-200 p-4">
          <p className="font-medium">{t.title}</p>
          <label className="block space-y-1">
            <span>{t.reason}</span>
            <select name="reason" required defaultValue="" className={field}>
              <option value="" disabled />
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>{t.reasons[r]}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span>{t.details}</span>
            <textarea name="details" rows={3} maxLength={1000} className={field} dir="auto" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="rounded-lg bg-stone-800 px-4 py-2 font-semibold text-white disabled:opacity-60">
            {busy ? t.sending : t.send}
          </button>
        </form>
      )}
    </details>
  );
}
