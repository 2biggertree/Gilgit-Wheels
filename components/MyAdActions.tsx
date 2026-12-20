"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { renewListing, setListingStatus } from "@/lib/actions/listings";
import type { Locale } from "@/lib/i18n";
import type { ListingStatus } from "@/lib/types";
import type { Dictionary } from "@/app/[locale]/dictionaries";

export function MyAdActions({
  id,
  locale,
  status,
  canRenew,
  t,
  errorsT,
}: {
  id: string;
  locale: Locale;
  status: ListingStatus;
  canRenew: boolean;
  t: Dictionary["myAds"];
  errorsT: Dictionary["errors"];
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const change = (next: "sold" | "deleted", confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setError(null);
    start(async () => {
      // The action calls updateTag(), which re-renders this page with fresh data.
      const res = await setListingStatus(id, next);
      if (!res.ok) setError(errorsT[res.code] ?? errorsT.GENERIC);
    });
  };

  const renew = () => {
    setError(null);
    start(async () => {
      const res = await renewListing(id);
      if (!res.ok) setError(errorsT[res.code] ?? errorsT.GENERIC);
    });
  };

  const btn = "rounded-md border border-stone-300 px-2.5 py-1 text-sm hover:bg-stone-50 disabled:opacity-50";
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2 pt-1">
        {canRenew && (
          <button type="button" disabled={pending} className={`${btn} border-brand bg-brand text-white hover:bg-brand-dark`} onClick={renew}>
            {pending ? t.renewing : t.renew}
          </button>
        )}
        {status === "live" && (
          <>
            <Link href={`/${locale}/listing/${id}`} className={btn}>{t.view}</Link>
            <Link href={`/${locale}/my-ads/${id}/promote`} className={btn}>{t.promote}</Link>
          </>
        )}
        {(status === "live" || status === "pending" || status === "expired" || status === "rejected") && (
          <>
            <Link href={`/${locale}/my-ads/${id}/edit`} className={btn}>{t.edit}</Link>
            {status !== "rejected" && <button type="button" disabled={pending} className={btn} onClick={() => change("sold", t.confirmSold)}>
              {t.markSold}
            </button>}
          </>
        )}
        <button
          type="button"
          disabled={pending}
          className={`${btn} border-red-300 text-red-700`}
          onClick={() => change("deleted", t.confirmDelete)}
        >
          {t.delete}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
