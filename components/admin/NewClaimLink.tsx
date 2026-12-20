"use client";

import { useState, useTransition } from "react";
import { newClaimLink } from "@/lib/actions/assisted";
import { ClaimShare } from "@/components/admin/ClaimShare";
import type { Dictionary } from "@/app/[locale]/dictionaries";

/** For an assisted ad nobody has claimed yet: make another claim link (the old ones keep working until they expire). */
export function NewClaimLink({ locale, listingId, name, phone, t }: { locale: string; listingId: string; name: string; phone: string; t: Dictionary["post"]["assisted"] }) {
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  if (token) return <ClaimShare locale={locale} listingId={listingId} token={token} name={name} phone={phone} t={t} />;
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => start(async () => {
          const res = await newClaimLink(listingId, name, phone);
          if (res.ok) setToken(res.token); else setFailed(true);
        })}
        className="rounded-lg border border-brand px-3 py-1.5 text-sm font-semibold text-brand disabled:opacity-60"
      >
        {t.newLink}
      </button>
      {failed && <p role="alert" className="text-sm text-red-700">{t.linkFailed}</p>}
    </div>
  );
}
