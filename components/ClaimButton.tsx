"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { claimListing } from "@/lib/actions/assisted";
import type { Dictionary } from "@/app/[locale]/dictionaries";

export function ClaimButton({ token, locale, t }: { token: string; locale: string; t: Dictionary["claim"] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => start(async () => {
          setError(null);
          const res = await claimListing(token);
          if (res.ok) router.push(`/${locale}/my-ads`);
          else setError(t.errors[res.code]);
        })}
        className="w-full rounded-lg bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? t.working : t.button}
      </button>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
