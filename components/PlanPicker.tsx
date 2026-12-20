"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createOrder } from "@/lib/actions/payments";
import type { Locale } from "@/lib/i18n";
import type { Dictionary } from "@/app/[locale]/dictionaries";

/** Creates (or reopens) the order for a plan and goes to its payment page. */
export function PlanPicker({
  locale, productCode, listingId, label, errors, primary,
}: {
  locale: Locale;
  productCode: string;
  /** For promotions: the ad being promoted. */
  listingId?: string;
  label: string;
  errors: Dictionary["pay"]["errors"];
  primary: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function pick() {
    setError(null);
    start(async () => {
      const res = await createOrder(productCode, listingId);
      if (!res.ok) return setError(errors[res.code]);
      router.push(`/${locale}/pay/${res.id}`);
    });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={pick}
        disabled={busy}
        className={`w-full rounded-lg px-4 py-3 font-semibold disabled:opacity-60 ${
          primary ? "bg-brand text-white" : "border border-stone-300 bg-white"
        }`}
      >
        {label}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
